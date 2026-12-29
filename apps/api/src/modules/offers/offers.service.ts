import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Offer } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import type {
  CreateOfferDto,
  UpdateOfferDto,
  ValidateOfferDto,
} from './offers.dto';
import {
  computeDiscountPaise,
  normalizeOfferCode,
  offerRejectionReason,
} from './offers.util';

/** Public offer shape (no internal counters beyond what's useful). */
export function offerSummary(offer: Offer) {
  return {
    id: offer.id,
    sellerId: offer.sellerId,
    code: offer.code,
    title: offer.title,
    kind: offer.kind,
    value: offer.value,
    minOrderPaise: offer.minOrderPaise,
    maxDiscountPaise: offer.maxDiscountPaise,
    productId: offer.productId,
    showId: offer.showId,
    startsAt: offer.startsAt.toISOString(),
    endsAt: offer.endsAt.toISOString(),
    usageLimit: offer.usageLimit,
    usedCount: offer.usedCount,
    isActive: offer.isActive,
    createdAt: offer.createdAt.toISOString(),
    updatedAt: offer.updatedAt.toISOString(),
  };
}

@Injectable()
export class OffersService {
  constructor(private readonly prisma: PrismaService) {}

  private assertValidValue(kind: 'PERCENT' | 'FLAT', value: number) {
    if (kind === 'PERCENT' && (value < 1 || value > 90)) {
      throw new BadRequestException('PERCENT offer value must be 1-90');
    }
    if (kind === 'FLAT' && value < 1) {
      throw new BadRequestException('FLAT offer value must be at least 1 paise');
    }
  }

  private async assertScopeOwned(
    user: AuthUser,
    productId?: string,
    showId?: string,
  ) {
    if (productId) {
      const product = await this.prisma.product.findUnique({
        where: { id: productId },
        select: { sellerId: true },
      });
      if (!product) throw new BadRequestException('Unknown productId');
      if (product.sellerId !== user.id && user.accountType !== 'ADMIN') {
        throw new ForbiddenException('You can only scope offers to your own products');
      }
    }
    if (showId) {
      const show = await this.prisma.liveShow.findUnique({
        where: { id: showId },
        select: { sellerId: true },
      });
      if (!show) throw new BadRequestException('Unknown showId');
      if (show.sellerId !== user.id && user.accountType !== 'ADMIN') {
        throw new ForbiddenException('You can only scope offers to your own shows');
      }
    }
  }

  async create(user: AuthUser, dto: CreateOfferDto) {
    this.assertValidValue(dto.kind, dto.value);
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
    const endsAt = new Date(dto.endsAt);
    if (endsAt <= startsAt) {
      throw new BadRequestException('endsAt must be after startsAt');
    }
    await this.assertScopeOwned(user, dto.productId, dto.showId);
    try {
      const offer = await this.prisma.offer.create({
        data: {
          sellerId: user.id,
          code: normalizeOfferCode(dto.code),
          title: dto.title ?? '',
          kind: dto.kind,
          value: dto.value,
          minOrderPaise: dto.minOrderPaise ?? 0,
          maxDiscountPaise: dto.maxDiscountPaise ?? null,
          productId: dto.productId ?? null,
          showId: dto.showId ?? null,
          startsAt,
          endsAt,
          usageLimit: dto.usageLimit ?? null,
          isActive: dto.isActive ?? true,
        },
      });
      return offerSummary(offer);
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        throw new ConflictException('You already have an offer with this code');
      }
      throw err;
    }
  }

  async listMine(user: AuthUser) {
    const rows = await this.prisma.offer.findMany({
      where: { sellerId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    return { items: rows.map(offerSummary) };
  }

  private async requireOwned(user: AuthUser, id: string) {
    const offer = await this.prisma.offer.findUnique({ where: { id } });
    if (!offer) throw new NotFoundException('Offer not found');
    if (offer.sellerId !== user.id && user.accountType !== 'ADMIN') {
      throw new ForbiddenException('Only the offer owner or an admin can do that');
    }
    return offer;
  }

  async update(user: AuthUser, id: string, dto: UpdateOfferDto) {
    const existing = await this.requireOwned(user, id);
    const kind = dto.kind ?? existing.kind;
    const value = dto.value ?? existing.value;
    this.assertValidValue(kind, value);
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : existing.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : existing.endsAt;
    if (endsAt <= startsAt) {
      throw new BadRequestException('endsAt must be after startsAt');
    }
    await this.assertScopeOwned(user, dto.productId, dto.showId);
    try {
      const offer = await this.prisma.offer.update({
        where: { id },
        data: {
          ...(dto.code !== undefined ? { code: normalizeOfferCode(dto.code) } : {}),
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
          ...(dto.value !== undefined ? { value: dto.value } : {}),
          ...(dto.minOrderPaise !== undefined
            ? { minOrderPaise: dto.minOrderPaise }
            : {}),
          ...(dto.maxDiscountPaise !== undefined
            ? { maxDiscountPaise: dto.maxDiscountPaise }
            : {}),
          ...(dto.productId !== undefined ? { productId: dto.productId } : {}),
          ...(dto.showId !== undefined ? { showId: dto.showId } : {}),
          ...(dto.startsAt !== undefined ? { startsAt } : {}),
          ...(dto.endsAt !== undefined ? { endsAt } : {}),
          ...(dto.usageLimit !== undefined ? { usageLimit: dto.usageLimit } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      return offerSummary(offer);
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        throw new ConflictException('You already have an offer with this code');
      }
      throw err;
    }
  }

  async remove(user: AuthUser, id: string) {
    await this.requireOwned(user, id);
    // Orders keep discountPaise/couponCode; offerId nulls via FK SET NULL.
    await this.prisma.offer.delete({ where: { id } });
    return { deleted: true, id };
  }

  /** Active offers right now, optionally scoped to a show/seller/product. */
  async listLive(opts: { showId?: string; sellerId?: string; productId?: string }) {
    const now = new Date();
    const rows = await this.prisma.offer.findMany({
      where: {
        isActive: true,
        startsAt: { lte: now },
        endsAt: { gte: now },
        ...(opts.sellerId ? { sellerId: opts.sellerId } : {}),
        ...(opts.showId
          ? { OR: [{ showId: opts.showId }, { showId: null }] }
          : {}),
        ...(opts.productId
          ? { OR: [{ productId: opts.productId }, { productId: null }] }
          : {}),
      },
      orderBy: { endsAt: 'asc' },
      take: 50,
    });
    // Hide exhausted offers from discovery.
    const usable = rows.filter(
      (o) => o.usageLimit === null || o.usedCount < o.usageLimit,
    );
    return { items: usable.map(offerSummary) };
  }

  /**
   * Find candidate offers for a code. Codes are unique per seller, so the
   * same code can exist for several sellers; checkout picks the one whose
   * seller is in the cart. When sellerId is given, narrow to that seller.
   */
  findByCode(code: string, sellerId?: string) {
    return this.prisma.offer.findMany({
      where: {
        code: normalizeOfferCode(code),
        ...(sellerId ? { sellerId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** POST /offers/validate — preview a code before checkout. */
  async validate(dto: ValidateOfferDto) {
    const candidates = await this.findByCode(dto.code, dto.sellerId);
    if (candidates.length === 0) {
      throw new BadRequestException('Invalid offer code');
    }
    let firstReason: string | null = null;
    for (const offer of candidates) {
      const reason = offerRejectionReason(offer, {
        subtotalPaise: dto.subtotalPaise,
        sellerId: dto.sellerId,
        productId: dto.productId,
        showId: dto.showId,
      });
      if (!reason) {
        return {
          valid: true,
          discountPaise: computeDiscountPaise(offer, dto.subtotalPaise),
          offer: offerSummary(offer),
        };
      }
      firstReason ??= reason;
    }
    throw new BadRequestException(firstReason ?? 'Offer cannot be applied');
  }
}
