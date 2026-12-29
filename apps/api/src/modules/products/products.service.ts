import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import {
  productSummary,
  sellerSummarySelect,
} from '../catalog/catalog.views';
import { getAvatar, normalizeAvatarId } from '../avatar/avatar.util';
import type { CreateProductDto, UpdateProductDto } from './products.dto';

export type ProductSort = 'newest' | 'price_low' | 'price_high' | 'popular';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * GET /products?category=&brand=&type=&minPricePaise=&maxPricePaise=
   *   &q=&sort=&page=&limit=
   * Public browse: search matches title/description/category/brand/type/
   * shop name. Returns a page object (items + totals) for load-more UIs.
   */
  async list(opts: {
    category?: string;
    brand?: string;
    type?: string;
    minPricePaise?: number;
    maxPricePaise?: number;
    q?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(opts.page ?? 1, 1);
    const limit = Math.min(Math.max(opts.limit ?? 24, 1), 60);
    const q = opts.q?.trim();
    const contains = q
      ? { contains: q, mode: 'insensitive' as const }
      : undefined;
    const facet = (v?: string) =>
      v && v !== 'All' ? { equals: v, mode: 'insensitive' as const } : undefined;
    const priceRange =
      opts.minPricePaise !== undefined || opts.maxPricePaise !== undefined
        ? {
            ...(opts.minPricePaise !== undefined
              ? { gte: opts.minPricePaise }
              : {}),
            ...(opts.maxPricePaise !== undefined
              ? { lte: opts.maxPricePaise }
              : {}),
          }
        : undefined;
    const where = {
      status: 'ACTIVE' as const,
      ...(opts.category && opts.category !== 'All'
        ? { category: opts.category }
        : {}),
      ...(facet(opts.brand) ? { brand: facet(opts.brand) } : {}),
      ...(facet(opts.type) ? { type: facet(opts.type) } : {}),
      ...(priceRange ? { pricePaise: priceRange } : {}),
      ...(contains
        ? {
            OR: [
              { title: contains },
              { description: contains },
              { category: contains },
              { brand: contains },
              { type: contains },
              { seller: { sellerProfile: { shopName: contains } } },
            ],
          }
        : {}),
    };
    const orderBy =
      opts.sort === 'price_low'
        ? [{ pricePaise: 'asc' as const }]
        : opts.sort === 'price_high'
          ? [{ pricePaise: 'desc' as const }]
          : opts.sort === 'popular'
            ? [
                { orderItems: { _count: 'desc' as const } },
                { createdAt: 'desc' as const },
              ]
            : opts.sort === 'rating'
              ? [{ rating: 'desc' as const }, { createdAt: 'desc' as const }]
              : [{ createdAt: 'desc' as const }];
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        // Select, never include the full seller row: it carries
        // passwordHash, which must not leave the API.
        include: { seller: { select: sellerSummarySelect } },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return {
      items: rows.map(productSummary),
      page,
      limit,
      total,
      hasMore: page * limit < total,
    };
  }

  /** GET /products/filters — distinct facets among ACTIVE products. */
  async filters() {
    const [types, brands, categories] = await Promise.all([
      this.prisma.product.findMany({
        where: { status: 'ACTIVE', type: { not: '' } },
        distinct: ['type'],
        select: { type: true },
        orderBy: { type: 'asc' },
      }),
      this.prisma.product.findMany({
        where: { status: 'ACTIVE', brand: { not: '' } },
        distinct: ['brand'],
        select: { brand: true },
        orderBy: { brand: 'asc' },
      }),
      this.prisma.product.findMany({
        where: { status: 'ACTIVE' },
        distinct: ['category'],
        select: { category: true },
        orderBy: { category: 'asc' },
      }),
    ]);
    return {
      types: types.map((r) => r.type),
      brands: brands.map((r) => r.brand),
      categories: categories.map((r) => r.category),
    };
  }

  async get(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { seller: { select: sellerSummarySelect } },
    });
    if (!product) throw new NotFoundException('Product not found');
    return productSummary(product);
  }

  /** GET /seller/products — the caller's own products, every status. */
  async listMine(user: AuthUser, opts: { page?: number; limit?: number; status?: string }) {
    const page = Math.max(opts.page ?? 1, 1);
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const status = opts.status?.toUpperCase();
    const where = {
      sellerId: user.id,
      ...(status === 'DRAFT' || status === 'ACTIVE' || status === 'SOLD_OUT' || status === 'ARCHIVED'
        ? { status: status as 'DRAFT' | 'ACTIVE' | 'SOLD_OUT' | 'ARCHIVED' }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: { seller: { select: sellerSummarySelect } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return {
      items: rows.map(productSummary),
      page,
      limit,
      total,
      hasMore: page * limit < total,
    };
  }

  async create(user: AuthUser, dto: CreateProductDto) {
    // SellerGuard already enforces this (SELLER or ADMIN); keep the check
    // so the service is safe if called from elsewhere. No silent
    // Buyer->Seller upgrade: that goes through POST /auth/become-seller.
    if (user.accountType !== 'SELLER' && user.accountType !== 'ADMIN') {
      throw new ForbiddenException(
        'Seller account required. Sign in with a Seller account, or ' +
          'upgrade via POST /auth/become-seller.',
      );
    }
    // Avatar: explicit choice wins; omitted inherits the seller
    // profile default (admins without a profile get the catalog default).
    const { avatarId: requestedAvatarId, ...rest } = dto;
    let avatarId = normalizeAvatarId(requestedAvatarId ?? undefined);
    if (!avatarId) {
      const profile = await this.prisma.sellerProfile.findUnique({
        where: { userId: user.id },
        select: { avatarId: true },
      });
      avatarId = getAvatar(profile?.avatarId).id;
    }
    const created = await this.prisma.product.create({
      data: { ...rest, avatarId, sellerId: user.id, avatarScript: null },
      include: { seller: { select: sellerSummarySelect } },
    });
    return productSummary(created);
  }

  /** Owner-or-admin gate shared by PATCH/DELETE. */
  private async requireOwned(user: AuthUser, id: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');
    if (product.sellerId !== user.id && user.accountType !== 'ADMIN') {
      throw new ForbiddenException('Only the product owner or an admin can do that');
    }
    return product;
  }

  async update(user: AuthUser, id: string, dto: UpdateProductDto) {
    await this.requireOwned(user, id);
    // Content changed -> cached avatar script may be stale.
    const { avatarId: requestedAvatarId, ...rest } = dto;
    const avatarId =
      requestedAvatarId !== undefined
        ? (normalizeAvatarId(requestedAvatarId) ?? undefined)
        : undefined;
    const contentChanged =
      avatarId !== undefined ||
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.pricePaise !== undefined ||
      dto.compareAtPaise !== undefined ||
      dto.brand !== undefined ||
      dto.type !== undefined ||
      dto.category !== undefined;
    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...rest,
        ...(avatarId !== undefined ? { avatarId } : {}),
        ...(contentChanged ? { avatarScript: null } : {}),
      },
      include: { seller: { select: sellerSummarySelect } },
    });
    return productSummary(updated);
  }

  /**
   * DELETE /products/:id — hard-deletes when nothing references the
   * product; otherwise archives it (orders/auctions keep their history).
   */
  async remove(user: AuthUser, id: string) {
    await this.requireOwned(user, id);
    const [orderItems, auctions, showProducts, offers, threads] =
      await Promise.all([
        this.prisma.orderItem.count({ where: { productId: id } }),
        this.prisma.auction.count({ where: { productId: id } }),
        this.prisma.showProduct.count({ where: { productId: id } }),
        this.prisma.offer.count({ where: { productId: id } }),
        this.prisma.messageThread.count({ where: { productId: id } }),
      ]);
    if (orderItems + auctions + showProducts + offers + threads === 0) {
      // Saves/questions/videos cascade or null out via FK rules; videos
      // keep existing with productId SET NULL.
      await this.prisma.product.delete({ where: { id } });
      return { deleted: true, archived: false, id };
    }
    await this.prisma.product.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });
    return { deleted: false, archived: true, id };
  }
}
