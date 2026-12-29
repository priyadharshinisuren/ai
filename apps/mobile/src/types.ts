export interface Seller {
  id: string;
  shopName: string;
  rating: number;
  followers: number;
  // Discovery DTO extras (GET /search, show/product cards).
  name?: string | null;
  handle?: string;
  avatarUrl?: string | null;
  avatarInitials?: string;
}

export interface Product {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  /** Price in paise (minor units). Never use floats for money. */
  pricePaise: number;
  compareAtPaise?: number | null;
  stock: number;
  category: string;
  imageColor: string; // placeholder until real image upload exists
  imageUrls?: string[];
  imageUrl?: string | null;
  /** Seller-uploaded product demo video (used in Emma 10-min chapters). */
  videoUrl?: string | null;
  emoji?: string;
  brand?: string | null;
  type?: string | null;
  rating?: number;
  ratingCount?: number;
  auctionStartPricePaise?: number | null;
  auctionIncrementPaise?: number | null;
  status?: string;
  /** AI avatar presenter chosen for this product (see src/lib/avatars.ts). */
  avatarId?: string | null;
  createdAt?: string;
  seller?: Seller;
}

export type FeedItemType = 'live' | 'video' | 'product';

export interface FeedItem {
  id: string;
  kind: FeedItemType;
  /** Mirrors `kind`; the API sends both (type is the canonical name). */
  type?: FeedItemType;
  seller: Seller;
  product: Product;
  caption: string;
  likes: number;
  viewCount?: number;
  viewerCount?: number; // live only
  showId?: string; // live only
  videoId?: string | null;
  show?: LiveShowSummary | null;
  createdAt?: string;
}

export interface FeedPage {
  items: FeedItem[];
  nextCursor: string | null;
}

export interface ProductPage {
  items: Product[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export type ProductSort = 'newest' | 'price_low' | 'price_high' | 'popular';

export interface SearchResults {
  query: string;
  products: Product[];
  shows: LiveShowSummary[];
  sellers: (Seller & { productCount?: number; showCount?: number })[];
}

export interface CartLine {
  product: Product;
  quantity: number;
}

export const formatINR = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export interface HomeCategory {
  id: string;
  label: string;
  emoji: string;
  /** Tile background (placeholder until category artwork exists). */
  color: string;
  productCount?: number;
  showCount?: number;
  count?: number;
}

/** Discovery card for a live/scheduled show (GET /shows/live, /feed, /search). */
export interface LiveShowSummary {
  id: string;
  sellerId: string;
  title: string;
  status: string; // LIVE | SCHEDULED | ENDED
  category: string;
  scheduledAt: string | null;
  startedAt: string | null;
  createdAt: string;
  viewerCount: number;
  thumbnail: {
    imageUrl: string | null;
    emoji: string;
    colors: [string, string];
    gradientSeed: string;
  };
  seller: Seller;
  pinnedProduct: Product | null;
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
}

export interface LiveShowCard {
  id: string;
  sellerHandle: string;
  category: string;
  title: string;
  subtitle: string;
  viewerCount: number;
  /** Thumbnail placeholder colors [from, to] — original gradient artwork,
   *  not copied screenshot art. */
  thumbColors: [string, string];
  thumbEmoji: string;
  startingBidPaise: number;
}

// --- Seller dashboard (GET /seller/dashboard; mock mirrors this shape) ---

export interface RevenuePoint {
  date: string; // yyyy-mm-dd
  label: string; // e.g. "Sat"
  totalPaise: number;
  orders: number;
}

export interface SellerDashboard {
  shop: {
    shopName: string;
    rating: number;
    followers: number;
    accountType: 'BUYER' | 'SELLER' | 'ADMIN';
  };
  revenue: {
    todayPaise: number;
    last7dPaise: number;
    last30dPaise: number;
    ordersToday: number;
    orders7d: number;
    orders30d: number;
    delta7dPct: number | null;
    delta30dPct: number | null;
    series7d: RevenuePoint[];
    series30d: RevenuePoint[];
  };
  orders: {
    total: number;
    recent: {
      id: string;
      status: string;
      totalPaise: number;
      createdAt: string;
      buyer: { name: string | null; email: string | null };
      items: {
        title: string;
        quantity: number;
        pricePaise: number;
        source: string;
      }[];
    }[];
  };
  products: {
    active: number;
    top: {
      productId: string;
      title: string;
      category: string;
      units: number;
      revenuePaise: number;
    }[];
  };
  shows: {
    total: number;
    live: number;
    latest: {
      id: string;
      title: string;
      status: string;
      scheduledAt: string | null;
      startedAt: string | null;
      createdAt: string;
    } | null;
    next: { id: string; title: string; scheduledAt: string | null } | null;
  };
  auctions: {
    total: number;
    totalBids: number;
    avgWinningPricePaise: number;
    endedWithWinner: number;
    itemsSoldViaAuction: number;
  };
  generatedAt: string;
}

// --- Orders & notifications (GET /orders, GET /notifications) ---

export interface OrderItem {
  id?: string;
  productId: string;
  pricePaise: number;
  quantity: number;
  source: string; // AUCTION | BUY_NOW | VIDEO | SHOP
  product?: Product;
}

export interface Order {
  id: string;
  buyerId: string;
  sellerId: string;
  /** Set for auction-win orders. */
  auctionId?: string | null;
  status: string; // PENDING_PAYMENT | PAID | SHIPPED | DELIVERED | …
  subtotalPaise: number;
  discountPaise?: number;
  shippingPaise: number;
  totalPaise: number;
  createdAt: string;
  items: OrderItem[];
  payments?: { id: string; status: string; amountPaise?: number; provider?: string }[];
  offerCode?: string | null;
  buyer?: { id: string; name: string | null; email: string | null };
  seller?: {
    id: string;
    name: string | null;
    email: string | null;
    sellerProfile?: { shopName: string } | null;
  };
}

export interface AppNotification {
  id: string;
  type: string; // auction_won | item_sold | …
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsPage {
  items: AppNotification[];
  unreadCount: number;
}

// --- Offers / avatar / chat / admin / payments (feature expansion) ---

export interface Offer {
  id: string;
  code: string;
  title: string;
  kind: 'PERCENT' | 'FLAT';
  /** PERCENT: whole percent (10 = 10%). FLAT: paise. */
  value: number;
  minOrderPaise: number;
  maxDiscountPaise?: number | null;
  endsAt: string;
  sellerId?: string | null;
  productId?: string | null;
  showId?: string | null;
  usageLimit?: number | null;
  usedCount?: number;
  active?: boolean;
}

export interface OfferValidation {
  valid: boolean;
  discountPaise: number;
  offer: Offer | null;
  message?: string;
}

export interface ProductFilters {
  types: string[];
  brands: string[];
  categories: string[];
}

export interface ProductInput {
  title: string;
  description: string;
  brand?: string;
  type?: string;
  category: string;
  pricePaise: number;
  compareAtPaise?: number | null;
  stock: number;
  imageUrls?: string[];
  videoUrl?: string | null;
  auctionStartPricePaise?: number | null;
  auctionIncrementPaise?: number | null;
  status?: string;
  /** AI presenter for this product; omitted on create = seller default. */
  avatarId?: string;
}

/** Local drawing hints for AnimatedAvatar; not part of the API contract
 *  (the API persona omits this — the client merges it from the catalog). */
export interface AvatarLook {
  hairStyle: 'long' | 'short' | 'bun' | 'none';
  hairColor: string;
  skinTone: string;
  mascot?: boolean;
  glasses?: boolean;
}

/** AI avatar presenter persona (GET /avatars item; mirrors the API). */
export interface AvatarPersona {
  id: string;
  name: string;
  label: string;
  personality: string;
  specialty?: string;
  description: string;
  greeting: string;
  voice: { pitch: number; rate: number };
  colors: { primary: string; secondary: string };
  accessory: string;
  look?: AvatarLook;
}

export interface AvatarsResponse {
  items: AvatarPersona[];
  defaultId: string;
}

/** GET/PATCH /seller/avatar, normalized by api.ts. */
export interface SellerAvatarSetting {
  avatarId: string;
  avatar: AvatarPersona;
}

export interface AvatarInfo {
  productId: string;
  avatar: AvatarPersona;
  availableAvatars: AvatarPersona[];
  script: string;
  highlights: string[];
  product: Product;
  offers: Offer[];
}

export interface AvatarAnswer {
  answer: string;
  source: string;
  grounded: boolean;
  avatar: AvatarPersona;
}

export interface AvatarQuestion {
  id: string;
  question: string;
  answer: string;
  createdAt: string;
}

export interface ChatThread {
  id: string;
  otherUser: {
    id: string;
    name: string | null;
    shopName?: string | null;
    accountType?: string;
  };
  product?: Product | null;
  lastMessage?: { body: string; createdAt: string; senderId?: string } | null;
  unread: number;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  body: string;
  createdAt: string;
  readAt?: string | null;
}

export type RazorpayOrderResponse =
  | {
      mode: 'demo';
      configured: false;
      orderId: string;
      amountPaise: number;
      message: string;
    }
  | {
      mode: 'razorpay-test';
      configured: true;
      keyId: string;
      razorpayOrderId: string;
      amountPaise: number;
      currency: 'INR';
      orderId: string;
      prefill?: { name?: string; email?: string; contact?: string };
    };

export interface AdminOverview {
  kpis: {
    users: number; sellers: number; buyers: number; products: number;
    activeProducts: number; liveShows: number; orders: number;
    revenuePaise: number; auctions: number; bids: number;
    pendingPayments: number;
  };
  series: { date: string; orders: number; revenuePaise: number }[];
  recentOrders: Order[];
  recentUsers: AdminUser[];
  recentProducts: Product[];
  topSellers: { id: string; shopName: string; orders?: number; revenuePaise: number }[];
}

export interface AdminUser {
  id: string;
  name: string | null;
  email: string | null;
  accountType: string;
  suspended?: boolean;
  shopName?: string | null;
  createdAt?: string;
}

// --- Pre-recorded avatar video (10-minute explaining video) ---

export type AvatarVideoProvider =
  | 'nuance'
  | 'heygen'
  | 'did'
  | 'tavus'
  | 'portrait'
  | 'upload';

export interface AvatarVideoChapter {
  /** Seconds from video start. */
  startSeconds: number;
  title: string;
  /** Product shown in the overlay card during this chapter. */
  productId?: string | null;
  /** What the avatar explains in this chapter (caption/script line). */
  script?: string;
}

export interface AvatarScriptSegment {
  startSeconds: number;
  endSeconds: number;
  title: string;
  script: string;
  productId?: string | null;
}

export interface PrerecordedAvatarVideo {
  id: string;
  sellerId: string;
  title: string;
  /** MP4/HLS URL or local picker URI. Null/empty = demo poster timeline. */
  videoUrl: string | null;
  posterUrl?: string | null;
  /** Uploaded product media shown in demo/explanation chapters. */
  productVideoUrl?: string | null;
  productImageUrl?: string | null;
  durationSeconds: number; // designed for 600 (10 minutes)
  avatarId: string;
  provider: AvatarVideoProvider;
  chapters: AvatarVideoChapter[];
  script: AvatarScriptSegment[];
  productIds: string[];
  status: 'DRAFT' | 'PUBLISHED';
  isDemo?: boolean;
  createdAt?: string;
}

export interface AvatarProviderStatus {
  provider: string;
  configured: boolean;
  nuanceConfigured: boolean;
  fallback: 'portrait';
  personaId: string;
  notes: string;
}

export type NuanceSessionResult =
  | {
      configured: true;
      provider: 'nuance';
      sessionToken: string;
      expiresAt: string | null;
      warnings: string[];
      apiBaseUrl: string;
      personaId: string;
      nextStep: string;
    }
  | {
      configured: false;
      provider: string;
      fallback: 'portrait';
      message: string;
    };
