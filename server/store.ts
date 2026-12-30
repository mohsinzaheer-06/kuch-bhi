import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import type {
  AdminActivityLog,
  AdminRole,
  CartItem,
  Category,
  ContactInquiry,
  DiscountCode,
  Order,
  OrderActivityEntry,
  Product,
  ReturnRequest,
  SampleReview,
  SavedAddress,
  SavedPaymentMethod,
  StockMovement,
  StockMovementType,
  StoreContent,
  StoreSettings,
  UserAccount,
  WhatsAppLog,
} from '../src/types.ts';
import {
  INITIAL_DISCOUNT_CODES,
  INITIAL_PRODUCTS,
  INITIAL_SAMPLE_REVIEWS,
  INITIAL_SEED_ORDERS,
  INITIAL_SETTINGS,
} from '../src/data/catalog.ts';
import { DEFAULT_CATEGORIES, DEFAULT_STORE_CONTENT } from './defaults.ts';

export interface NewsletterSubscriber {
  id: string;
  email: string;
  subscribedAt: string;
}

export interface StoredUser {
  id: string;
  clerkUserId?: string;
  authProvider?: 'clerk' | 'local';
  imageUrl?: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  consentAccepted?: boolean;
  consentTimestamp?: string;
  marketingOptIn?: boolean;
  marketingOptInAt?: string;
  savedAddresses: SavedAddress[];
  savedPaymentMethods: SavedPaymentMethod[];
  savedCart: CartItem[];
  savedWishlist: string[];
  createdAt: string;
}

export interface StoredAdminAccount {
  email: string;
  passwordHash: string;
  claimedAt: string;
  updatedAt: string;
}

export interface StoredAdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAdminSession {
  id: string;
  tokenHash: string;
  email: string;
  role?: AdminRole;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  userAgentSummary: string;
}

const BCRYPT_SALT_ROUNDS = 12;
const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$.{53}$/;
const SCRYPT_HASH_RE = /^(?:scrypt:)?[0-9a-f]{32,}:[0-9a-f]{128}$/i;

export function isValidPasswordHash(storedHash: string | undefined | null): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const trimmed = storedHash.trim();
  return BCRYPT_HASH_RE.test(trimmed) || SCRYPT_HASH_RE.test(trimmed);
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_SALT_ROUNDS);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;
  const trimmed = storedHash.trim();

  // Preferred: bcrypt ($2a$, $2b$, $2y$)
  if (BCRYPT_HASH_RE.test(trimmed)) {
    try {
      return bcrypt.compareSync(password, trimmed);
    } catch {
      return false;
    }
  }

  // Backwards-compatible: legacy Node scrypt ("<salt>:<hex>" or "scrypt:<salt>:<hex>")
  if (SCRYPT_HASH_RE.test(trimmed)) {
    const parts = trimmed.split(':');
    const salt = parts.length === 3 && parts[0] === 'scrypt' ? parts[1] : parts[0];
    const key = parts.length === 3 && parts[0] === 'scrypt' ? parts[2] : parts[1];
    if (!salt || !key || parts.length < 2 || parts.length > 3) return false;
    try {
      const derived = crypto.scryptSync(password, salt, 64);
      const keyBuf = Buffer.from(key, 'hex');
      if (derived.length !== keyBuf.length) return false;
      return crypto.timingSafeEqual(derived, keyBuf);
    } catch {
      return false;
    }
  }

  return false;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toPublicUser(user: StoredUser): UserAccount {
  return {
    id: user.id,
    clerkUserId: user.clerkUserId,
    authProvider: user.authProvider,
    imageUrl: user.imageUrl,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    consentAccepted: user.consentAccepted,
    consentTimestamp: user.consentTimestamp,
    marketingOptIn: user.marketingOptIn,
    marketingOptInAt: user.marketingOptInAt,
    savedAddresses: user.savedAddresses,
    savedPaymentMethods: user.savedPaymentMethods,
    savedCart: user.savedCart,
    savedWishlist: user.savedWishlist,
    createdAt: user.createdAt,
  };
}

export interface StoreDatabase {
  nextOrderSeq: number;
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  stockMovements: StockMovement[];
  storeContent: StoreContent;
  discountCodes: DiscountCode[];
  orders: Order[];
  users: StoredUser[];
  whatsappLogs: WhatsAppLog[];
  returnRequests: ReturnRequest[];
  contactInquiries: ContactInquiry[];
  newsletterSubscribers: NewsletterSubscriber[];
  sampleReviews: SampleReview[];
  adminAccount?: StoredAdminAccount | null;
  adminUsers: StoredAdminUser[];
  revokedSessionIds: string[];
  adminSessions: StoredAdminSession[];
  activityLogs: AdminActivityLog[];
}

const BUNDLED_DATA_DIR = path.resolve(process.cwd(), 'data');
const BUNDLED_DB_PATH = path.join(BUNDLED_DATA_DIR, 'store.json');
const IS_SERVERLESS_VERCEL = Boolean(process.env.VERCEL);
const DB_DIR = IS_SERVERLESS_VERCEL ? '/tmp' : BUNDLED_DATA_DIR;
const DB_PATH = IS_SERVERLESS_VERCEL
  ? path.join('/tmp', 'ash-treasures-store.json')
  : BUNDLED_DB_PATH;

export function isEphemeralStorage(): boolean {
  return IS_SERVERLESS_VERCEL;
}

const MAX_ACTIVITY_LOGS = 500;
const MAX_STOCK_MOVEMENTS = 1000;

function generateSku(product: { id: string; category?: string; gemstone?: string }): string {
  const catCode = (product.category || 'GEN')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'X');
  const gemCode = (product.gemstone || 'STN')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'X');
  const tail = product.id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  return `AT-${catCode}-${gemCode}-${tail}`;
}

export function isProductPublic(product: Product): boolean {
  const status = product.availabilityStatus || 'active';
  return status === 'active';
}

export function recordActivityLog(
  db: StoreDatabase,
  entry: Omit<AdminActivityLog, 'id' | 'timestamp'>
): AdminActivityLog {
  if (!Array.isArray(db.activityLogs)) db.activityLogs = [];
  const log: AdminActivityLog = {
    id: `act-${crypto.randomUUID().slice(0, 10)}`,
    timestamp: new Date().toISOString(),
    action: entry.action,
    category: entry.category,
    targetType: entry.targetType,
    targetId: entry.targetId,
    summary: entry.summary,
    actor: entry.actor || 'system',
  };
  db.activityLogs.unshift(log);
  if (db.activityLogs.length > MAX_ACTIVITY_LOGS) {
    db.activityLogs = db.activityLogs.slice(0, MAX_ACTIVITY_LOGS);
  }
  return log;
}

export function recordStockMovement(
  db: StoreDatabase,
  params: {
    productId: string;
    productName: string;
    sku: string;
    type: StockMovementType;
    previousStock: number;
    newStock: number;
    reason: string;
    referenceId?: string;
    actor: string;
  }
): StockMovement {
  if (!Array.isArray(db.stockMovements)) db.stockMovements = [];
  const movement: StockMovement = {
    id: `stk-${crypto.randomUUID().slice(0, 10)}`,
    productId: params.productId,
    productName: params.productName,
    sku: params.sku,
    type: params.type,
    delta: params.newStock - params.previousStock,
    previousStock: params.previousStock,
    newStock: params.newStock,
    reason: params.reason,
    referenceId: params.referenceId,
    actor: params.actor,
    createdAt: new Date().toISOString(),
  };
  db.stockMovements.unshift(movement);
  if (db.stockMovements.length > MAX_STOCK_MOVEMENTS) {
    db.stockMovements = db.stockMovements.slice(0, MAX_STOCK_MOVEMENTS);
  }
  return movement;
}

export function appendOrderActivity(
  order: Order,
  actor: string,
  action: string,
  note?: string
): void {
  if (!Array.isArray(order.activityHistory)) order.activityHistory = [];
  const entry: OrderActivityEntry = {
    id: `oa-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    actor,
    action,
    note,
  };
  order.activityHistory.unshift(entry);
}

function createInitialDatabase(): StoreDatabase {
  const onlineGatewayConfigured = Boolean(
    process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET && process.env.PAYMENT_GATEWAY_PROVIDER
  );

  const products = structuredClone(INITIAL_PRODUCTS).map((p) => ({
    ...p,
    sku: p.sku || generateSku(p),
    lowStockThreshold: p.lowStockThreshold ?? 5,
    availabilityStatus: p.availabilityStatus || 'active',
    featured: p.featured ?? p.isBestseller,
    variants: Array.isArray(p.variants) ? p.variants : [],
    updatedAt: p.updatedAt || p.createdAt,
  }));

  const orders = structuredClone(INITIAL_SEED_ORDERS).map((o) => ({
    ...o,
    activityHistory: [
      {
        id: `oa-init-${o.id}`,
        timestamp: o.createdAt,
        actor: 'storefront',
        action: `Order ${o.orderNumber} placed (${o.paymentMethod.replace(/_/g, ' ')})`,
      },
    ],
  }));

  return {
    nextOrderSeq: 1004,
    settings: {
      ...INITIAL_SETTINGS,
      whatsappBusinessNumber:
        process.env.WHATSAPP_BUSINESS_NUMBER || INITIAL_SETTINGS.whatsappBusinessNumber,
      onlineGatewayConfigured,
      onlineGatewayProvider: process.env.PAYMENT_GATEWAY_PROVIDER || '',
    },
    products,
    categories: structuredClone(DEFAULT_CATEGORIES),
    stockMovements: [],
    storeContent: structuredClone(DEFAULT_STORE_CONTENT),
    discountCodes: structuredClone(INITIAL_DISCOUNT_CODES),
    orders,
    users: [
      {
        id: 'user-demo-ayesha',
        fullName: 'Ayesha Siddiqui',
        email: 'ayesha@example.pk',
        phone: '03004412890',
        passwordHash: hashPassword('Treasure2026!'),
        savedAddresses: [
          {
            id: 'addr-demo-1',
            label: 'Home — DHA Phase 5',
            fullName: 'Ayesha Siddiqui',
            phone: '03004412890',
            whatsapp: '03004412890',
            address: 'House 14-B, Street 6, DHA Phase 5',
            city: 'Lahore',
            province: 'Punjab',
            postalCode: '54792',
            isDefault: true,
          },
        ],
        savedPaymentMethods: [
          {
            id: 'pm-demo-1',
            method: 'jazzcash',
            label: 'Personal JazzCash',
            accountName: 'Ayesha Siddiqui',
            accountIdentifier: '0300-4412890',
            isDefault: true,
          },
          {
            id: 'pm-demo-2',
            method: 'cod',
            label: 'Cash on Delivery',
            isDefault: false,
          },
        ],
        savedCart: [],
        savedWishlist: ['prod-lapis-bracelet'],
        createdAt: '2026-10-01T10:00:00Z',
      },
    ],
    whatsappLogs: [],
    returnRequests: [],
    contactInquiries: [],
    newsletterSubscribers: [],
    sampleReviews: structuredClone(INITIAL_SAMPLE_REVIEWS),
    adminAccount: null,
    adminUsers: [],
    revokedSessionIds: [],
    adminSessions: [],
    activityLogs: [],
  };
}

let cachedDb: StoreDatabase | null = null;

export function getDb(): StoreDatabase {
  if (cachedDb) return cachedDb;
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
  } catch {
    // Ignore mkdir error on read-only FS; fall back to bundled/in-memory DB
  }

  // On Vercel serverless, seed writable /tmp DB from bundled data/store.json on cold start
  if (IS_SERVERLESS_VERCEL && !fs.existsSync(DB_PATH) && fs.existsSync(BUNDLED_DB_PATH)) {
    try {
      fs.copyFileSync(BUNDLED_DB_PATH, DB_PATH);
    } catch {
      // Will read bundled DB directly below
    }
  }

  const readPath = fs.existsSync(DB_PATH)
    ? DB_PATH
    : IS_SERVERLESS_VERCEL && fs.existsSync(BUNDLED_DB_PATH)
    ? BUNDLED_DB_PATH
    : null;

  if (!readPath) {
    const initial = createInitialDatabase();
    saveDb(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(readPath, 'utf-8');
    cachedDb = JSON.parse(raw) as StoreDatabase;
    const initial = createInitialDatabase();
    let migrated = false;

    if (!Array.isArray(cachedDb.users)) {
      cachedDb.users = initial.users;
      migrated = true;
    }

    if (!Array.isArray(cachedDb.categories) || cachedDb.categories.length === 0) {
      cachedDb.categories = structuredClone(DEFAULT_CATEGORIES);
      migrated = true;
    }

    if (!Array.isArray(cachedDb.stockMovements)) {
      cachedDb.stockMovements = [];
      migrated = true;
    }

    if (!cachedDb.storeContent || typeof cachedDb.storeContent !== 'object') {
      cachedDb.storeContent = structuredClone(DEFAULT_STORE_CONTENT);
      migrated = true;
    } else {
      if (!Array.isArray(cachedDb.storeContent.announcements) || cachedDb.storeContent.announcements.length === 0) {
        cachedDb.storeContent.announcements = structuredClone(DEFAULT_STORE_CONTENT.announcements);
        migrated = true;
      }
      if (!cachedDb.storeContent.hero) {
        cachedDb.storeContent.hero = structuredClone(DEFAULT_STORE_CONTENT.hero);
        migrated = true;
      }
      if (!cachedDb.storeContent.promotionalBanner) {
        cachedDb.storeContent.promotionalBanner = structuredClone(DEFAULT_STORE_CONTENT.promotionalBanner);
        migrated = true;
      }
      if (!Array.isArray(cachedDb.storeContent.gemstoneCards) || cachedDb.storeContent.gemstoneCards.length === 0) {
        cachedDb.storeContent.gemstoneCards = structuredClone(DEFAULT_STORE_CONTENT.gemstoneCards);
        migrated = true;
      }
    }

    if (!Array.isArray(cachedDb.adminSessions)) {
      cachedDb.adminSessions = [];
      migrated = true;
    }

    if (!Array.isArray(cachedDb.activityLogs)) {
      cachedDb.activityLogs = [];
      migrated = true;
    }

    if (!Array.isArray(cachedDb.adminUsers)) {
      cachedDb.adminUsers = [];
      migrated = true;
    }

    if (!Array.isArray(cachedDb.revokedSessionIds)) {
      cachedDb.revokedSessionIds = [];
      migrated = true;
    }

    if (cachedDb.adminAccount === undefined) {
      cachedDb.adminAccount = null;
      migrated = true;
    }

    // Backfill SKU, availability status, thresholds, and variants on existing products
    for (const prod of cachedDb.products) {
      if (!prod.sku) {
        prod.sku = generateSku(prod);
        migrated = true;
      }
      if (!prod.availabilityStatus) {
        prod.availabilityStatus = 'active';
        migrated = true;
      }
      if (prod.lowStockThreshold === undefined) {
        prod.lowStockThreshold = 5;
        migrated = true;
      }
      if (prod.featured === undefined) {
        prod.featured = Boolean(prod.isBestseller);
        migrated = true;
      }
      if (!Array.isArray(prod.variants)) {
        prod.variants = [];
        migrated = true;
      }
      if (!prod.updatedAt) {
        prod.updatedAt = prod.createdAt;
        migrated = true;
      }
    }

    // Backfill activityHistory on existing orders
    for (const ord of cachedDb.orders) {
      if (!Array.isArray(ord.activityHistory)) {
        ord.activityHistory = [
          {
            id: `oa-init-${ord.id}`,
            timestamp: ord.createdAt,
            actor: 'storefront',
            action: `Order ${ord.orderNumber} recorded`,
          },
        ];
        migrated = true;
      }
    }

    // Refresh seeded product galleries cleanly to remove any legacy shared crafting/hero placeholders
    const LEGACY_SHARED_ASSETS = [
      'editorial_brand_craft_1794915710938.jpg',
      'hero_gemstone_atelier_1794915707350.jpg',
      'jewellery_gift_box_detail_1794999409097.jpg',
    ];
    for (const prod of cachedDb.products) {
      const seedMatch = initial.products.find((sp) => sp.id === prod.id);
      if (seedMatch) {
        const hasLegacyShared =
          Array.isArray(prod.images) &&
          prod.images.some((img) => LEGACY_SHARED_ASSETS.some((legacy) => img.includes(legacy)));
        if (prod.isDemoSample && (!Array.isArray(prod.images) || prod.images.length < 2 || hasLegacyShared)) {
          prod.images = seedMatch.images;
          prod.description = seedMatch.description;
          prod.sizes = seedMatch.sizes;
          migrated = true;
        }
        if (!prod.sizeGuide && seedMatch.sizeGuide) {
          prod.sizeGuide = seedMatch.sizeGuide;
          migrated = true;
        }
        if (!prod.usageAndMeaning && seedMatch.usageAndMeaning) {
          prod.usageAndMeaning = seedMatch.usageAndMeaning;
          migrated = true;
        }
      }
    }

    // Append any newly expanded catalog products missing from persisted store.json
    const existingIds = new Set(cachedDb.products.map((p) => p.id));
    for (const seedProd of initial.products) {
      if (!existingIds.has(seedProd.id)) {
        cachedDb.products.push(seedProd);
        migrated = true;
      }
    }

    // Ensure PAYPAK50 discount code is available
    if (!cachedDb.discountCodes.some((c) => c.code === 'PAYPAK50')) {
      const paypakSeed = initial.discountCodes.find((c) => c.code === 'PAYPAK50');
      if (paypakSeed) {
        cachedDb.discountCodes.unshift(paypakSeed);
        migrated = true;
      }
    }

    // Purge expired admin sessions on load
    const nowMs = Date.now();
    const activeSessions = cachedDb.adminSessions.filter(
      (s) => s.expiresAt && Date.parse(s.expiresAt) > nowMs
    );
    if (activeSessions.length !== cachedDb.adminSessions.length) {
      cachedDb.adminSessions = activeSessions;
      migrated = true;
    }

    if (migrated) {
      saveDb(cachedDb);
    }

    // Ensure onlineGatewayConfigured reflects runtime env vars
    cachedDb.settings.onlineGatewayConfigured = Boolean(
      process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET && process.env.PAYMENT_GATEWAY_PROVIDER
    );
    cachedDb.settings.onlineGatewayProvider = process.env.PAYMENT_GATEWAY_PROVIDER || '';
    return cachedDb;
  } catch {
    const initial = createInitialDatabase();
    saveDb(initial);
    return initial;
  }
}

export function saveDb(db: StoreDatabase): void {
  cachedDb = db;
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch {
    // On read-only serverless filesystems, keep changes in warm-instance memory
  }
}
