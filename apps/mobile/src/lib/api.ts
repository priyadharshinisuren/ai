import {
  MOCK_SELLER_ID,
  feedItems,
  homeCategories,
  liveShows,
  mockAdminUsers,
  mockAvatarQuestions,
  mockChatStore,
  mockNotifications,
  mockOffers,
  mockOrders,
  mockSellerDashboard,
  products,
  sellers,
} from '../data/mock';
import {
  AVATARS,
  DEFAULT_AVATAR_ID,
  getAvatar,
  getSavedAvatarChoice,
  getSavedSellerDefaultAvatarId,
  isAvatarId,
  normalizeAvatarPersona,
  saveSellerDefaultAvatarId,
} from './avatars';
import {
  answerAvatarQuestion,
  buildAvatarScript,
  buildHighlights,
} from './avatarQa';
import { getCurrentUserId } from './settings';
import {
  build10MinuteScript,
  buildDemoPrerecordedVideo,
  buildDemoPrerecordedVideos,
  buildEmmaProductVideo,
  chaptersFromScript,
  deleteLocalPrerecordedVideo,
  loadLocalPrerecordedVideos,
  sanitizePrerecordedVideo,
  saveLocalPrerecordedVideo,
} from './prerecorded';
import type {
  AdminOverview,
  AdminUser,
  AvatarAnswer,
  AvatarInfo,
  AvatarPersona,
  AvatarQuestion,
  AvatarsResponse,
  ChatMessage,
  ChatThread,
  FeedPage,
  HomeCategory,
  AppNotification,
  LiveShowSummary,
  NotificationsPage,
  Offer,
  OfferValidation,
  Order,
  Product,
  ProductFilters,
  ProductInput,
  ProductPage,
  ProductSort,
  RazorpayOrderResponse,
  SearchResults,
  SellerAvatarSetting,
  SellerDashboard,
  AvatarProviderStatus,
  NuanceSessionResult,
  PrerecordedAvatarVideo,
} from '../types';
import { getAccessToken, refreshAccessToken } from './auth';
import { DEFAULT_API_URL, USE_MOCKS, getApiUrl } from './settings';

// API client. Defaults to the mock data layer so the app runs standalone;
// set EXPO_PUBLIC_USE_MOCKS=false and EXPO_PUBLIC_API_URL to hit the real
// API. Real-mode requests carry the JWT access token (auth.ts) and
// refresh it once on 401 before retrying.

/** Env/default endpoint. The live value may be overridden on the Sign-in
 *  screen (persisted) — always call getApiUrl() for requests. */
export const API_URL = DEFAULT_API_URL;
export { USE_MOCKS, getApiUrl };

export interface LiveKitTokenResponse {
  url: string;
  token: string;
  roomName: string;
  role: 'host' | 'viewer';
  identity: string;
}

export interface ShowAuctionResponse {
  showId: string;
  showStatus: string;
  serverNow: string;
  activeAuction: {
    id: string;
    productId: string;
    startPricePaise: number;
    currentPricePaise: number;
    minIncrementPaise: number;
    currentWinnerId: string | null;
    status: string;
    endsAt: string;
  } | null;
  pinnedProduct: {
    id: string;
    title: string;
    pricePaise: number;
    compareAtPaise: number | null;
    imageUrls: string[];
    avatarId?: string | null;
  } | null;
  lastEndedAuction: {
    showId: string;
    auctionId: string;
    winnerId: string | null;
    winnerName: string | null;
    finalPricePaise: number;
    orderId: string | null;
    endedAt: string;
    serverNow: string;
  } | null;
}

export interface ShowResponse {
  id: string;
  sellerId: string;
  title: string;
  status: string;
  roomId: string | null;
}

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  retried = false,
): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${getApiUrl()}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Access token expired: rotate the refresh token once, then retry.
  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    const fresh = await refreshAccessToken();
    if (fresh) return request<T>(method, path, body, true);
  }
  if (!res.ok) {
    // Nest error bodies look like { statusCode, message }.
    let detail = '';
    try {
      const data = (await res.json()) as { message?: string | string[] };
      detail = Array.isArray(data.message)
        ? data.message.join(', ')
        : (data.message ?? '');
    } catch {
      // non-JSON error body; status alone is enough
    }
    throw new Error(
      `${method} ${path} failed: ${res.status}${detail ? ` — ${detail}` : ''}`,
    );
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const get = <T,>(path: string) => request<T>('GET', path);
const post = <T,>(path: string, body?: unknown) =>
  request<T>('POST', path, body);
const patch = <T,>(path: string, body?: unknown) =>
  request<T>('PATCH', path, body);
const del = <T,>(path: string) => request<T>('DELETE', path);

/** List endpoints return either a bare array or { items: [...] } —
 *  normalize both so screens always get an array. */
const getList = async <T,>(path: string): Promise<T[]> => {
  const data = await get<T[] | { items?: T[] }>(path);
  if (Array.isArray(data)) return data;
  return data?.items ?? [];
};

const qs = (params: Record<string, string | number | undefined>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
};

/** Uploads come back as '/uploads/x.jpg' — prefix the API base for display.
 *  Local picker URIs (file:/content:/blob:/data:) pass through untouched. */
export function resolveImageUrl(url?: string | null): string | null {
  if (!url) return null;
  if (/^(https?:|file:|content:|blob:|data:)/.test(url)) return url;
  return `${getApiUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
}

export const productImageUrl = (p: Product): string | null =>
  resolveImageUrl(p.imageUrl ?? p.imageUrls?.[0]);

// --- Mock discovery helpers (same shapes as the API DTOs) ---

const mockSeller = (sellerId: string) =>
  sellers.find((s) => s.id === sellerId) ?? sellers[0];

const mockProduct = (p: Product): Product => ({
  ...p,
  avatarId: p.avatarId ?? DEFAULT_AVATAR_ID,
  seller: mockSeller(p.sellerId),
});

const mockShowSummary = (
  show: (typeof liveShows)[number],
): LiveShowSummary => {
  const seller =
    sellers.find((s) => s.shopName === show.sellerHandle) ?? sellers[0];
  const pinned =
    products.find((p) => p.category === show.category) ?? products[0];
  return {
    id: show.id,
    sellerId: seller.id,
    title: show.title,
    status: 'LIVE',
    category: show.category,
    scheduledAt: null,
    startedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    viewerCount: show.viewerCount,
    thumbnail: {
      imageUrl: null,
      emoji: show.thumbEmoji,
      colors: show.thumbColors,
      gradientSeed: show.id,
    },
    seller,
    pinnedProduct: mockProduct(pinned),
    activeAuction: {
      id: `mock-auction-${show.id}`,
      productId: pinned.id,
      startPricePaise: show.startingBidPaise,
      currentPricePaise: show.startingBidPaise,
      minIncrementPaise: 10000,
      currentWinnerId: null,
      status: 'LIVE',
      endsAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    },
  };
};

const matchesQuery = (q: string, ...fields: (string | undefined)[]) =>
  fields.some((f) => f?.toLowerCase().includes(q.toLowerCase()));


// --- Mock helpers for offers/orders/payments/admin ---

const mockOrderKeys = new Map<string, Order[]>();

function validateMockOffer(
  code: string,
  subtotalPaise: number,
  scope: { sellerId?: string; productId?: string; showId?: string } = {},
): OfferValidation {
  const offer = mockOffers.find(
    (o) => o.code === code.trim().toUpperCase(),
  );
  if (!offer || offer.active === false)
    return { valid: false, discountPaise: 0, offer: null, message: 'That code is not valid.' };
  if (Date.parse(offer.endsAt) <= Date.now())
    return { valid: false, discountPaise: 0, offer, message: 'That code has expired.' };
  if (offer.sellerId && scope.sellerId && offer.sellerId !== scope.sellerId)
    return { valid: false, discountPaise: 0, offer, message: 'That code is for a different seller.' };
  if (offer.productId && scope.productId && offer.productId !== scope.productId)
    return { valid: false, discountPaise: 0, offer, message: 'That code is for a different product.' };
  if (subtotalPaise < offer.minOrderPaise)
    return {
      valid: false, discountPaise: 0, offer,
      message: `Add items worth ₹${Math.ceil((offer.minOrderPaise - subtotalPaise) / 100)} more to use ${offer.code}.`,
    };
  let discount =
    offer.kind === 'PERCENT'
      ? Math.floor((subtotalPaise * offer.value) / 100)
      : offer.value;
  if (offer.maxDiscountPaise) discount = Math.min(discount, offer.maxDiscountPaise);
  discount = Math.min(discount, subtotalPaise);
  return { valid: true, discountPaise: discount, offer };
}

function mockMarkPaid(orderId: string): Order {
  const order = mockOrders.find((o) => o.id === orderId);
  if (!order) throw new Error('Order not found.');
  order.status = 'PAID';
  order.payments = [
    ...(order.payments ?? []),
    { id: `pay-${Date.now()}`, status: 'PAID', amountPaise: order.totalPaise, provider: 'demo' },
  ];
  return order;
}

function mockAdminOverview(days: number): AdminOverview {
  const series = Array.from({ length: days }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (days - 1 - i));
    // Deterministic pseudo-random so the chart is stable between renders.
    const seed = Math.sin(i * 12.9898) * 43758.5453;
    const frac = seed - Math.floor(seed);
    const orders = 8 + Math.round(frac * 30) + Math.round(i / 4);
    return {
      date: day.toISOString().slice(0, 10),
      orders,
      revenuePaise: orders * (145000 + Math.round(frac * 90000)),
    };
  });
  return {
    kpis: {
      users: mockAdminUsers.length + 1240,
      sellers: sellers.length + 86,
      buyers: 1155,
      products: products.length + 214,
      activeProducts: products.filter((p) => p.status !== 'ARCHIVED').length + 198,
      liveShows: liveShows.length,
      orders: series.reduce((a, d) => a + d.orders, 0),
      revenuePaise: series.reduce((a, d) => a + d.revenuePaise, 0),
      auctions: 342,
      bids: 4918,
      pendingPayments: mockOrders.filter((o) => o.status === 'PENDING_PAYMENT').length + 6,
    },
    series,
    recentOrders: mockOrders.slice(0, 5),
    recentUsers: mockAdminUsers.slice(0, 5),
    recentProducts: products.slice(0, 5).map(mockProduct),
    topSellers: sellers.slice(0, 4).map((s, i) => ({
      id: s.id, shopName: s.shopName,
      orders: 128 - i * 23, revenuePaise: 28412900 - i * 4200000,
    })),
  };
}

// --- AI avatar presenter helpers ---

/** Mock seller default presenter (persisted in AsyncStorage). */
let mockSellerAvatarId: string | null = null;

async function loadMockSellerAvatarId(): Promise<string> {
  if (mockSellerAvatarId) return mockSellerAvatarId;
  mockSellerAvatarId =
    (await getSavedSellerDefaultAvatarId()) ?? DEFAULT_AVATAR_ID;
  return mockSellerAvatarId;
}

/** Tolerate seller-avatar response variants: {avatarId, avatar},
 *  {avatar: persona}, a bare persona, or {defaultAvatarId}. */
function normalizeSellerAvatar(
  raw: unknown,
  fallbackId?: string,
): SellerAvatarSetting {
  const data = (raw ?? {}) as {
    avatarId?: string;
    defaultAvatarId?: string;
    avatar?: Partial<AvatarPersona>;
    id?: string;
    name?: string;
  };
  const personaRaw =
    data.avatar ?? (data.id && data.name ? (data as Partial<AvatarPersona>) : undefined);
  const avatarId =
    data.avatarId ?? data.defaultAvatarId ?? personaRaw?.id ?? fallbackId;
  const avatar = normalizeAvatarPersona(personaRaw, avatarId);
  return { avatarId: avatar.id, avatar };
}

function normalizeAvatarInfo(
  raw: AvatarInfo,
  requestedAvatarId?: string,
): AvatarInfo {
  const avatar = normalizeAvatarPersona(raw.avatar, requestedAvatarId);
  return {
    ...raw,
    avatar,
    availableAvatars: raw.availableAvatars?.length
      ? raw.availableAvatars.map((a) => normalizeAvatarPersona(a))
      : AVATARS,
    product: {
      ...raw.product,
      // Only fill a missing product avatarId from the resolved persona
      // when this wasn't a preview override of another presenter.
      avatarId:
        raw.product.avatarId ??
        (requestedAvatarId ? null : avatar.id),
    },
  };
}

export const api = {
  // --- Discovery: Home / Explore (public, no auth needed) ---

  async getCategories(): Promise<HomeCategory[]> {
    const mock = () =>
      homeCategories
        .filter((c) => c.id !== 'for-you')
        .map((c) => ({
          ...c,
          productCount: products.filter((p) => p.category === c.label).length,
          showCount: liveShows.filter((s) => s.category === c.label).length,
          count:
            products.filter((p) => p.category === c.label).length +
            liveShows.filter((s) => s.category === c.label).length,
        }));
    if (USE_MOCKS) return mock();
    try {
      const remote = await get<HomeCategory[]>('/categories');
      return Array.isArray(remote) && remote.length > 0 ? remote : mock();
    } catch {
      return mock(); // no backend: Home still renders (v0.3.10)
    }
  },

  /** Live + scheduled show cards; pass status for one bucket only. */
  async getLiveShows(opts: {
    category?: string;
    q?: string;
    status?: string;
  } = {}): Promise<LiveShowSummary[]> {
    if (USE_MOCKS) {
      if (opts.status && opts.status.toLowerCase() === 'scheduled') {
        return liveShows.slice(0, 2).map((show, i) => ({
          ...mockShowSummary(show),
          id: `upcoming-${show.id}`,
          status: 'SCHEDULED',
          title: `${show.title} — encore`,
          scheduledAt: new Date(Date.now() + (i + 1) * 86400000).toISOString(),
          startedAt: null,
          viewerCount: 0,
          activeAuction: null,
        }));
      }
      if (opts.status && opts.status.toLowerCase() !== 'live') return [];
      return liveShows
        .filter(
          (s) =>
            (!opts.category ||
              opts.category === 'For You' ||
              s.category === opts.category) &&
            (!opts.q || matchesQuery(opts.q, s.title, s.sellerHandle, s.category)),
        )
        .map(mockShowSummary);
    }
    const params = new URLSearchParams();
    if (opts.category && opts.category !== 'For You') {
      params.set('category', opts.category);
    }
    if (opts.q) params.set('q', opts.q);
    const path = opts.status
      ? `/shows?status=${encodeURIComponent(opts.status)}&${params.toString()}`
      : `/shows/live?${params.toString()}`;
    return get<LiveShowSummary[]>(path);
  },

  async getFeed(opts: {
    cursor?: string | null;
    category?: string;
    limit?: number;
  } = {}): Promise<FeedPage> {
    const limit = opts.limit ?? 10;
    const mock = (): FeedPage => {
      const offset = parseInt(opts.cursor ?? '0', 10) || 0;
      const all = feedItems
        .filter(
          (i) =>
            !opts.category ||
            opts.category === 'For You' ||
            i.product.category === opts.category,
        )
        .map((i) => ({ ...i, type: i.kind, product: mockProduct(i.product) }));
      return {
        items: all.slice(offset, offset + limit),
        nextCursor:
          offset + limit < all.length ? String(offset + limit) : null,
      };
    };
    if (USE_MOCKS) return mock();
    const params = new URLSearchParams();
    if (opts.cursor) params.set('cursor', opts.cursor);
    if (opts.category && opts.category !== 'For You') {
      params.set('category', opts.category);
    }
    params.set('limit', String(limit));
    try {
      const remote = await get<FeedPage>(`/feed?${params.toString()}`);
      return remote?.items?.length ? remote : mock();
    } catch {
      return mock(); // no backend: 10-min shows feed still comes
    }
  },

  async getProducts(opts: {
    category?: string;
    q?: string;
    sort?: ProductSort;
    brand?: string;
    type?: string;
    minPricePaise?: number;
    maxPricePaise?: number;
    page?: number;
    limit?: number;
  } = {}): Promise<ProductPage> {
    const page = opts.page ?? 1;
    const limit = opts.limit ?? 24;
    if (USE_MOCKS) {
      const filtered = products
        .filter(
          (p) =>
            p.status !== 'ARCHIVED' &&
            (!opts.category ||
              opts.category === 'All' ||
              p.category === opts.category) &&
            (!opts.brand || p.brand === opts.brand) &&
            (!opts.type || p.type === opts.type) &&
            (opts.minPricePaise === undefined ||
              p.pricePaise >= opts.minPricePaise) &&
            (opts.maxPricePaise === undefined ||
              p.pricePaise <= opts.maxPricePaise) &&
            (!opts.q ||
              matchesQuery(
                opts.q,
                p.title,
                p.description,
                p.category,
                p.brand ?? undefined,
                p.type ?? undefined,
                mockSeller(p.sellerId).shopName,
              )),
        )
        .map(mockProduct);
      if (opts.sort === 'price_low') filtered.sort((a, b) => a.pricePaise - b.pricePaise);
      if (opts.sort === 'price_high') filtered.sort((a, b) => b.pricePaise - a.pricePaise);
      // 'popular'/'newest': mock order is already curated.
      return {
        items: filtered.slice((page - 1) * limit, page * limit),
        page,
        limit,
        total: filtered.length,
        hasMore: page * limit < filtered.length,
      };
    }
    const params = new URLSearchParams();
    if (opts.category && opts.category !== 'All') {
      params.set('category', opts.category);
    }
    if (opts.q) params.set('q', opts.q);
    if (opts.sort) params.set('sort', opts.sort);
    if (opts.brand) params.set('brand', opts.brand);
    if (opts.type) params.set('type', opts.type);
    if (opts.minPricePaise !== undefined)
      params.set('minPricePaise', String(opts.minPricePaise));
    if (opts.maxPricePaise !== undefined)
      params.set('maxPricePaise', String(opts.maxPricePaise));
    params.set('page', String(page));
    params.set('limit', String(limit));
    return get<ProductPage>(`/products?${params.toString()}`);
  },

  async getProduct(id: string): Promise<Product | undefined> {
    if (USE_MOCKS) {
      const found = products.find((p) => p.id === id);
      return found ? mockProduct(found) : undefined;
    }
    return get<Product>(`/products/${encodeURIComponent(id)}`);
  },

  /** Combined search: products + live/scheduled shows + sellers. */
  async search(q: string): Promise<SearchResults> {
    if (USE_MOCKS) {
      const query = q.trim();
      if (!query) return { query, products: [], shows: [], sellers: [] };
      return {
        query,
        products: products
          .filter((p) =>
            matchesQuery(query, p.title, p.description, p.category, mockSeller(p.sellerId).shopName),
          )
          .map(mockProduct),
        shows: liveShows
          .filter((s) => matchesQuery(query, s.title, s.sellerHandle, s.category))
          .map(mockShowSummary),
        sellers: sellers.filter((s) => matchesQuery(query, s.shopName)),
      };
    }
    return get<SearchResults>(`/search?q=${encodeURIComponent(q)}`);
  },

  // --- Live shows / LiveKit (real API only; callers check USE_MOCKS) ---

  async createShow(title: string): Promise<ShowResponse> {
    // Seller identity is the JWT user, decided server-side.
    return post<ShowResponse>('/shows', { title });
  },

  async startShow(showId: string): Promise<ShowResponse> {
    return post<ShowResponse>(`/shows/${showId}/start`);
  },

  async pinProduct(showId: string, productId: string): Promise<unknown> {
    return post(`/shows/${showId}/pin`, { productId });
  },

  /**
   * Active auction + pinned product for a show (GET /shows/:id/auction).
   * The live room also gets this over the socket as `show_state` on join;
   * this REST call covers first render / resync after reconnect. Types live
   * in src/lib/socket.ts to avoid a circular import here.
   */
  async getShowAuction(showId: string): Promise<ShowAuctionResponse> {
    return get<ShowAuctionResponse>(`/shows/${showId}/auction`);
  },

  /**
   * Fetch a LiveKit join token. Identity/role come from the JWT
   * (Authorization header via request()): host (publish) if you are the
   * show's seller, otherwise viewer (subscribe). Throws with the API's
   * message on 401/503 — the live room falls back to demo mode.
   */
  async getLiveKitToken(showId: string): Promise<LiveKitTokenResponse> {
    return post<LiveKitTokenResponse>(`/shows/${showId}/livekit-token`);
  },

  // --- Orders & notifications (guarded; mock shapes in demo mode) ---

  /** Purchases + sales for the signed-in user, incl. auction wins. */
  async getOrders(): Promise<Order[]> {
    if (USE_MOCKS) return mockOrders;
    return get<Order[]>('/orders');
  },

  async getNotifications(): Promise<NotificationsPage> {
    if (USE_MOCKS) {
      return {
        items: mockNotifications,
        unreadCount: mockNotifications.filter((n) => !n.readAt).length,
      };
    }
    return get<NotificationsPage>('/notifications');
  },

  async markNotificationRead(id: string): Promise<AppNotification | null> {
    if (USE_MOCKS) {
      const found = mockNotifications.find((n) => n.id === id);
      if (found && !found.readAt) found.readAt = new Date().toISOString();
      return found ?? null;
    }
    return post<AppNotification>(`/notifications/${id}/read`);
  },

  async markAllNotificationsRead(): Promise<{ unreadCount: number }> {
    if (USE_MOCKS) {
      for (const n of mockNotifications) {
        if (!n.readAt) n.readAt = new Date().toISOString();
      }
      return { unreadCount: 0 };
    }
    return post<{ unreadCount: number }>('/notifications/read-all');
  },

  /** Place a bid (POST /auctions/:id/bid, JWT identity server-side).
   *  Mock mode resolves locally; callers label demo bids honestly. */
  async placeBid(
    auctionId: string,
    amountPaise: number,
  ): Promise<{ auctionId: string; amountPaise: number; demo: boolean }> {
    if (USE_MOCKS) return { auctionId, amountPaise, demo: true };
    await post(`/auctions/${encodeURIComponent(auctionId)}/bid`, {
      amountPaise,
      idempotencyKey: `bid-${auctionId}-${amountPaise}-${Date.now()}`,
    });
    return { auctionId, amountPaise, demo: false };
  },

  /** Seller hammer: close an auction now (winner order + broadcast). */
  async closeAuction(auctionId: string): Promise<unknown> {
    return post(`/auctions/${auctionId}/close`);
  },

  /** Seller dashboard aggregates (SELLER only; mock data in demo mode). */
  async getSellerDashboard(): Promise<SellerDashboard> {
    if (USE_MOCKS) return mockSellerDashboard;
    return get<SellerDashboard>('/seller/dashboard');
  },

  // --- Shop filters / seller product CRUD / uploads ---

  async getProductFilters(): Promise<ProductFilters> {
    if (USE_MOCKS) {
      const uniq = (vals: (string | null | undefined)[]) =>
        [...new Set(vals.filter(Boolean) as string[])].sort();
      return {
        types: uniq(products.map((p) => p.type)),
        brands: uniq(products.map((p) => p.brand)),
        categories: uniq(products.map((p) => p.category)),
      };
    }
    return get<ProductFilters>('/products/filters');
  },

  async getSellerProducts(): Promise<Product[]> {
    if (USE_MOCKS) {
      return products
        .filter((p) => p.sellerId === MOCK_SELLER_ID)
        .map(mockProduct);
    }
    return getList<Product>('/seller/products');
  },

  async createProduct(input: ProductInput): Promise<Product> {
    if (USE_MOCKS) {
      const created: Product = {
        id: `p-${Date.now()}`,
        sellerId: MOCK_SELLER_ID,
        imageColor: '#f4005f',
        emoji: '🛍️',
        rating: 0,
        ratingCount: 0,
        status: input.status ?? 'ACTIVE',
        createdAt: new Date().toISOString(),
        ...input,
        // Omitted avatarId inherits the seller default presenter.
        avatarId: input.avatarId ?? (await loadMockSellerAvatarId()),
        imageUrl: input.imageUrls?.[0] ?? null,
      };
      products.unshift(created);
      return mockProduct(created);
    }
    return post<Product>('/products', input);
  },

  async updateProduct(id: string, input: Partial<ProductInput>): Promise<Product> {
    if (USE_MOCKS) {
      const found = products.find((p) => p.id === id);
      if (!found) throw new Error('Product not found.');
      Object.assign(found, input);
      if (input.imageUrls) found.imageUrl = input.imageUrls[0] ?? null;
      return mockProduct(found);
    }
    return patch<Product>(`/products/${encodeURIComponent(id)}`, input);
  },

  async deleteProduct(id: string): Promise<void> {
    if (USE_MOCKS) {
      const i = products.findIndex((p) => p.id === id);
      if (i >= 0) products.splice(i, 1);
      return;
    }
    await del(`/products/${encodeURIComponent(id)}`);
  },

  /** Multipart image upload (field 'file'). Mock mode keeps the local URI. */
  async uploadImage(uri: string): Promise<{ url: string }> {
    if (USE_MOCKS) return { url: uri };
    const form = new FormData();
    const name = uri.split('/').pop() || 'photo.jpg';
    const ext = name.split('.').pop()?.toLowerCase() ?? 'jpg';
    // React Native FormData file part; on web the picker gives a blob: URI
    // which fetch() can read back into a Blob.
    if (uri.startsWith('blob:') || uri.startsWith('data:')) {
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, name.includes('.') ? name : `photo.${ext}`);
    } else {
      form.append('file', {
        uri,
        name,
        type: ext === 'png' ? 'image/png' : 'image/jpeg',
      } as unknown as Blob);
    }
    const token = getAccessToken();
    const res = await fetch(`${getApiUrl()}/uploads/image`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    if (!res.ok) throw new Error(`Image upload failed: ${res.status}`);
    return res.json() as Promise<{ url: string }>;
  },

  // --- Orders (create) / offers / payments ---

  async createOrder(input: {
    items: { productId: string; quantity: number }[];
    offerCode?: string;
    showId?: string;
    idempotencyKey?: string;
  }): Promise<Order[]> {
    if (USE_MOCKS) {
      if (input.idempotencyKey && mockOrderKeys.has(input.idempotencyKey)) {
        return mockOrderKeys.get(input.idempotencyKey)!;
      }
      const lines = input.items.map((i) => {
        const product = products.find((p) => p.id === i.productId);
        if (!product) throw new Error(`Product ${i.productId} not found.`);
        if (product.stock < i.quantity)
          throw new Error(`Only ${product.stock} left of ${product.title}.`);
        return { product, quantity: i.quantity };
      });
      const subtotal = lines.reduce(
        (sum, l) => sum + l.product.pricePaise * l.quantity, 0,
      );
      let discount = 0;
      if (input.offerCode) {
        const v = validateMockOffer(input.offerCode, subtotal);
        if (!v.valid) throw new Error(v.message ?? 'Offer code is not valid.');
        discount = v.discountPaise;
      }
      // One order per seller (mirrors the API); discount lands on the first.
      const bySeller = new Map<string, typeof lines>();
      for (const l of lines) {
        const arr = bySeller.get(l.product.sellerId) ?? [];
        arr.push(l);
        bySeller.set(l.product.sellerId, arr);
      }
      const created: Order[] = [...bySeller.entries()].map(
        ([sellerId, sellerLines], idx) => {
          const sub = sellerLines.reduce(
            (sum, l) => sum + l.product.pricePaise * l.quantity, 0,
          );
          const disc = idx === 0 ? Math.min(discount, sub) : 0;
          const shipping = 4900;
          const seller = mockSeller(sellerId);
          return {
            id: `mock-order-${Date.now()}-${idx}`,
            buyerId: getCurrentUserId(),
            sellerId,
            auctionId: null,
            status: 'PENDING_PAYMENT',
            subtotalPaise: sub,
            discountPaise: disc,
            shippingPaise: shipping,
            totalPaise: sub - disc + shipping,
            createdAt: new Date().toISOString(),
            offerCode: input.offerCode ?? null,
            items: sellerLines.map((l) => ({
              productId: l.product.id,
              pricePaise: l.product.pricePaise,
              quantity: l.quantity,
              source: 'SHOP',
              product: mockProduct(l.product),
            })),
            seller: {
              id: sellerId, name: seller.shopName, email: null,
              sellerProfile: { shopName: seller.shopName },
            },
            payments: [],
          };
        },
      );
      for (const l of lines) l.product.stock -= l.quantity;
      mockOrders.unshift(...created);
      if (input.idempotencyKey) mockOrderKeys.set(input.idempotencyKey, created);
      return created;
    }
    return post<Order[]>('/orders', input);
  },

  async getOrder(id: string): Promise<Order> {
    if (USE_MOCKS) {
      const found = mockOrders.find((o) => o.id === id);
      if (!found) throw new Error('Order not found.');
      return found;
    }
    return get<Order>(`/orders/${encodeURIComponent(id)}`);
  },

  async getLiveOffers(opts: { showId?: string; sellerId?: string } = {}): Promise<Offer[]> {
    if (USE_MOCKS) {
      return mockOffers.filter(
        (o) =>
          o.active !== false &&
          Date.parse(o.endsAt) > Date.now() &&
          (!opts.showId || !o.showId || o.showId === opts.showId) &&
          (!opts.sellerId || !o.sellerId || o.sellerId === opts.sellerId),
      );
    }
    return getList<Offer>(`/offers/live${qs(opts)}`);
  },

  async validateOffer(input: {
    code: string;
    subtotalPaise: number;
    sellerId?: string;
    productId?: string;
    showId?: string;
  }): Promise<OfferValidation> {
    if (USE_MOCKS) return validateMockOffer(input.code, input.subtotalPaise, input);
    return post<OfferValidation>('/offers/validate', input);
  },

  async getMyOffers(): Promise<Offer[]> {
    if (USE_MOCKS) {
      return mockOffers.filter(
        (o) => !o.sellerId || o.sellerId === MOCK_SELLER_ID,
      );
    }
    return getList<Offer>('/offers/mine');
  },

  async createOffer(input: {
    code: string; title: string; kind: 'PERCENT' | 'FLAT'; value: number;
    minOrderPaise: number; maxDiscountPaise?: number; productId?: string;
    showId?: string; endsAt: string; usageLimit?: number;
  }): Promise<Offer> {
    if (USE_MOCKS) {
      if (mockOffers.some((o) => o.code === input.code.toUpperCase()))
        throw new Error(`Code ${input.code.toUpperCase()} already exists.`);
      const offer: Offer = {
        id: `offer-${Date.now()}`,
        ...input,
        code: input.code.toUpperCase(),
        sellerId: MOCK_SELLER_ID,
        usedCount: 0,
        active: true,
      };
      mockOffers.unshift(offer);
      return offer;
    }
    return post<Offer>('/offers', input);
  },

  async updateOffer(id: string, input: Partial<Offer>): Promise<Offer> {
    if (USE_MOCKS) {
      const found = mockOffers.find((o) => o.id === id);
      if (!found) throw new Error('Offer not found.');
      Object.assign(found, input);
      return found;
    }
    return patch<Offer>(`/offers/${encodeURIComponent(id)}`, input);
  },

  async deleteOffer(id: string): Promise<void> {
    if (USE_MOCKS) {
      const i = mockOffers.findIndex((o) => o.id === id);
      if (i >= 0) mockOffers.splice(i, 1);
      return;
    }
    await del(`/offers/${encodeURIComponent(id)}`);
  },

  async razorpayOrder(orderId: string): Promise<RazorpayOrderResponse> {
    if (USE_MOCKS) {
      const order = mockOrders.find((o) => o.id === orderId);
      return {
        mode: 'demo',
        configured: false,
        orderId,
        amountPaise: order?.totalPaise ?? 0,
        message:
          'Demo payment (Razorpay test keys not configured). No real money moves.',
      };
    }
    return post<RazorpayOrderResponse>('/payments/razorpay/order', { orderId });
  },

  async razorpayVerify(input: {
    orderId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): Promise<{ status: string; order: Order }> {
    if (USE_MOCKS) {
      const order = mockMarkPaid(input.orderId);
      return { status: 'PAID', order };
    }
    return post('/payments/razorpay/verify', input);
  },

  async demoConfirmPayment(orderId: string): Promise<{ status: string; order: Order }> {
    if (USE_MOCKS) return { status: 'PAID', order: mockMarkPaid(orderId) };
    return post('/payments/demo/confirm', { orderId });
  },

  // --- AI avatar presenters (Aria/Kabir/Meera/Pip) ---

  async getAvatars(): Promise<AvatarsResponse> {
    if (USE_MOCKS) {
      return { items: AVATARS, defaultId: DEFAULT_AVATAR_ID };
    }
    const data = await get<AvatarsResponse | AvatarPersona[]>('/avatars');
    const items = Array.isArray(data) ? data : (data.items ?? []);
    return {
      items: items.length
        ? items.map((a) => normalizeAvatarPersona(a))
        : AVATARS,
      defaultId:
        (!Array.isArray(data) && data.defaultId) || DEFAULT_AVATAR_ID,
    };
  },

  /**
   * Presenter script for a product. avatarId is a preview override
   * (customer switching presenter); without it the customer's saved
   * choice for this product wins in mock mode, else the product's own
   * avatarId (server-resolved in real mode), else Aria.
   */
  async getProductAvatar(
    productId: string,
    avatarId?: string,
  ): Promise<AvatarInfo> {
    if (USE_MOCKS) {
      const found = products.find((p) => p.id === productId);
      if (!found) throw new Error('Product not found.');
      const product = mockProduct(found);
      const persona = getAvatar(
        (isAvatarId(avatarId) ? avatarId : null) ??
          (await getSavedAvatarChoice(productId)) ??
          product.avatarId,
      );
      const offers = await this.getLiveOffers({ sellerId: product.sellerId });
      return {
        productId,
        avatar: persona,
        availableAvatars: AVATARS,
        script: buildAvatarScript(product, offers, persona),
        highlights: buildHighlights(product, offers),
        product,
        offers,
      };
    }
    const raw = await get<AvatarInfo>(
      `/products/${encodeURIComponent(productId)}/avatar${qs({ avatarId })}`,
    );
    return normalizeAvatarInfo(raw, avatarId);
  },

  /** Back-compat alias for getProductAvatar. */
  async getAvatar(productId: string, avatarId?: string): Promise<AvatarInfo> {
    return this.getProductAvatar(productId, avatarId);
  },

  async askAvatar(
    productId: string,
    question: string,
    avatarId?: string,
  ): Promise<AvatarAnswer> {
    if (USE_MOCKS) {
      const found = products.find((p) => p.id === productId);
      if (!found) throw new Error('Product not found.');
      const product = mockProduct(found);
      const persona = getAvatar(
        (isAvatarId(avatarId) ? avatarId : null) ??
          (await getSavedAvatarChoice(productId)) ??
          product.avatarId,
      );
      const offers = await this.getLiveOffers({ sellerId: product.sellerId });
      const result = answerAvatarQuestion(product, offers, question, persona);
      const list = (mockAvatarQuestions[productId] ??= []);
      list.unshift({
        id: `q-${Date.now()}`,
        question,
        answer: result.answer,
        createdAt: new Date().toISOString(),
      });
      return result;
    }
    const raw = await post<AvatarAnswer>(
      `/products/${encodeURIComponent(productId)}/ask`,
      { question, ...(avatarId ? { avatarId } : {}) },
    );
    return {
      ...raw,
      avatar: normalizeAvatarPersona(raw.avatar, avatarId),
    };
  },

  async getSellerAvatar(): Promise<SellerAvatarSetting> {
    if (USE_MOCKS) {
      const avatarId = await loadMockSellerAvatarId();
      return { avatarId, avatar: getAvatar(avatarId) };
    }
    const result = normalizeSellerAvatar(
      await get<unknown>('/seller/avatar'),
    );
    await saveSellerDefaultAvatarId(result.avatarId);
    return result;
  },

  async setSellerAvatar(avatarId: string): Promise<SellerAvatarSetting> {
    const id = getAvatar(avatarId).id;
    if (USE_MOCKS) {
      mockSellerAvatarId = id;
      await saveSellerDefaultAvatarId(id);
      return { avatarId: id, avatar: getAvatar(id) };
    }
    const result = normalizeSellerAvatar(
      await patch<unknown>('/seller/avatar', { avatarId: id }),
      id,
    );
    await saveSellerDefaultAvatarId(result.avatarId);
    return result;
  },

  async getAvatarQuestions(productId: string): Promise<AvatarQuestion[]> {
    if (USE_MOCKS) return mockAvatarQuestions[productId] ?? [];
    return getList<AvatarQuestion>(
      `/products/${encodeURIComponent(productId)}/questions`,
    );
  },

  // --- Buyer <-> seller chat (DMs) ---

  async createChatThread(sellerId: string, productId?: string): Promise<ChatThread> {
    if (USE_MOCKS) {
      const existing = mockChatStore.threads.find(
        (t) => t.otherUser.id === sellerId,
      );
      if (existing) return existing;
      const seller = mockSeller(sellerId);
      const product = productId
        ? products.find((p) => p.id === productId)
        : undefined;
      const thread: ChatThread = {
        id: `thread-${Date.now()}`,
        otherUser: {
          id: sellerId, name: seller.shopName,
          shopName: seller.shopName, accountType: 'SELLER',
        },
        product: product ? mockProduct(product) : null,
        lastMessage: null,
        unread: 0,
        updatedAt: new Date().toISOString(),
      };
      mockChatStore.threads.unshift(thread);
      mockChatStore.messages[thread.id] = [];
      return thread;
    }
    return post<ChatThread>('/chat/threads', { sellerId, productId });
  },

  async getChatThreads(): Promise<ChatThread[]> {
    if (USE_MOCKS) return [...mockChatStore.threads];
    return getList<ChatThread>('/chat/threads');
  },

  async getChatMessages(threadId: string): Promise<ChatMessage[]> {
    if (USE_MOCKS) {
      const thread = mockChatStore.threads.find((t) => t.id === threadId);
      if (thread) thread.unread = 0; // GET marks read, like the API
      return [...(mockChatStore.messages[threadId] ?? [])];
    }
    return getList<ChatMessage>(
      `/chat/threads/${encodeURIComponent(threadId)}/messages`,
    );
  },

  async sendChatMessage(threadId: string, body: string): Promise<ChatMessage> {
    if (USE_MOCKS) {
      const message: ChatMessage = {
        id: `m-${Date.now()}`,
        threadId,
        senderId: 'me',
        body,
        createdAt: new Date().toISOString(),
        readAt: null,
      };
      const list = (mockChatStore.messages[threadId] ??= []);
      list.push(message);
      const thread = mockChatStore.threads.find((t) => t.id === threadId);
      if (thread) {
        thread.lastMessage = { body, createdAt: message.createdAt, senderId: 'me' };
        thread.updatedAt = message.createdAt;
        // Friendly demo auto-reply so the thread feels alive offline.
        setTimeout(() => {
          const reply: ChatMessage = {
            id: `m-${Date.now()}-r`,
            threadId,
            senderId: thread.otherUser.id,
            body: 'Thanks for asking! Yes, it is available and ships within 24 hours. Anything else? 😊',
            createdAt: new Date().toISOString(),
            readAt: null,
          };
          list.push(reply);
          thread.lastMessage = {
            body: reply.body, createdAt: reply.createdAt,
            senderId: reply.senderId,
          };
          thread.updatedAt = reply.createdAt;
        }, 1400);
      }
      return message;
    }
    return post<ChatMessage>(
      `/chat/threads/${encodeURIComponent(threadId)}/messages`,
      { body },
    );
  },

  // --- Admin ---

  async adminOverview(days = 30): Promise<AdminOverview> {
    if (USE_MOCKS) return mockAdminOverview(days);
    return get<AdminOverview>(`/admin/overview${qs({ days })}`);
  },

  async adminUsers(opts: { q?: string; type?: string } = {}): Promise<AdminUser[]> {
    if (USE_MOCKS) {
      return mockAdminUsers.filter(
        (u) =>
          (!opts.type || u.accountType === opts.type) &&
          (!opts.q ||
            matchesQuery(opts.q, u.name ?? undefined, u.email ?? undefined, u.shopName ?? undefined)),
      );
    }
    return getList<AdminUser>(`/admin/users${qs(opts)}`);
  },

  async adminSetUserSuspended(id: string, suspended: boolean): Promise<AdminUser> {
    if (USE_MOCKS) {
      const found = mockAdminUsers.find((u) => u.id === id);
      if (!found) throw new Error('User not found.');
      found.suspended = suspended;
      return found;
    }
    return patch<AdminUser>(`/admin/users/${encodeURIComponent(id)}`, { suspended });
  },

  async adminProducts(): Promise<Product[]> {
    if (USE_MOCKS) return products.map(mockProduct);
    return getList<Product>('/admin/products');
  },

  async adminDeleteProduct(id: string): Promise<void> {
    if (USE_MOCKS) return this.deleteProduct(id);
    await del(`/admin/products/${encodeURIComponent(id)}`);
  },

  async adminEndShow(id: string): Promise<unknown> {
    if (USE_MOCKS) return { id, status: 'ENDED' };
    return post(`/admin/shows/${encodeURIComponent(id)}/end`);
  },

  async adminCancelAuction(id: string): Promise<unknown> {
    if (USE_MOCKS) return { id, status: 'CANCELLED' };
    return post(`/admin/auctions/${encodeURIComponent(id)}/cancel`);
  },

  async adminOrders(): Promise<Order[]> {
    if (USE_MOCKS) return mockOrders;
    return getList<Order>('/admin/orders');
  },

  // --- Pre-recorded avatar video (10-min) + Nuance Labs ---

  async getAvatarProviderStatus(): Promise<AvatarProviderStatus> {
    if (USE_MOCKS) {
      return {
        provider: 'portrait',
        configured: true,
        nuanceConfigured: false,
        fallback: 'portrait',
        personaId: 'mira',
        notes:
          'Demo mode: realistic portrait presenter. Set AVATAR_PROVIDER=nuance + NUANCE_LABS_API_KEY on the API for Nuance Labs.',
      };
    }
    return get<AvatarProviderStatus>('/avatar/provider-status');
  },

  /** Server mints the Nuance session token; key never reaches mobile. */
  async mintNuanceSession(input: {
    productIds?: string[];
    offerCode?: string;
  }): Promise<NuanceSessionResult> {
    if (USE_MOCKS) {
      return {
        configured: false,
        provider: 'portrait',
        fallback: 'portrait',
        message:
          'Demo mode has no Nuance key. The realistic portrait presenter is used.',
      };
    }
    return post<NuanceSessionResult>('/avatar/nuance/session-token', input);
  },

  /**
   * Emma 10-min shows must ALWAYS come (v0.3.10 fix for "not come
   * viddeos"): seller/local shows first, then remote shows, then the
   * built-in Emma demo shows. A missing/unreachable backend, an empty
   * server list, or stale local storage can never empty this list or
   * throw into Home/Explore/swipe feed.
   */
  async listPrerecordedVideos(): Promise<PrerecordedAvatarVideo[]> {
    const local = await loadLocalPrerecordedVideos().catch(() => []);
    let remote: PrerecordedAvatarVideo[] = [];
    if (!USE_MOCKS) {
      try {
        const fetched = await getList<PrerecordedAvatarVideo>('/avatar-videos');
        remote = (Array.isArray(fetched) ? fetched : [])
          .map((v) => sanitizePrerecordedVideo(v))
          .filter((v): v is PrerecordedAvatarVideo => v !== null);
      } catch {
        remote = []; // backend down: demo Emma shows below still play
      }
    }
    const demo = buildDemoPrerecordedVideos(products.map(mockProduct));
    const seen = new Set<string>();
    return [...local, ...remote, ...demo].filter((v) => {
      if (seen.has(v.id)) return false;
      seen.add(v.id);
      return true;
    });
  },

  async getPrerecordedVideo(id: string): Promise<PrerecordedAvatarVideo> {
    const local = await loadLocalPrerecordedVideos();
    const foundLocal = local.find((v) => v.id === id);
    if (foundLocal) return foundLocal;
    if (id.startsWith('demo-emma-')) {
      const product = products.map(mockProduct).find((p) => `demo-emma-${p.id}` === id);
      if (product) return { ...buildEmmaProductVideo(product), id, createdAt: new Date().toISOString() };
    }
    if (id === 'demo-prerecorded-10min' || USE_MOCKS) {
      return buildDemoPrerecordedVideo(products.map(mockProduct));
    }
    try {
      const remote = await get<PrerecordedAvatarVideo>(
        `/avatar-videos/${encodeURIComponent(id)}`,
      );
      return (
        sanitizePrerecordedVideo(remote) ??
        buildDemoPrerecordedVideo(products.map(mockProduct))
      );
    } catch {
      // Backend unreachable / unknown id: Emma demo show still plays
      // instead of a blank player (v0.3.10).
      return buildDemoPrerecordedVideo(products.map(mockProduct));
    }
  },

  async createPrerecordedVideo(
    input: Omit<PrerecordedAvatarVideo, 'id' | 'sellerId' | 'createdAt'>,
  ): Promise<PrerecordedAvatarVideo> {
    if (USE_MOCKS) {
      const video: PrerecordedAvatarVideo = {
        ...input,
        id: `local-${Date.now()}`,
        sellerId: MOCK_SELLER_ID,
        createdAt: new Date().toISOString(),
      };
      return saveLocalPrerecordedVideo(video);
    }
    // Real mode: upload local picker file first so buyers can stream it.
    let videoUrl = input.videoUrl;
    if (videoUrl && /^(file:|content:|blob:|data:)/.test(videoUrl)) {
      videoUrl = (await this.uploadVideo(videoUrl)).url;
    }
    const created = await post<PrerecordedAvatarVideo>('/avatar-videos', {
      title: input.title,
      videoUrl,
      posterUrl: input.posterUrl ?? null,
      durationSeconds: input.durationSeconds,
      avatarId: input.avatarId,
      provider: input.provider,
      chapters: input.chapters,
      productIds: input.productIds,
      status: input.status,
    });
    const merged = {
      ...created,
      productVideoUrl: input.productVideoUrl ?? created.productVideoUrl ?? null,
      productImageUrl: input.productImageUrl ?? created.productImageUrl ?? null,
      script: created.script?.length ? created.script : input.script,
      chapters: created.chapters?.length ? created.chapters : input.chapters,
    };
    await saveLocalPrerecordedVideo(merged).catch(() => undefined);
    return merged;
  },

  /**
   * Auto-create + publish Emma's 10-minute video for a product from its
   * uploaded image/video/description. Demo: Emma-style preview + TTS,
   * saved locally and shown in Home/10-min shows. Real: POST /avatar-videos.
   */
  async createEmmaVideoForProduct(
    product: Product,
  ): Promise<PrerecordedAvatarVideo> {
    return this.createPrerecordedVideo(buildEmmaProductVideo(product));
  },

  async deletePrerecordedVideo(id: string): Promise<void> {
    await deleteLocalPrerecordedVideo(id);
    if (!USE_MOCKS && !id.startsWith('local-')) {
      await del(`/avatar-videos/${encodeURIComponent(id)}`);
    }
  },

  /** 10-minute script template (local generation in mock mode). */
  async get15MinuteScript(productIds: string[], offerCode?: string) {
    if (USE_MOCKS) {
      const picked = products
        .filter((p) => productIds.includes(p.id))
        .map(mockProduct);
      const script = build10MinuteScript(
        picked.length ? picked : products.slice(0, 1).map(mockProduct),
        'aria',
        offerCode,
      );
      return {
        durationSeconds: 600,
        script,
        chapters: chaptersFromScript(script),
        nuanceSystemPrompt: '',
      };
    }
    return post<{
      durationSeconds: number;
      script: PrerecordedAvatarVideo['script'];
      chapters: PrerecordedAvatarVideo['chapters'];
      nuanceSystemPrompt: string;
    }>('/avatar-videos/script-template', { productIds, offerCode });
  },

  /** Multipart video upload (field 'file'). Mock keeps local URI. */
  async uploadVideo(uri: string): Promise<{ url: string }> {
    if (USE_MOCKS) return { url: uri };
    const form = new FormData();
    const name = uri.split('/').pop() || 'avatar-video.mp4';
    const ext = name.split('.').pop()?.toLowerCase() ?? 'mp4';
    const mime =
      ext === 'mov'
        ? 'video/quicktime'
        : ext === 'webm'
          ? 'video/webm'
          : 'video/mp4';
    if (uri.startsWith('blob:') || uri.startsWith('data:')) {
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, name.includes('.') ? name : `avatar-video.${ext}`);
    } else {
      form.append('file', { uri, name, type: mime } as unknown as Blob);
    }
    const token = getAccessToken();
    const res = await fetch(`${getApiUrl()}/uploads/video`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    if (!res.ok) throw new Error(`Video upload failed: ${res.status}`);
    return res.json() as Promise<{ url: string }>;
  },
};
