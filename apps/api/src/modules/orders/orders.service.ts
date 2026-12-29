import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Offer, Product } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import { OffersService } from '../offers/offers.service';
import {
  computeDiscountPaise,
  normalizeOfferCode,
  offerRejectionReason,
} from '../offers/offers.util';
import type { CreateOrderDto } from './orders.dto';

/** Flat shipping (₹49) — shared by checkout and auction-win orders. */
export const SHIPPING_PAISE = 4900; // ₹49 flat for MVP; TODO: real shipping rules

const ORDER_INCLUDE = {
  items: true,
  payments: true,
  offer: {
    select: { id: true, code: true, title: true, kind: true, value: true },
  },
} as const;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly offers: OffersService,
  ) {}

  /**
   * Creates one order per seller in the cart, priced from the database
   * (never trust client-sent prices), each with a PENDING payment record.
   * Stock is decremented atomically inside the transaction (guarded
   * updateMany), an offer code is validated/applied server-side, and a
   * repeated idempotencyKey returns the first attempt's orders.
   * Payment itself happens via POST /payments/razorpay/order (+verify),
   * the webhook, or the demo confirm when Razorpay isn't configured.
   */
  async create(user: AuthUser, dto: CreateOrderDto) {
    // Idempotent retry: same checkout key -> same orders, no re-charge
    // of stock or offer usage.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.order.findMany({
        where: { checkoutKey: dto.idempotencyKey, buyerId: user.id },
        include: ORDER_INCLUDE,
        orderBy: { createdAt: 'asc' },
      });
      if (existing.length > 0) return existing;
    }

    // Merge duplicate product lines so stock checks see total quantity.
    const wanted = new Map<string, number>();
    for (const item of dto.items) {
      wanted.set(item.productId, (wanted.get(item.productId) ?? 0) + item.quantity);
    }
    const products = await this.prisma.product.findMany({
      where: { id: { in: [...wanted.keys()] } },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    interface Group {
      sellerId: string;
      items: { product: Product; quantity: number }[];
      subtotal: number;
    }
    const groups = new Map<string, Group>();
    for (const [productId, quantity] of wanted) {
      const product = byId.get(productId);
      if (!product) throw new BadRequestException(`Unknown product ${productId}`);
      if (product.status !== 'ACTIVE') {
        throw new BadRequestException(`${product.title} is not available`);
      }
      if (product.stock < quantity) {
        throw new BadRequestException(`Not enough stock for ${product.title}`);
      }
      const group =
        groups.get(product.sellerId) ??
        { sellerId: product.sellerId, items: [], subtotal: 0 };
      group.items.push({ product, quantity });
      group.subtotal += product.pricePaise * quantity;
      groups.set(product.sellerId, group);
    }

    // Resolve the offer (if any) against the per-seller groups. Only the
    // offer seller's order gets the discount; a code that matches no
    // eligible group is a 400, never silently ignored.
    let appliedOffer: Offer | null = null;
    let discountBySeller = new Map<string, number>();
    if (dto.offerCode?.trim()) {
      const candidates = await this.offers.findByCode(dto.offerCode);
      if (candidates.length === 0) {
        throw new BadRequestException('Invalid offer code');
      }
      let firstReason: string | null = null;
      for (const offer of candidates) {
        const group = groups.get(offer.sellerId);
        if (!group) {
          firstReason ??= 'This code is not valid for the sellers in your cart';
          continue;
        }
        const reason = offerRejectionReason(offer, {
          subtotalPaise: group.subtotal,
          sellerId: offer.sellerId,
          productIds: group.items.map((i) => i.product.id),
          showId: dto.showId,
        });
        if (reason) {
          firstReason ??= reason;
          continue;
        }
        appliedOffer = offer;
        discountBySeller = new Map([
          [offer.sellerId, computeDiscountPaise(offer, group.subtotal)],
        ]);
        break;
      }
      if (!appliedOffer) {
        throw new BadRequestException(
          firstReason ?? 'Offer cannot be applied to this order',
        );
      }
    }

    const orders = await this.prisma.$transaction(async (tx) => {
      // Atomic stock decrement: the stock>=qty guard makes concurrent
      // checkouts serialize on the row; losers get a clean 400.
      for (const [productId, quantity] of wanted) {
        const updated = await tx.product.updateMany({
          where: { id: productId, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (updated.count === 0) {
          throw new BadRequestException(
            `Not enough stock for ${byId.get(productId)!.title}`,
          );
        }
      }
      // Claim one offer use, guarded by the usage limit.
      if (appliedOffer) {
        const claimed = await tx.offer.updateMany({
          where: {
            id: appliedOffer.id,
            isActive: true,
            ...(appliedOffer.usageLimit !== null
              ? { usedCount: { lt: appliedOffer.usageLimit } }
              : {}),
          },
          data: { usedCount: { increment: 1 } },
        });
        if (claimed.count === 0) {
          throw new BadRequestException(
            'This offer has reached its usage limit',
          );
        }
      }
      const created = [];
      for (const group of groups.values()) {
        const discount = discountBySeller.get(group.sellerId) ?? 0;
        const total = Math.max(
          group.subtotal - discount + SHIPPING_PAISE,
          SHIPPING_PAISE,
        );
        created.push(
          await tx.order.create({
            data: {
              buyerId: user.id,
              sellerId: group.sellerId,
              addressId: dto.addressId,
              subtotalPaise: group.subtotal,
              discountPaise: discount,
              shippingPaise: SHIPPING_PAISE,
              totalPaise: total,
              offerId:
                appliedOffer && appliedOffer.sellerId === group.sellerId
                  ? appliedOffer.id
                  : null,
              couponCode:
                appliedOffer && appliedOffer.sellerId === group.sellerId
                  ? normalizeOfferCode(dto.offerCode!)
                  : null,
              checkoutKey: dto.idempotencyKey ?? null,
              items: {
                create: group.items.map((i) => ({
                  productId: i.product.id,
                  pricePaise: i.product.pricePaise,
                  quantity: i.quantity,
                  source: 'SHOP' as const,
                })),
              },
              payments: {
                create: {
                  provider: 'none',
                  status: 'PENDING',
                  amountPaise: total,
                },
              },
            },
            include: ORDER_INCLUDE,
          }),
        );
      }
      return created;
    });

    // Notify each seller about their new order (best-effort, post-commit).
    await Promise.all(
      orders.map((order) =>
        this.prisma.notification
          .create({
            data: {
              userId: order.sellerId,
              type: 'order_update',
              title: 'New order received',
              body: `Order ${order.id} for ₹${(order.totalPaise / 100).toFixed(2)} is awaiting payment.`,
            },
          })
          .catch(() => undefined),
      ),
    );
    return orders;
  }

  /**
   * Orders for the signed-in user: purchases AND sales in one list
   * (auction wins show up for the winner as buyer and the seller as
   * seller). Counterparty summaries are selects — never passwordHash.
   */
  listForUser(userId: string) {
    return this.prisma.order.findMany({
      where: { OR: [{ buyerId: userId }, { sellerId: userId }] },
      include: {
        items: { include: { product: true } },
        payments: {
          select: {
            id: true,
            provider: true,
            status: true,
            amountPaise: true,
            providerOrderId: true,
            providerPaymentId: true,
            method: true,
          },
        },
        offer: {
          select: { id: true, code: true, title: true, kind: true, value: true },
        },
        buyer: { select: { id: true, name: true, email: true } },
        seller: {
          select: {
            id: true,
            name: true,
            email: true,
            sellerProfile: { select: { shopName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getForUser(user: AuthUser, id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { include: { product: true } },
        payments: true,
        offer: {
          select: { id: true, code: true, title: true, kind: true, value: true },
        },
      },
    });
    // Admins may inspect any order; other people's orders 404 (not 403)
    // so existence isn't confirmed.
    if (
      !order ||
      (order.buyerId !== user.id &&
        order.sellerId !== user.id &&
        user.accountType !== 'ADMIN')
    ) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }
}
