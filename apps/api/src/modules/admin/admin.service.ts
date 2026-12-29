import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import { AuctionsService } from '../auctions/auctions.service';
import {
  productSummary,
  sellerSummarySelect,
} from '../catalog/catalog.views';
import { ProductsService } from '../products/products.service';

const PAID_STATUSES = ['PAID', 'SHIPPED', 'DELIVERED'] as const;

/** Admin console aggregates + moderation actions (AdminGuard only). */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auctions: AuctionsService,
    private readonly products: ProductsService,
  ) {}

  /** GET /admin/overview?days=30 */
  async overview(daysInput?: number) {
    const days = Math.min(Math.max(daysInput ?? 30, 1), 90);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const [
      users,
      sellers,
      buyers,
      products,
      activeProducts,
      liveShows,
      orders,
      revenue,
      auctions,
      bids,
      pendingPayments,
      seriesOrders,
      recentOrders,
      recentUsers,
      recentProducts,
      topSellerRows,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { accountType: 'SELLER' } }),
      this.prisma.user.count({ where: { accountType: 'BUYER' } }),
      this.prisma.product.count(),
      this.prisma.product.count({ where: { status: 'ACTIVE' } }),
      this.prisma.liveShow.count({ where: { status: 'LIVE' } }),
      this.prisma.order.count(),
      this.prisma.order.aggregate({
        where: { status: { in: [...PAID_STATUSES] } },
        _sum: { totalPaise: true },
      }),
      this.prisma.auction.count(),
      this.prisma.bid.count(),
      this.prisma.payment.count({ where: { status: 'PENDING' } }),
      this.prisma.order.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true, totalPaise: true, status: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.order.findMany({
        include: {
          buyer: { select: { id: true, name: true, email: true } },
          seller: {
            select: {
              id: true,
              name: true,
              email: true,
              sellerProfile: { select: { shopName: true } },
            },
          },
          items: { include: { product: { select: { id: true, title: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          accountType: true,
          suspended: true,
          createdAt: true,
          sellerProfile: { select: { shopName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.product.findMany({
        include: { seller: { select: sellerSummarySelect } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.order.groupBy({
        by: ['sellerId'],
        where: { status: { in: [...PAID_STATUSES] } },
        _sum: { totalPaise: true },
        _count: { _all: true },
        orderBy: { _sum: { totalPaise: 'desc' } },
        take: 5,
      }),
    ]);

    // Daily series for the last `days` days (zero-filled).
    const byDay = new Map<string, { date: string; orders: number; revenuePaise: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      byDay.set(key, { date: key, orders: 0, revenuePaise: 0 });
    }
    for (const o of seriesOrders) {
      const key = o.createdAt.toISOString().slice(0, 10);
      const bucket = byDay.get(key);
      if (!bucket) continue;
      bucket.orders += 1;
      if ((PAID_STATUSES as readonly string[]).includes(o.status)) {
        bucket.revenuePaise += o.totalPaise;
      }
    }

    const topSellers = await Promise.all(
      topSellerRows.map(async (row) => {
        const seller = await this.prisma.user.findUnique({
          where: { id: row.sellerId },
          select: {
            id: true,
            name: true,
            email: true,
            sellerProfile: { select: { shopName: true, rating: true } },
          },
        });
        return {
          sellerId: row.sellerId,
          name: seller?.name ?? null,
          email: seller?.email ?? null,
          shopName: seller?.sellerProfile?.shopName ?? null,
          rating: seller?.sellerProfile?.rating ?? 0,
          orders: row._count._all,
          revenuePaise: row._sum.totalPaise ?? 0,
        };
      }),
    );

    return {
      kpis: {
        users,
        sellers,
        buyers,
        products,
        activeProducts,
        liveShows,
        orders,
        revenuePaise: revenue._sum.totalPaise ?? 0,
        auctions,
        bids,
        pendingPayments,
      },
      series: [...byDay.values()],
      recentOrders,
      recentUsers,
      recentProducts: recentProducts.map(productSummary),
      topSellers,
    };
  }

  /** GET /admin/users?q=&type= */
  async listUsers(opts: { q?: string; type?: string }) {
    const type = opts.type?.toUpperCase();
    const q = opts.q?.trim();
    const contains = q
      ? { contains: q, mode: 'insensitive' as const }
      : undefined;
    const rows = await this.prisma.user.findMany({
      where: {
        ...(type === 'BUYER' || type === 'SELLER' || type === 'ADMIN'
          ? { accountType: type }
          : {}),
        ...(contains
          ? {
              OR: [
                { name: contains },
                { email: contains },
                { sellerProfile: { shopName: contains } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        accountType: true,
        isSeller: true,
        suspended: true,
        createdAt: true,
        sellerProfile: { select: { shopName: true, rating: true } },
        _count: { select: { products: true, orders: true, sales: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items: rows };
  }

  /** PATCH /admin/users/:id {suspended?, accountType?} */
  async updateUser(
    admin: AuthUser,
    id: string,
    dto: { suspended?: boolean; accountType?: string },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { sellerProfile: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (dto.suspended === true && id === admin.id) {
      throw new BadRequestException('You cannot suspend yourself');
    }
    const accountType = dto.accountType?.toUpperCase();
    if (
      accountType !== undefined &&
      accountType !== 'BUYER' &&
      accountType !== 'SELLER' &&
      accountType !== 'ADMIN'
    ) {
      throw new BadRequestException('accountType must be BUYER, SELLER or ADMIN');
    }
    if (accountType !== undefined && accountType !== 'ADMIN' && id === admin.id) {
      throw new BadRequestException('You cannot demote yourself');
    }

    let shopName: string | null = null;
    if (accountType === 'SELLER' && !user.sellerProfile) {
      const base =
        (user.name ?? user.email?.split('@')[0] ?? 'shop')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '.')
          .replace(/^\.+|\.+$/g, '')
          .slice(0, 40) || 'shop';
      shopName = base;
      for (let n = 2; ; n++) {
        const taken = await this.prisma.sellerProfile.findUnique({
          where: { shopName },
          select: { id: true },
        });
        if (!taken) break;
        shopName = `${base}${n}`;
      }
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.suspended !== undefined ? { suspended: dto.suspended } : {}),
        ...(accountType !== undefined
          ? {
              accountType: accountType as 'BUYER' | 'SELLER' | 'ADMIN',
              isSeller: accountType === 'SELLER',
            }
          : {}),
        ...(shopName ? { sellerProfile: { create: { shopName } } } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        accountType: true,
        isSeller: true,
        suspended: true,
        createdAt: true,
        sellerProfile: { select: { shopName: true, rating: true } },
      },
    });
    // Suspension also kills refresh sessions immediately.
    if (dto.suspended === true) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return updated;
  }

  /** GET /admin/products?q=&status= */
  async listProducts(opts: { q?: string; status?: string }) {
    const status = opts.status?.toUpperCase();
    const q = opts.q?.trim();
    const contains = q
      ? { contains: q, mode: 'insensitive' as const }
      : undefined;
    const rows = await this.prisma.product.findMany({
      where: {
        ...(status === 'DRAFT' || status === 'ACTIVE' || status === 'SOLD_OUT' || status === 'ARCHIVED'
          ? { status: status as 'DRAFT' | 'ACTIVE' | 'SOLD_OUT' | 'ARCHIVED' }
          : {}),
        ...(contains
          ? {
              OR: [
                { title: contains },
                { brand: contains },
                { type: contains },
                { category: contains },
              ],
            }
          : {}),
      },
      include: { seller: { select: sellerSummarySelect } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items: rows.map(productSummary) };
  }

  /** DELETE /admin/products/:id — archive or hard-delete (shared logic). */
  removeProduct(admin: AuthUser, id: string) {
    return this.products.remove(admin, id);
  }

  /** GET /admin/shows */
  async listShows() {
    const rows = await this.prisma.liveShow.findMany({
      include: {
        seller: { select: sellerSummarySelect },
        _count: { select: { auctions: true, showProducts: true, chatMessages: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return {
      items: rows.map((s) => ({
        id: s.id,
        sellerId: s.sellerId,
        title: s.title,
        status: s.status,
        scheduledAt: s.scheduledAt?.toISOString() ?? null,
        startedAt: s.startedAt?.toISOString() ?? null,
        endedAt: s.endedAt?.toISOString() ?? null,
        createdAt: s.createdAt.toISOString(),
        seller: {
          id: s.seller.id,
          name: s.seller.name,
          shopName: s.seller.sellerProfile?.shopName ?? null,
        },
        auctionCount: s._count.auctions,
        productCount: s._count.showProducts,
        chatCount: s._count.chatMessages,
      })),
    };
  }

  /** POST /admin/shows/:id/end — close live auctions, then end the show. */
  async endShow(id: string) {
    const show = await this.prisma.liveShow.findUnique({ where: { id } });
    if (!show) throw new NotFoundException('Show not found');
    if (show.status === 'ENDED') {
      return { ...show, closedAuctions: 0, alreadyEnded: true };
    }
    const closed = await this.auctions.closeShowAuctions(id);
    const updated = await this.prisma.liveShow.update({
      where: { id },
      data: { status: 'ENDED', endedAt: new Date() },
    });
    return { ...updated, closedAuctions: closed.length, alreadyEnded: false };
  }

  /** POST /admin/auctions/:id/cancel */
  async cancelAuction(id: string) {
    const auction = await this.prisma.auction.findUnique({ where: { id } });
    if (!auction) throw new NotFoundException('Auction not found');
    if (auction.status !== 'LIVE' && auction.status !== 'PENDING') {
      throw new BadRequestException(
        `Auction is ${auction.status} and cannot be cancelled`,
      );
    }
    return this.prisma.auction.update({
      where: { id },
      data: { status: 'CANCELLED', endedAt: new Date() },
    });
  }

  /** GET /admin/orders?status= */
  async listOrders(status?: string) {
    const normalized = status?.toUpperCase();
    const valid = [
      'PENDING_PAYMENT',
      'PAID',
      'SHIPPED',
      'DELIVERED',
      'CANCELLED',
      'REFUNDED',
    ] as const;
    const rows = await this.prisma.order.findMany({
      where: {
        ...((valid as readonly string[]).includes(normalized ?? '')
          ? { status: normalized as (typeof valid)[number] }
          : {}),
      },
      include: {
        buyer: { select: { id: true, name: true, email: true } },
        seller: {
          select: {
            id: true,
            name: true,
            email: true,
            sellerProfile: { select: { shopName: true } },
          },
        },
        items: { include: { product: { select: { id: true, title: true } } } },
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
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items: rows };
  }
}
