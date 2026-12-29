import { create } from 'zustand';
import type { CartLine, Product } from '../types';

interface CartState {
  lines: CartLine[];
  /** Offer code applied in cart or tapped in a live room (validated at
   *  checkout; discount is recomputed against the live subtotal). */
  appliedOfferCode: string | null;
  setAppliedOfferCode: (code: string | null) => void;
  add: (product: Product, quantity?: number) => void;
  remove: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  clear: () => void;
  totalPaise: () => number;
  count: () => number;
}

export const useCart = create<CartState>((set, get) => ({
  lines: [],
  appliedOfferCode: null,
  setAppliedOfferCode: (code) => set({ appliedOfferCode: code }),
  add: (product, quantity = 1) =>
    set((state) => {
      const existing = state.lines.find((l) => l.product.id === product.id);
      if (existing) {
        return {
          lines: state.lines.map((l) =>
            l.product.id === product.id
              ? { ...l, quantity: l.quantity + quantity }
              : l,
          ),
        };
      }
      return { lines: [...state.lines, { product, quantity }] };
    }),
  remove: (productId) =>
    set((state) => ({ lines: state.lines.filter((l) => l.product.id !== productId) })),
  setQuantity: (productId, quantity) =>
    set((state) => ({
      lines:
        quantity <= 0
          ? state.lines.filter((l) => l.product.id !== productId)
          : state.lines.map((l) =>
              l.product.id === productId ? { ...l, quantity } : l,
            ),
    })),
  clear: () => set({ lines: [], appliedOfferCode: null }),
  totalPaise: () =>
    get().lines.reduce((sum, l) => sum + l.product.pricePaise * l.quantity, 0),
  count: () => get().lines.reduce((sum, l) => sum + l.quantity, 0),
}));
