import type { AdminUser, AvatarQuestion, ChatMessage, ChatThread, FeedItem, HomeCategory, LiveShowCard, Offer, Product, Seller } from '../types';

// Mock data layer so the app runs before the backend is wired.
// Shapes mirror the API responses (see apps/api) to make the swap mechanical.

export const sellers: Seller[] = [
  { id: 's1', shopName: 'kicks.kart', handle: 'kicks.kart', rating: 4.8, followers: 12400 },
  { id: 's2', shopName: 'retro.rack', handle: 'retro.rack', rating: 4.9, followers: 8600 },
  { id: 's3', shopName: 'glow.lab', handle: 'glow.lab', rating: 4.7, followers: 23100 },
  { id: 's4', shopName: 'cardvault_live', handle: 'cardvault_live', rating: 5.0, followers: 5400 },
  { id: 's5', shopName: 'tech.trove', handle: 'tech.trove', rating: 4.6, followers: 9100 },
];

export const products: Product[] = [
  // Screenshot Shop-tab products first (2026-12-23 reference): ₹1 auction starts.
  { id: 'p9', avatarId: 'aria', sellerId: 's5', title: 'Wireless Earbuds', description: 'True-wireless earbuds with ENC calls, 36h case battery and IPX5 splash resistance.', pricePaise: 149900, compareAtPaise: 499900, stock: 58, category: 'Electronics', imageColor: '#f4005f', brand: 'SoundWave', type: 'Earbuds', rating: 4.5, ratingCount: 4820, auctionStartPricePaise: 100, auctionIncrementPaise: 5000, emoji: '🎧', status: 'ACTIVE' },
  { id: 'p8', avatarId: 'kabir', sellerId: 's5', title: 'Headphones', description: 'Wireless noise-cancel headphones, 40h battery, Bluetooth 5.3, deep bass and crystal-clear calls.', pricePaise: 299900, compareAtPaise: 699900, stock: 25, category: 'Electronics', imageColor: '#111827', brand: 'SoundWave', type: 'Headphones', rating: 4.7, ratingCount: 3421, auctionStartPricePaise: 100, auctionIncrementPaise: 10000, emoji: '🎧', status: 'ACTIVE', },
  { id: 'p10', avatarId: 'meera', sellerId: 's5', title: 'Smartwatch', description: 'AMOLED display, SpO2 + heart-rate tracking, Bluetooth calling, 10-day battery.', pricePaise: 399900, compareAtPaise: 999900, stock: 34, category: 'Electronics', imageColor: '#111827', brand: 'SoundWave', type: 'Smartwatch', rating: 4.7, ratingCount: 2654, auctionStartPricePaise: 100, auctionIncrementPaise: 10000, emoji: '⌚', status: 'ACTIVE' },
  { id: 'p11', avatarId: 'sana', sellerId: 's2', title: 'Sunglasses', description: 'Polarised UV400 lenses in a lightweight acetate frame. Includes hard case.', pricePaise: 99900, compareAtPaise: 399900, stock: 76, category: 'Fashion', imageColor: '#f59e0b', brand: 'SoundWave', type: 'Sunglasses', rating: 4.6, ratingCount: 1932, auctionStartPricePaise: 100, auctionIncrementPaise: 5000, emoji: '🕶️', status: 'ACTIVE' },
  { id: 'p1', avatarId: 'kabir', sellerId: 's1', title: 'Retro Runner Sneakers — Size 9', description: 'Deadstock, box included. Ships in 24h.', pricePaise: 499900, compareAtPaise: 799900, stock: 3, category: 'Sneakers', imageColor: '#7c3aed', brand: 'Nike', type: 'Sneakers', rating: 4.8, ratingCount: 2314, auctionStartPricePaise: 100, auctionIncrementPaise: 10000, emoji: '👟', status: 'ACTIVE', },
  { id: 'p2', avatarId: 'aria', sellerId: 's2', title: 'Vintage Denim Jacket (M)', description: '90s wash, one of one.', pricePaise: 189900, stock: 1, category: 'Fashion', imageColor: '#2563eb', brand: 'RetroRack', type: 'Jackets', rating: 4.6, ratingCount: 412, auctionStartPricePaise: 100, auctionIncrementPaise: 5000, emoji: '🧥', status: 'ACTIVE', },
  { id: 'p3', avatarId: 'meera', sellerId: 's3', title: 'Vitamin C Serum 30ml', description: '15% L-ascorbic acid, fragrance free.', pricePaise: 89900, compareAtPaise: 129900, stock: 42, category: 'Beauty', imageColor: '#db2777', brand: 'GlowLab', type: 'Serum', rating: 4.7, ratingCount: 5210, auctionStartPricePaise: 100, auctionIncrementPaise: 5000, emoji: '✨', status: 'ACTIVE', },
  { id: 'p4', avatarId: 'pip', sellerId: 's4', title: 'Holo Trading Card — Graded 9', description: 'Slabbed and authenticated.', pricePaise: 1250000, stock: 1, category: 'Trading Cards', imageColor: '#d97706', brand: 'CardVault', type: 'Trading Cards', rating: 5.0, ratingCount: 98, auctionStartPricePaise: 100, auctionIncrementPaise: 25000, emoji: '🃏', status: 'ACTIVE', },
  { id: 'p5', avatarId: 'kabir', sellerId: 's1', title: 'Court Classic Sneakers — Size 8', description: 'Worn once, like new.', pricePaise: 349900, stock: 2, category: 'Sneakers', imageColor: '#059669', brand: 'Adidas', type: 'Sneakers', rating: 4.5, ratingCount: 1876, auctionStartPricePaise: 100, auctionIncrementPaise: 10000, emoji: '👟', status: 'ACTIVE', },
  { id: 'p6', avatarId: 'meera', sellerId: 's3', title: 'Ceramide Moisturiser 50ml', description: 'For dry, sensitive skin.', pricePaise: 64900, stock: 60, category: 'Beauty', imageColor: '#0891b2', brand: 'GlowLab', type: 'Moisturiser', rating: 4.6, ratingCount: 3102, auctionStartPricePaise: 100, auctionIncrementPaise: 5000, emoji: '🧴', status: 'ACTIVE', },
  { id: 'p7', avatarId: 'pip', sellerId: 's4', title: 'Dragon Holo Card Pack — Sealed', description: 'Sealed pack, live break or ship sealed.', pricePaise: 49900, stock: 120, category: 'Trading Cards', imageColor: '#f59e0b', brand: 'CardVault', type: 'Trading Cards', rating: 4.9, ratingCount: 864, auctionStartPricePaise: 100, auctionIncrementPaise: 5000, emoji: '🎴', status: 'ACTIVE', },
  // Screenshot Shop-tab products (2026-12-23 reference): ₹1 auction starts.
];

const byId = (id: string) => products.find((p) => p.id === id)!;
const sellerById = (id: string) => sellers.find((s) => s.id === id)!;

export const feedItems: FeedItem[] = [
  { id: 'f0', kind: 'live', seller: sellerById('s4'), product: byId('p7'), caption: '$1 start grail breaks — Emma 10-min show!', likes: 5210, viewerCount: 842, showId: 'show-cards' },
  { id: 'f1', kind: 'live', seller: sellerById('s1'), product: byId('p1'), caption: 'Sneaker drop — auctions starting at ₹1!', likes: 3421, viewerCount: 1284, showId: 'show1' },
  { id: 'f2', kind: 'video', seller: sellerById('s3'), product: byId('p3'), caption: 'My 2-week glow-up routine', likes: 18230 },
  { id: 'f3', kind: 'live', seller: sellerById('s4'), product: byId('p4'), caption: 'Graded card breaks — Emma 10-min show', likes: 987, viewerCount: 432, showId: 'show2' },
  { id: 'f4', kind: 'video', seller: sellerById('s2'), product: byId('p2'), caption: 'Thrift haul: this jacket though', likes: 7654 },
];

export const categories = [
  'All',
  'Trading Cards',
  'Sneakers',
  'Electronics',
  'Fashion',
  'Beauty',
];

// Home category tiles (ShopOn reference design).
export const homeCategories: HomeCategory[] = [
  { id: 'for-you', label: 'For You', emoji: '👤', color: '#f4005f' },
  { id: 'trading-cards', label: 'Trading Cards', emoji: '🃏', color: '#fef3c7' },
  { id: 'sneakers', label: 'Sneakers', emoji: '👟', color: '#ffe4e6' },
  { id: 'electronics', label: 'Electronics', emoji: '🎧', color: '#fef9c3' },
  { id: 'fashion', label: 'Fashion', emoji: '👗', color: '#e0e7ff' },
  { id: 'beauty', label: 'Beauty', emoji: '💄', color: '#fce7f3' },
];

// Live shows for the ShopOn Home list (demo mode).
export const liveShows: LiveShowCard[] = [
  {
    id: 'show-cards',
    sellerHandle: 'cardvault_live',
    category: 'Trading Cards',
    title: '$1 START! GRAIL BREAKS',
    subtitle: 'Live pack breaks · graded hits',
    viewerCount: 0,
    thumbColors: ['#f59e0b', '#dc2626'],
    thumbEmoji: '🃏',
    startingBidPaise: 100,
  },
  {
    id: 'show1',
    sellerHandle: 'kicks.kart',
    category: 'Sneakers',
    title: 'SNEAKER DROP — ₹1 STARTS',
    subtitle: 'Deadstock runners, sizes 8–11',
    viewerCount: 1284,
    thumbColors: ['#7c3aed', '#db2777'],
    thumbEmoji: '👟',
    startingBidPaise: 100,
  },
  {
    id: 'show-tech',
    sellerHandle: 'tech.trove',
    category: 'Electronics',
    title: 'HEADPHONE AUCTIONS LIVE',
    subtitle: 'ANC headphones from ₹499',
    viewerCount: 356,
    thumbColors: ['#111827', '#f4005f'],
    thumbEmoji: '🎧',
    startingBidPaise: 49900,
  },
];

export const mockChat = [
  { id: 'c1', user: 'arjun_22', text: 'lets gooo' },
  { id: 'c2', user: 'priya.shops', text: 'size 9 available?' },
  { id: 'c3', user: 'rohan.k', text: 'bid incoming' },
];

// Rich mock seller dashboard (Expo Go demo). Shape = GET /seller/dashboard.
// Series are generated relative to today so labels always look current.
import type { RevenuePoint, SellerDashboard } from '../types';

const mockSeries = (amounts: number[]): RevenuePoint[] =>
  amounts.map((totalPaise, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (amounts.length - 1 - i));
    return {
      date: day.toISOString().slice(0, 10),
      label: amounts.length <= 7 ? day.toLocaleDateString('en-IN', { weekday: 'short' }) : String(day.getDate()),
      totalPaise,
      orders: Math.max(1, Math.round(totalPaise / 250000)),
    };
  });

export const mockSellerDashboard: SellerDashboard = {
  shop: { shopName: 'kicks.kart', rating: 4.8, followers: 12400, accountType: 'SELLER' },
  revenue: {
    todayPaise: 1849900,
    last7dPaise: 9324500,
    last30dPaise: 28412900,
    ordersToday: 7,
    orders7d: 41,
    orders30d: 128,
    delta7dPct: 38,
    delta30dPct: 24,
    series7d: mockSeries([845000, 1123000, 964000, 1418500, 1289000, 1836000, 1849900]),
    series30d: mockSeries([
      612000, 540000, 731000, 689000, 802000, 910000, 845000, 1123000,
      964000, 705000, 658000, 774000, 831000, 902000, 866000, 1012000,
      948000, 1105000, 997000, 1231000, 1084000, 845000, 1123000, 964000,
      1418500, 1289000, 1836000, 1849900, 1562000, 1698000,
    ]),
  },
  orders: {
    total: 128,
    recent: [
      { id: 'o1', status: 'PAID', totalPaise: 299800, createdAt: new Date().toISOString(), buyer: { name: 'Priya', email: 'buyer1@example.com' }, items: [{ title: 'Grail Breaks Trading Card Pack', quantity: 2, pricePaise: 149900, source: 'AUCTION' }] },
      { id: 'o2', status: 'SHIPPED', totalPaise: 499900, createdAt: new Date().toISOString(), buyer: { name: 'Arjun', email: 'buyer2@example.com' }, items: [{ title: 'Retro Runner Sneakers — Size 9', quantity: 1, pricePaise: 499900, source: 'SHOP' }] },
      { id: 'o3', status: 'DELIVERED', totalPaise: 299900, createdAt: new Date().toISOString(), buyer: { name: 'Priya', email: 'buyer1@example.com' }, items: [{ title: 'Headphones', quantity: 1, pricePaise: 299900, source: 'VIDEO' }] },
      { id: 'o4', status: 'PENDING_PAYMENT', totalPaise: 149900, createdAt: new Date().toISOString(), buyer: { name: 'Arjun', email: 'buyer2@example.com' }, items: [{ title: 'Grail Breaks Trading Card Pack', quantity: 1, pricePaise: 149900, source: 'SHOP' }] },
    ],
  },
  products: {
    active: 24,
    top: [
      { productId: 'p1', title: 'Retro Runner Sneakers — Size 9', category: 'Sneakers', units: 18, revenuePaise: 8998200 },
      { productId: 'p7', title: 'Dragon Holo Card Pack — Sealed', category: 'Trading Cards', units: 96, revenuePaise: 4790400 },
      { productId: 'p8', title: 'Headphones', category: 'Electronics', units: 14, revenuePaise: 4198600 },
      { productId: 'p4', title: 'Holo Trading Card — Graded 9', category: 'Trading Cards', units: 3, revenuePaise: 3750000 },
    ],
  },
  shows: {
    total: 37,
    live: 1,
    latest: { id: 'show1', title: 'Sneaker drop — auctions starting at ₹1!', status: 'LIVE', scheduledAt: null, startedAt: new Date().toISOString(), createdAt: new Date().toISOString() },
    next: { id: 'show-next', title: 'Friday Grail Breaks — $1 starts', scheduledAt: new Date(Date.now() + 2 * 86400000).toISOString() },
  },
  auctions: { total: 142, totalBids: 1893, avgWinningPricePaise: 215000, endedWithWinner: 118, itemsSoldViaAuction: 96 },
  generatedAt: new Date().toISOString(),
};

// Mock orders/notifications (demo mode mirrors GET /orders shapes,
// including an auction win awaiting payment).
import type { AppNotification, Order } from '../types';

export const mockOrders: Order[] = [
  {
    id: 'mock-order-win',
    buyerId: 'demo-buyer',
    sellerId: 's4',
    auctionId: 'mock-auction-win',
    status: 'PENDING_PAYMENT',
    subtotalPaise: 215000,
    shippingPaise: 4900,
    totalPaise: 219900,
    createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
    items: [
      {
        productId: 'p7',
        pricePaise: 215000,
        quantity: 1,
        source: 'AUCTION',
        product: byId('p7'),
      },
    ],
    seller: { id: 's4', name: 'Card Vault', email: null, sellerProfile: { shopName: 'cardvault_live' } },
  },
  {
    id: 'mock-order-2',
    buyerId: 'demo-buyer',
    sellerId: 's3',
    auctionId: null,
    status: 'SHIPPED',
    subtotalPaise: 89900,
    shippingPaise: 4900,
    totalPaise: 94800,
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    items: [
      {
        productId: 'p3',
        pricePaise: 89900,
        quantity: 1,
        source: 'SHOP',
        product: byId('p3'),
      },
    ],
    seller: { id: 's3', name: 'Glow Lab', email: null, sellerProfile: { shopName: 'glow.lab' } },
  },
];

export const mockNotifications: AppNotification[] = [
  {
    id: 'mock-notif-win',
    type: 'auction_won',
    title: 'You won! 🎉',
    body: 'You won "Dragon Holo Card Pack — Sealed" for ₹2,150 (+ ₹49 shipping). Complete payment from your orders to get it shipped.',
    readAt: null,
    createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
  },
  {
    id: 'mock-notif-offer',
    type: 'offer',
    title: 'Live offer: LIVE10 🎁',
    body: '10% off is live now — apply code LIVE10 in your cart before it ends.',
    readAt: null,
    createdAt: new Date(Date.now() - 30 * 60000).toISOString(),
  },
  {
    id: 'mock-notif-message',
    type: 'message',
    title: 'New message from tech.trove',
    body: 'Yes, the earbuds ship today itself!',
    readAt: null,
    createdAt: new Date(Date.now() - 45 * 60000).toISOString(),
  },
  {
    id: 'mock-notif-shipped',
    type: 'order_update',
    title: 'Order shipped 📦',
    body: 'Your Vitamin C Serum 30ml from glow.lab is on its way.',
    readAt: new Date(Date.now() - 3600000).toISOString(),
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
];

// --- Feature expansion mock stores (mutated in-memory by api.ts) ---

/** Demo seller (kicks.kart) owns these in mock seller CRUD. */
export const MOCK_SELLER_ID = 's1';

export const mockOffers: Offer[] = [
  {
    id: 'offer-live10', code: 'LIVE10', title: '10% off live-show picks',
    kind: 'PERCENT', value: 10, minOrderPaise: 49900,
    maxDiscountPaise: 50000,
    endsAt: new Date(Date.now() + 2 * 3600000).toISOString(),
    sellerId: null, productId: null, showId: null, usageLimit: 500, usedCount: 132, active: true,
  },
  {
    id: 'offer-flat200', code: 'FLAT200', title: 'Flat ₹200 off above ₹1,999',
    kind: 'FLAT', value: 20000, minOrderPaise: 199900,
    maxDiscountPaise: null,
    endsAt: new Date(Date.now() + 26 * 3600000).toISOString(),
    sellerId: null, productId: null, showId: null, usageLimit: 200, usedCount: 41, active: true,
  },
  {
    id: 'offer-kicks15', code: 'KICKS15', title: '15% off at kicks.kart',
    kind: 'PERCENT', value: 15, minOrderPaise: 99900,
    maxDiscountPaise: 75000,
    endsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
    sellerId: 's1', productId: null, showId: null, usageLimit: 100, usedCount: 12, active: true,
  },
];

export interface MockChatStore {
  threads: ChatThread[];
  messages: Record<string, ChatMessage[]>;
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString();

export const mockChatStore: MockChatStore = {
  threads: [
    {
      id: 'thread-tech', unread: 1, updatedAt: hoursAgo(0.75),
      otherUser: { id: 's5', name: 'Tech Trove', shopName: 'tech.trove', accountType: 'SELLER' },
      product: byId('p9'),
      lastMessage: { body: 'Yes, the earbuds ship today itself!', createdAt: hoursAgo(0.75), senderId: 's5' },
    },
    {
      id: 'thread-glow', unread: 0, updatedAt: hoursAgo(5),
      otherUser: { id: 's3', name: 'Glow Lab', shopName: 'glow.lab', accountType: 'SELLER' },
      product: byId('p3'),
      lastMessage: { body: 'Thanks! Ordered the serum just now.', createdAt: hoursAgo(5), senderId: 'me' },
    },
  ],
  messages: {
    'thread-tech': [
      { id: 'm1', threadId: 'thread-tech', senderId: 'me', body: 'Hi! Are the Wireless Earbuds in stock?', createdAt: hoursAgo(1), readAt: hoursAgo(0.9) },
      { id: 'm2', threadId: 'thread-tech', senderId: 's5', body: 'Yes, the earbuds ship today itself!', createdAt: hoursAgo(0.75), readAt: null },
    ],
    'thread-glow': [
      { id: 'm3', threadId: 'thread-glow', senderId: 's3', body: 'The Vitamin C serum is back in stock ✨', createdAt: hoursAgo(6), readAt: hoursAgo(5.5) },
      { id: 'm4', threadId: 'thread-glow', senderId: 'me', body: 'Thanks! Ordered the serum just now.', createdAt: hoursAgo(5), readAt: hoursAgo(4.9) },
    ],
  },
};

export const mockAvatarQuestions: Record<string, AvatarQuestion[]> = {};

export const mockAdminUsers: AdminUser[] = [
  { id: 'demo-admin', name: 'ShopOn Admin', email: 'admin@example.com', accountType: 'ADMIN', suspended: false, createdAt: hoursAgo(24 * 90) },
  { id: 'demo-seller', name: 'Demo Seller', email: 'seller@example.com', accountType: 'SELLER', shopName: 'kicks.kart', suspended: false, createdAt: hoursAgo(24 * 60) },
  { id: 'demo-buyer-1', name: 'Priya', email: 'buyer1@example.com', accountType: 'BUYER', suspended: false, createdAt: hoursAgo(24 * 45) },
  { id: 'demo-buyer-2', name: 'Arjun', email: 'buyer2@example.com', accountType: 'BUYER', suspended: false, createdAt: hoursAgo(24 * 30) },
  { id: 's3', name: 'Glow Lab', email: 'glow@example.com', accountType: 'SELLER', shopName: 'glow.lab', suspended: false, createdAt: hoursAgo(24 * 20) },
  { id: 's5', name: 'Tech Trove', email: 'tech@example.com', accountType: 'SELLER', shopName: 'tech.trove', suspended: false, createdAt: hoursAgo(24 * 12) },
  { id: 'u-spam', name: 'Spammy Sam', email: 'sam@example.com', accountType: 'BUYER', suspended: true, createdAt: hoursAgo(24 * 2) },
];
