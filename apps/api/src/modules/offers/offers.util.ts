// Pure offer math + eligibility, shared by the offers service, order
// checkout, and scripts/feature-smoke-test.mjs (which imports the compiled
// dist copy). Money is integer paise; discounts never exceed the subtotal.

export type OfferKindInput = 'PERCENT' | 'FLAT';

export interface OfferLike {
  sellerId: string;
  code: string;
  kind: OfferKindInput;
  /** Percent 1-90 for PERCENT, paise for FLAT. */
  value: number;
  minOrderPaise: number;
  maxDiscountPaise: number | null;
  productId: string | null;
  showId: string | null;
  startsAt: Date;
  endsAt: Date;
  usageLimit: number | null;
  usedCount: number;
  isActive: boolean;
}

/** Discount for a subtotal, capped by maxDiscountPaise and the subtotal. */
export function computeDiscountPaise(
  offer: Pick<OfferLike, 'kind' | 'value' | 'maxDiscountPaise'>,
  subtotalPaise: number,
): number {
  if (subtotalPaise <= 0) return 0;
  let discount =
    offer.kind === 'PERCENT'
      ? Math.floor((subtotalPaise * offer.value) / 100)
      : offer.value;
  if (offer.maxDiscountPaise !== null && offer.maxDiscountPaise !== undefined) {
    discount = Math.min(discount, offer.maxDiscountPaise);
  }
  return Math.max(0, Math.min(discount, subtotalPaise));
}

export interface OfferCheckContext {
  subtotalPaise: number;
  sellerId?: string;
  productId?: string;
  /** Product ids in the cart/order group (product-scoped offers). */
  productIds?: string[];
  showId?: string;
  now?: Date;
}

/**
 * Returns a human-readable rejection reason, or null when the offer can
 * be applied to this context. Scope rules: seller must match when given;
 * a product-scoped offer needs that product in the cart; a show-scoped
 * offer needs the same showId.
 */
export function offerRejectionReason(
  offer: OfferLike,
  ctx: OfferCheckContext,
): string | null {
  const now = ctx.now ?? new Date();
  if (!offer.isActive) return 'This offer is not active';
  if (now < offer.startsAt) return 'This offer has not started yet';
  if (now > offer.endsAt) return 'This offer has expired';
  if (offer.usageLimit !== null && offer.usedCount >= offer.usageLimit) {
    return 'This offer has reached its usage limit';
  }
  if (ctx.sellerId && offer.sellerId !== ctx.sellerId) {
    return 'This code is not valid for this seller';
  }
  if (offer.productId) {
    const ids = ctx.productIds ?? (ctx.productId ? [ctx.productId] : []);
    if (ids.length > 0 && !ids.includes(offer.productId)) {
      return 'This code is not valid for these products';
    }
    if (ids.length === 0 && ctx.productId !== offer.productId) {
      return 'This code is not valid for this product';
    }
  }
  if (offer.showId && ctx.showId !== offer.showId) {
    return 'This code is only valid during its live show';
  }
  if (ctx.subtotalPaise < offer.minOrderPaise) {
    return `Minimum order of ₹${Math.ceil(offer.minOrderPaise / 100)} required for this code`;
  }
  return null;
}

/** Normalize a coupon code for storage/lookup (trim + uppercase). */
export function normalizeOfferCode(code: string): string {
  return code.trim().toUpperCase();
}
