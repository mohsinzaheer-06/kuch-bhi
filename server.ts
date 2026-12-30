import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  CartItem,
  CustomerInfo,
  DiscountCode,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  SavedAddress,
  SavedPaymentMethod,
} from './src/types.ts';
import {
  appendOrderActivity,
  getDb,
  hashPassword,
  isProductPublic,
  recordStockMovement,
  saveDb,
  toPublicUser,
  verifyPassword,
  type StoredUser,
} from './server/store.ts';
import { getAuthSecret, validateAdminSession } from './server/adminAuth.ts';
import {
  ensureClerkStoreUser,
  isClerkServerConfigured,
  verifyClerkRequestToken,
} from './server/clerkAuth.ts';
import { registerAdminRoutes } from './server/adminRoutes.ts';
import {
  dispatchWhatsAppContactNotification,
  dispatchWhatsAppNotification,
} from './server/whatsapp.ts';
import {
  handleChatRequest,
  handleOrderLookupRequest,
  recommendProductsFromStore,
} from './server/assistant.ts';
import { ensureUploadDirs } from './server/mediaStorage.ts';

const PORT = 3000;
const UPLOAD_DIR = path.resolve(process.cwd(), 'public', 'uploads');

function getUserSigningSecret(): string {
  return getAuthSecret();
}

function signUserToken(userId: string, expiresAt: number): string {
  const payload = `user:${userId}:${expiresAt}`;
  const sig = crypto.createHmac('sha256', getUserSigningSecret()).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

function verifyUserToken(token?: string): string | null {
  if (!token) return null;
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf-8');
    const parts = decoded.split(':');
    if (parts.length !== 4 || parts[0] !== 'user') return null;
    const userId = parts[1];
    const expiresAt = Number(parts[2]);
    if (!userId || !Number.isFinite(expiresAt) || Date.now() > expiresAt) return null;
    const expectedSig = crypto
      .createHmac('sha256', getUserSigningSecret())
      .update(`${parts[0]}:${parts[1]}:${parts[2]}`)
      .digest('hex');
    if (
      parts[3].length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(parts[3]), Buffer.from(expectedSig))
    ) {
      return null;
    }
    return userId;
  } catch {
    return null;
  }
}

function extractUserId(req: Request): string | null {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  return verifyUserToken(bearerToken);
}

interface AuthedRequest extends Request {
  userId?: string;
}

async function resolveAuthenticatedUserId(req: Request): Promise<string | null> {
  if (isClerkServerConfigured()) {
    const clerkUserId = await verifyClerkRequestToken(req);
    if (!clerkUserId) return null;
    await ensureClerkStoreUser(clerkUserId);
    return clerkUserId;
  }
  return extractUserId(req);
}

async function requireUser(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Please sign in to access your account.' });
      return;
    }
    req.userId = userId;
    next();
  } catch {
    res.status(401).json({ error: 'Authentication verification failed. Please sign in again.' });
  }
}

function mergeCartItems(existing: CartItem[], incoming: CartItem[]): CartItem[] {
  const merged = [...existing];
  for (const item of incoming) {
    if (!item || !item.productId) continue;
    const idx = merged.findIndex(
      (m) =>
        m.productId === item.productId &&
        m.selectedSize === item.selectedSize &&
        m.selectedColor === item.selectedColor
    );
    if (idx > -1) {
      merged[idx] = {
        ...merged[idx],
        quantity: Math.min(25, Math.max(merged[idx].quantity, item.quantity)),
      };
    } else {
      merged.push({ ...item, quantity: Math.max(1, Math.min(25, item.quantity || 1)) });
    }
  }
  return merged;
}

function belongsToUser(order: Order, user: StoredUser): boolean {
  // Clerk-authenticated customers MUST authorize strictly by unique Clerk user ID — never by email
  if (user.clerkUserId || user.authProvider === 'clerk') {
    const clerkId = user.clerkUserId || user.id;
    return Boolean(order.userId && (order.userId === clerkId || order.userId === user.id));
  }
  if (order.userId) {
    return order.userId === user.id;
  }
  // Legacy non-Clerk orders created before strict userId enforcement match only by email
  return Boolean(
    order.customer.email &&
      user.email &&
      order.customer.email.toLowerCase() === user.email.toLowerCase()
  );
}

function findUserById(db: ReturnType<typeof getDb>, id?: string): StoredUser | undefined {
  if (!id) return undefined;
  return db.users.find((u) => u.id === id || (Boolean(u.clerkUserId) && u.clerkUserId === id));
}

function isValidEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isValidPhone(value: string): boolean {
  const digits = value.replace(/[^0-9]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function sanitizeCartItems(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return [];
  const clean: CartItem[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CartItem>;
    if (typeof obj.productId !== 'string' || !obj.productId.trim()) continue;
    const rawQty = Number(obj.quantity);
    if (!Number.isFinite(rawQty) || rawQty < 1) continue;
    const qty = Math.min(25, Math.floor(rawQty));
    const safePrice = Number.isFinite(Number(obj.price)) && Number(obj.price) >= 0 ? Number(obj.price) : 0;
    clean.push({
      productId: obj.productId.trim().slice(0, 120),
      slug: typeof obj.slug === 'string' ? obj.slug.trim().slice(0, 160) : '',
      name: typeof obj.name === 'string' ? obj.name.trim().slice(0, 200) : '',
      gemstone: typeof obj.gemstone === 'string' ? obj.gemstone.trim().slice(0, 120) : '',
      image:
        typeof obj.image === 'string' &&
        (obj.image.startsWith('/') || obj.image.startsWith('https://') || obj.image.startsWith('http://'))
          ? obj.image.trim().slice(0, 500)
          : '',
      price: safePrice,
      ...(Number.isFinite(Number(obj.originalPrice)) && Number(obj.originalPrice) >= 0
        ? { originalPrice: Number(obj.originalPrice) }
        : {}),
      quantity: qty,
      selectedSize:
        typeof obj.selectedSize === 'string' ? obj.selectedSize.trim().slice(0, 80) : 'Standard',
      selectedColor:
        typeof obj.selectedColor === 'string' ? obj.selectedColor.trim().slice(0, 80) : 'Natural',
    });
  }
  return clean;
}

function sanitizeWishlist(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
        .map((id) => id.trim().slice(0, 120))
    )
  ).slice(0, 100);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getSafeBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // fall through
    }
  }
  const rawHost = String(req.get('host') || 'localhost:3000').trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:3000';
  const proto = req.protocol === 'https' ? 'https' : 'http';
  return `${proto}://${safeHost}`;
}

const publicFormBuckets = new Map<string, { count: number; resetAt: number }>();
function checkPublicFormRateLimit(req: Request, bucket: string, maxRequests: number, windowMs: number): boolean {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string' && forwarded.trim()
      ? forwarded.split(',')[0].trim()
      : req.ip || req.socket.remoteAddress || 'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const existing = publicFormBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    publicFormBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (publicFormBuckets.size > 3000) {
      for (const [k, v] of publicFormBuckets.entries()) {
        if (now > v.resetAt) publicFormBuckets.delete(k);
      }
    }
    return true;
  }
  if (existing.count >= maxRequests) return false;
  existing.count += 1;
  return true;
}

const VALID_SAVED_PAYMENT_METHODS = new Set(['cod', 'bank_transfer', 'jazzcash', 'easypaisa']);

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function computeDiscount(subtotal: number, coupon?: DiscountCode): number {
  if (!coupon || !coupon.active) return 0;
  if (subtotal < coupon.minOrderAmount) return 0;
  if (coupon.type === 'percentage') {
    return Math.min(subtotal, Math.round((subtotal * coupon.value) / 100));
  }
  return Math.min(subtotal, coupon.value);
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Baseline HTTP security headers (intentionally omitting X-Frame-Options for iframe embedding compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        if ((req as Request).originalUrl?.startsWith('/api/payments/verify')) {
          (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
        }
      },
    })
  );

  ensureUploadDirs();
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

  // Public bootstrap data (always live from server store)
  app.get('/api/bootstrap', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const publicProducts = db.products.filter(isProductPublic);
    const activeCategories = [...(db.categories || [])]
      .filter((c) => c.active && !c.archived)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    res.json({
      settings: db.settings,
      products: publicProducts,
      categories: activeCategories,
      storeContent: db.storeContent,
      sampleReviews: db.sampleReviews,
      activeCouponsCount: db.discountCodes.filter((c) => c.active).length,
    });
  });

  app.get('/api/products', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const { category, gemstone, collection, q } = req.query;
    let items = db.products.filter(isProductPublic);
    if (typeof category === 'string' && category) {
      items = items.filter((p) => p.category.toLowerCase() === category.toLowerCase());
    }
    if (typeof gemstone === 'string' && gemstone) {
      items = items.filter((p) => p.gemstone.toLowerCase() === gemstone.toLowerCase());
    }
    if (typeof collection === 'string' && collection) {
      items = items.filter((p) => p.collection === collection);
    }
    if (typeof q === 'string' && q.trim()) {
      const needle = q.trim().toLowerCase();
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          p.gemstone.toLowerCase().includes(needle) ||
          p.category.toLowerCase().includes(needle) ||
          p.shortDescription.toLowerCase().includes(needle) ||
          (p.sku && p.sku.toLowerCase().includes(needle))
      );
    }
    res.json({ products: items });
  });

  app.get('/api/products/:slug', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const product = db.products.find(
      (p) => isProductPublic(p) && (p.slug === req.params.slug || p.id === req.params.slug)
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const related = db.products
      .filter(
        (p) =>
          isProductPublic(p) &&
          p.id !== product.id &&
          (p.gemstone === product.gemstone || p.category === product.category)
      )
      .slice(0, 4);
    res.json({ product, related });
  });

  // Validate discount code
  app.post('/api/coupons/validate', (req, res) => {
    const { code, subtotal } = req.body as { code?: string; subtotal?: number };
    if (!code || typeof code !== 'string') {
      res.status(400).json({ error: 'Please enter a discount code.' });
      return;
    }
    const db = getDb();
    const found = db.discountCodes.find(
      (c) => c.code.toUpperCase() === code.trim().toUpperCase() && c.active
    );
    if (!found) {
      res.status(404).json({ error: 'Invalid or expired discount code.' });
      return;
    }
    const numericSubtotal = Number(subtotal) || 0;
    if (numericSubtotal < found.minOrderAmount) {
      res.status(400).json({
        error: `Code ${found.code} requires a minimum order of Rs. ${found.minOrderAmount.toLocaleString('en-PK')}.`,
      });
      return;
    }
    const discountAmount = computeDiscount(numericSubtotal, found);
    res.json({
      coupon: found,
      discountAmount,
    });
  });

  // Store-Native Website Database Recommender (no external API required)
  app.post('/api/ai/recommend', (req, res) => {
    const { recipient, intention, budget, query } = req.body as {
      recipient?: string;
      intention?: string;
      budget?: string;
      query?: string;
    };
    const result = recommendProductsFromStore({ recipient, intention, budget, query });
    res.json(result);
  });

  // Multilingual Ash & Treasures AI Shopping Assistant (SSE streaming + tools)
  app.post('/api/chat', async (req, res) => {
    const userId = await resolveAuthenticatedUserId(req);
    await handleChatRequest(req, res, userId);
  });

  // Rate-limited Verified Order Lookup for AI Assistant
  app.post('/api/chat/order-lookup', async (req, res) => {
    const userId = await resolveAuthenticatedUserId(req);
    await handleOrderLookupRequest(req, res, userId);
  });

  // ---------------- CUSTOMER AUTH & ACCOUNT ----------------
  app.get('/api/auth/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ clerkConfigured: isClerkServerConfigured() });
  });

  app.post('/api/auth/sync', requireUser, (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const { guestCart, guestWishlist } = req.body as {
      guestCart?: CartItem[];
      guestWishlist?: string[];
    };
    let changed = false;
    const cleanGuestCart = sanitizeCartItems(guestCart);
    if (cleanGuestCart.length > 0) {
      user.savedCart = mergeCartItems(user.savedCart, cleanGuestCart);
      changed = true;
    }
    const cleanGuestWishlist = sanitizeWishlist(guestWishlist);
    if (cleanGuestWishlist.length > 0) {
      user.savedWishlist = Array.from(new Set([...user.savedWishlist, ...cleanGuestWishlist])).slice(0, 100);
      changed = true;
    }
    if (changed) saveDb(db);
    const orders = db.orders.filter((o) => belongsToUser(o, user));
    res.json({ user: toPublicUser(user), orders });
  });

  app.post('/api/auth/register', (req, res) => {
    if (isClerkServerConfigured()) {
      res.status(403).json({
        error: 'Please use Clerk authentication (Google, Apple, or Email) to create an account.',
      });
      return;
    }
    const {
      fullName,
      email,
      phone,
      password,
      consentAccepted,
      marketingOptIn,
      guestCart,
      guestWishlist,
    } = req.body as {
      fullName?: string;
      email?: string;
      phone?: string;
      password?: string;
      consentAccepted?: boolean;
      marketingOptIn?: boolean;
      guestCart?: CartItem[];
      guestWishlist?: string[];
    };

    if (!fullName?.trim() || !email?.trim() || !password || password.length < 6) {
      res.status(400).json({
        error: 'Please enter your full name, a valid email, and a password of at least 6 characters.',
      });
      return;
    }

    if (consentAccepted !== true) {
      res.status(400).json({
        error: 'Please accept our Terms & Conditions and Privacy Policy to create an account.',
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const agreedToMarketing = marketingOptIn === true;

    const newUser: StoredUser = {
      id: `user-${crypto.randomUUID().slice(0, 10)}`,
      fullName: fullName.trim(),
      email: normalizedEmail,
      phone: phone?.trim() || '',
      passwordHash: hashPassword(password),
      consentAccepted: true,
      consentTimestamp: nowIso,
      marketingOptIn: agreedToMarketing,
      marketingOptInAt: agreedToMarketing ? nowIso : undefined,
      savedAddresses: [],
      savedPaymentMethods: [],
      savedCart: Array.isArray(guestCart) ? mergeCartItems([], guestCart) : [],
      savedWishlist: Array.isArray(guestWishlist) ? Array.from(new Set(guestWishlist)) : [],
      createdAt: nowIso,
    };

    db.users.unshift(newUser);
    if (
      agreedToMarketing &&
      !db.newsletterSubscribers.some((s) => s.email.toLowerCase() === normalizedEmail)
    ) {
      db.newsletterSubscribers.unshift({
        id: `sub-${crypto.randomUUID().slice(0, 8)}`,
        email: normalizedEmail,
        subscribedAt: nowIso,
      });
    }
    saveDb(db);

    const token = signUserToken(newUser.id, Date.now() + 1000 * 60 * 60 * 24 * 30);
    res.status(201).json({
      token,
      user: toPublicUser(newUser),
      orders: [],
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (isClerkServerConfigured()) {
      res.status(403).json({
        error: 'Please use Clerk authentication (Google, Apple, or Email) to sign in.',
      });
      return;
    }
    const { email, password, guestCart, guestWishlist } = req.body as {
      email?: string;
      password?: string;
      guestCart?: CartItem[];
      guestWishlist?: string[];
    };

    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Please enter both email and password.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    let changed = false;
    if (Array.isArray(guestCart) && guestCart.length > 0) {
      user.savedCart = mergeCartItems(user.savedCart, guestCart);
      changed = true;
    }
    if (Array.isArray(guestWishlist) && guestWishlist.length > 0) {
      user.savedWishlist = Array.from(new Set([...user.savedWishlist, ...guestWishlist]));
      changed = true;
    }
    if (changed) saveDb(db);

    const orders = db.orders.filter((o) => belongsToUser(o, user));

    const token = signUserToken(user.id, Date.now() + 1000 * 60 * 60 * 24 * 30);
    res.json({
      token,
      user: toPublicUser(user),
      orders,
    });
  });

  app.get('/api/auth/me', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const orders = db.orders.filter((o) => belongsToUser(o, user));
    res.json({ user: toPublicUser(user), orders });
  });

  app.put('/api/account/profile', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const { fullName, phone, marketingOptIn } = req.body as {
      fullName?: string;
      phone?: string;
      marketingOptIn?: boolean;
    };
    if (fullName?.trim()) user.fullName = fullName.trim();
    if (phone !== undefined) user.phone = phone.trim();
    if (typeof marketingOptIn === 'boolean') {
      const normalizedEmail = (user.email || '').trim().toLowerCase();
      user.marketingOptIn = marketingOptIn;
      user.marketingOptInAt = marketingOptIn
        ? user.marketingOptInAt || new Date().toISOString()
        : undefined;
      if (normalizedEmail) {
        if (marketingOptIn) {
          if (!db.newsletterSubscribers.some((s) => s.email.toLowerCase() === normalizedEmail)) {
            db.newsletterSubscribers.unshift({
              id: `sub-${crypto.randomUUID().slice(0, 8)}`,
              email: normalizedEmail,
              subscribedAt: new Date().toISOString(),
            });
          }
        } else {
          db.newsletterSubscribers = db.newsletterSubscribers.filter(
            (s) => s.email.toLowerCase() !== normalizedEmail
          );
        }
      }
    }
    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  app.put('/api/account/cart', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const { cart, wishlist } = req.body as { cart?: unknown; wishlist?: unknown };
    if (Array.isArray(cart)) user.savedCart = sanitizeCartItems(cart);
    if (Array.isArray(wishlist)) user.savedWishlist = sanitizeWishlist(wishlist);
    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/account/addresses', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (user.savedAddresses.length >= 20) {
      res.status(400).json({ error: 'Maximum of 20 saved addresses reached.' });
      return;
    }
    const body = req.body as Partial<SavedAddress>;
    if (!body.fullName?.trim() || !body.phone?.trim() || !body.address?.trim() || !body.city?.trim()) {
      res.status(400).json({ error: 'Please complete name, phone, street address, and city.' });
      return;
    }
    if (!isValidPhone(body.phone.trim())) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    const makeDefault = Boolean(body.isDefault) || user.savedAddresses.length === 0;
    if (makeDefault) {
      user.savedAddresses.forEach((a) => {
        a.isDefault = false;
      });
    }
    const addr: SavedAddress = {
      id: `addr-${crypto.randomUUID().slice(0, 8)}`,
      label: String(body.label?.trim() || `${body.city.trim()} Address`).slice(0, 80),
      fullName: body.fullName.trim().slice(0, 120),
      phone: body.phone.trim().slice(0, 30),
      whatsapp: (body.whatsapp?.trim() || body.phone.trim()).slice(0, 30),
      address: body.address.trim().slice(0, 300),
      city: body.city.trim().slice(0, 80),
      province: String(body.province?.trim() || 'Punjab').slice(0, 80),
      postalCode: body.postalCode?.trim() ? body.postalCode.trim().slice(0, 20) : undefined,
      isDefault: makeDefault,
    };
    user.savedAddresses.unshift(addr);
    saveDb(db);
    res.status(201).json({ address: addr, user: toPublicUser(user) });
  });

  app.put('/api/account/addresses/:id', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const addr = user.savedAddresses.find((a) => a.id === req.params.id);
    if (!addr) {
      res.status(404).json({ error: 'Address not found.' });
      return;
    }
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<SavedAddress>;
    if (patch.phone !== undefined && (typeof patch.phone !== 'string' || !isValidPhone(patch.phone.trim()))) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (patch.isDefault === true) {
      user.savedAddresses.forEach((a) => {
        a.isDefault = false;
      });
      addr.isDefault = true;
    } else if (patch.isDefault === false) {
      addr.isDefault = false;
    }
    if (typeof patch.label === 'string' && patch.label.trim()) addr.label = patch.label.trim().slice(0, 80);
    if (typeof patch.fullName === 'string' && patch.fullName.trim()) addr.fullName = patch.fullName.trim().slice(0, 120);
    if (typeof patch.phone === 'string' && patch.phone.trim()) addr.phone = patch.phone.trim().slice(0, 30);
    if (typeof patch.whatsapp === 'string' && patch.whatsapp.trim()) addr.whatsapp = patch.whatsapp.trim().slice(0, 30);
    if (typeof patch.address === 'string' && patch.address.trim()) addr.address = patch.address.trim().slice(0, 300);
    if (typeof patch.city === 'string' && patch.city.trim()) addr.city = patch.city.trim().slice(0, 80);
    if (typeof patch.province === 'string' && patch.province.trim()) addr.province = patch.province.trim().slice(0, 80);
    if (patch.postalCode !== undefined) {
      addr.postalCode = typeof patch.postalCode === 'string' && patch.postalCode.trim()
        ? patch.postalCode.trim().slice(0, 20)
        : undefined;
    }
    saveDb(db);
    res.json({ address: addr, user: toPublicUser(user) });
  });

  app.delete('/api/account/addresses/:id', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    user.savedAddresses = user.savedAddresses.filter((a) => a.id !== req.params.id);
    if (user.savedAddresses.length > 0 && !user.savedAddresses.some((a) => a.isDefault)) {
      user.savedAddresses[0].isDefault = true;
    }
    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/account/payment-methods', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (user.savedPaymentMethods.length >= 10) {
      res.status(400).json({ error: 'Maximum of 10 saved payment preferences reached.' });
      return;
    }
    const body = req.body as Partial<SavedPaymentMethod>;
    if (!body.method || !VALID_SAVED_PAYMENT_METHODS.has(body.method)) {
      res.status(400).json({ error: 'Please select a valid payment method type.' });
      return;
    }
    const makeDefault = Boolean(body.isDefault) || user.savedPaymentMethods.length === 0;
    if (makeDefault) {
      user.savedPaymentMethods.forEach((pm) => {
        pm.isDefault = false;
      });
    }
    const pm: SavedPaymentMethod = {
      id: `pm-${crypto.randomUUID().slice(0, 8)}`,
      method: body.method,
      label: String(
        body.label?.trim() ||
          (body.method === 'cod'
            ? 'Cash on Delivery'
            : body.method === 'bank_transfer'
            ? 'Bank Transfer'
            : body.method === 'jazzcash'
            ? 'JazzCash Wallet'
            : 'Easypaisa Wallet')
      ).slice(0, 80),
      accountName: body.accountName?.trim() ? body.accountName.trim().slice(0, 120) : undefined,
      accountIdentifier: body.accountIdentifier?.trim()
        ? body.accountIdentifier.trim().slice(0, 80)
        : undefined,
      isDefault: makeDefault,
    };
    user.savedPaymentMethods.unshift(pm);
    saveDb(db);
    res.status(201).json({ paymentMethod: pm, user: toPublicUser(user) });
  });

  app.put('/api/account/payment-methods/:id', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const pm = user.savedPaymentMethods.find((p) => p.id === req.params.id);
    if (!pm) {
      res.status(404).json({ error: 'Saved payment method not found.' });
      return;
    }
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<SavedPaymentMethod>;
    if (patch.method !== undefined && !VALID_SAVED_PAYMENT_METHODS.has(patch.method)) {
      res.status(400).json({ error: 'Invalid payment method type.' });
      return;
    }
    if (patch.isDefault === true) {
      user.savedPaymentMethods.forEach((p) => {
        p.isDefault = false;
      });
      pm.isDefault = true;
    } else if (patch.isDefault === false) {
      pm.isDefault = false;
    }
    if (patch.method !== undefined) pm.method = patch.method;
    if (typeof patch.label === 'string' && patch.label.trim()) pm.label = patch.label.trim().slice(0, 80);
    if (patch.accountName !== undefined) {
      pm.accountName = typeof patch.accountName === 'string' && patch.accountName.trim()
        ? patch.accountName.trim().slice(0, 120)
        : undefined;
    }
    if (patch.accountIdentifier !== undefined) {
      pm.accountIdentifier =
        typeof patch.accountIdentifier === 'string' && patch.accountIdentifier.trim()
          ? patch.accountIdentifier.trim().slice(0, 80)
          : undefined;
    }
    saveDb(db);
    res.json({ paymentMethod: pm, user: toPublicUser(user) });
  });

  app.delete('/api/account/payment-methods/:id', requireUser, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = findUserById(db, req.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    user.savedPaymentMethods = user.savedPaymentMethods.filter((p) => p.id !== req.params.id);
    if (
      user.savedPaymentMethods.length > 0 &&
      !user.savedPaymentMethods.some((p) => p.isDefault)
    ) {
      user.savedPaymentMethods[0].isDefault = true;
    }
    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  // Protected checkout validation endpoint (server verifies auth, stock, pricing, and totals)
  app.post('/api/checkout', requireUser, (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as {
      items?: Array<{
        productId: string;
        quantity: number;
        selectedSize?: string;
        selectedColor?: string;
      }>;
      discountCode?: string;
    };

    const db = getDb();
    const activeUser = findUserById(db, req.userId);
    if (!activeUser) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      res.status(400).json({ error: 'Your shopping bag is empty or exceeds the maximum item limit.' });
      return;
    }

    const requestedTotals = new Map<string, number>();
    for (const reqItem of body.items) {
      if (!reqItem || typeof reqItem.productId !== 'string' || !reqItem.productId.trim()) {
        res.status(400).json({ error: 'One or more cart items are invalid.' });
        return;
      }
      const rawQty = Number(reqItem.quantity);
      if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 25) {
        res.status(400).json({ error: 'Item quantities must be whole numbers between 1 and 25.' });
        return;
      }
      requestedTotals.set(reqItem.productId, (requestedTotals.get(reqItem.productId) || 0) + rawQty);
    }

    const verifiedItems: OrderItem[] = [];
    for (const reqItem of body.items) {
      const product = db.products.find((p) => p.id === reqItem.productId);
      if (!product || !isProductPublic(product)) {
        res.status(400).json({ error: 'One or more products in your bag are no longer available.' });
        return;
      }
      const qty = Number(reqItem.quantity);
      const totalRequested = requestedTotals.get(product.id) || qty;
      if (product.stock < totalRequested) {
        res.status(400).json({
          error: `Insufficient stock for ${product.name}. Only ${product.stock} available.`,
        });
        return;
      }
      verifiedItems.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        slug: product.slug,
        gemstone: product.gemstone,
        quantity: qty,
        unitPrice: product.price,
        lineTotal: product.price * qty,
        selectedSize: String(reqItem.selectedSize || product.sizes[0] || 'Standard').slice(0, 80),
        selectedColor: String(reqItem.selectedColor || product.colors[0] || 'Natural').slice(0, 80),
        image: product.images[0] || '',
      });
    }

    const subtotal = verifiedItems.reduce((sum, item) => sum + item.lineTotal, 0);
    let discountAmount = 0;
    let appliedCode: string | undefined;
    if (body.discountCode?.trim()) {
      const coupon = db.discountCodes.find(
        (c) => c.code.toUpperCase() === body.discountCode!.trim().toUpperCase() && c.active
      );
      if (coupon) {
        discountAmount = computeDiscount(subtotal, coupon);
        if (discountAmount > 0) appliedCode = coupon.code;
      }
    }
    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const shippingFee =
      discountedSubtotal >= db.settings.freeShippingThreshold ? 0 : db.settings.shippingFee;

    res.json({
      authorized: true,
      userId: activeUser.id,
      items: verifiedItems,
      subtotal,
      discountCode: appliedCode,
      discountAmount,
      shippingFee,
      total: discountedSubtotal + shippingFee,
    });
  });

  // List authenticated customer's own orders (or all orders for an authenticated admin)
  app.get('/api/orders', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminSession = validateAdminSession(req);
    const db = getDb();
    if (adminSession) {
      res.json({ orders: db.orders });
      return;
    }

    const activeUserId = await resolveAuthenticatedUserId(req);
    if (!activeUserId) {
      res.status(401).json({
        error: 'Authentication is required to view your order history.',
      });
      return;
    }

    const user = db.users.find(
      (u) => u.id === activeUserId || (u.clerkUserId && u.clerkUserId === activeUserId)
    );
    if (!user) {
      res.status(401).json({ error: 'Account session is invalid. Please sign in again.' });
      return;
    }

    res.json({ orders: db.orders.filter((o) => belongsToUser(o, user)) });
  });

  // Create order & trigger server-side WhatsApp Cloud API notification (STRICTLY AUTHENTICATED)
  app.post('/api/orders', requireUser, async (req: AuthedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authenticatedUserId = req.userId;
    if (!authenticatedUserId) {
      res.status(401).json({
        error: 'Sign in or create an account to continue with your order.',
      });
      return;
    }

    const body = req.body as {
      customer?: CustomerInfo;
      items?: Array<{
        productId: string;
        quantity: number;
        selectedSize: string;
        selectedColor: string;
      }>;
      discountCode?: string;
      paymentMethod?: PaymentMethod;
      paymentReference?: string;
      idempotencyKey?: string;
    };

    const customer = body.customer;
    if (
      !customer ||
      !customer.fullName?.trim() ||
      !customer.phone?.trim() ||
      !customer.whatsapp?.trim() ||
      !customer.address?.trim() ||
      !customer.city?.trim() ||
      !customer.province?.trim()
    ) {
      res.status(400).json({ error: 'Please complete all required delivery details.' });
      return;
    }

    if (!isValidPhone(customer.phone.trim()) || !isValidPhone(customer.whatsapp.trim())) {
      res.status(400).json({ error: 'Please provide valid phone and WhatsApp numbers.' });
      return;
    }

    if (customer.email?.trim() && !isValidEmail(customer.email.trim())) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      res.status(400).json({ error: 'Your shopping bag is empty or exceeds the maximum item limit.' });
      return;
    }

    const db = getDb();
    const activeUser = findUserById(db, authenticatedUserId);
    if (!activeUser) {
      res.status(401).json({
        error: 'Your account session could not be verified. Please sign in again.',
      });
      return;
    }

    const cleanIdempotency =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim().slice(0, 80)
        : undefined;
    if (cleanIdempotency) {
      const existingOrder = db.orders.find(
        (o) => o.idempotencyKey === cleanIdempotency && o.userId === authenticatedUserId
      );
      if (existingOrder) {
        res.status(200).json({ order: existingOrder, duplicatePrevented: true });
        return;
      }
    }

    const paymentMethod: PaymentMethod = body.paymentMethod || 'cod';
    if (!db.settings.enabledPaymentMethods.includes(paymentMethod)) {
      if (paymentMethod === 'online_gateway' && !db.settings.onlineGatewayConfigured) {
        res.status(400).json({
          error:
            'Online payment gateway is not configured with live merchant credentials yet. Please choose Cash on Delivery, Bank Transfer, JazzCash, or Easypaisa.',
        });
        return;
      }
      res.status(400).json({ error: 'Selected payment method is currently unavailable.' });
      return;
    }

    if (paymentMethod === 'online_gateway' && !db.settings.onlineGatewayConfigured) {
      res.status(400).json({
        error:
          'Online payment gateway requires live merchant configuration on the server. Simulated online payments are disabled.',
      });
      return;
    }

    // Aggregate quantities per productId first so duplicate cart lines cannot bypass stock checks
    const requestedTotals = new Map<string, number>();
    for (const reqItem of body.items) {
      if (!reqItem || typeof reqItem.productId !== 'string' || !reqItem.productId.trim()) {
        res.status(400).json({ error: 'One or more cart items are invalid.' });
        return;
      }
      const rawQty = Number(reqItem.quantity);
      if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 25) {
        res.status(400).json({ error: 'Item quantities must be whole numbers between 1 and 25.' });
        return;
      }
      requestedTotals.set(reqItem.productId, (requestedTotals.get(reqItem.productId) || 0) + rawQty);
    }

    const verifiedItems: OrderItem[] = [];
    for (const reqItem of body.items) {
      const product = db.products.find((p) => p.id === reqItem.productId);
      if (!product || !isProductPublic(product)) {
        res.status(400).json({ error: 'One or more products in your bag are no longer available.' });
        return;
      }
      const qty = Number(reqItem.quantity);
      const totalRequested = requestedTotals.get(product.id) || qty;
      if (product.stock < totalRequested) {
        res.status(400).json({
          error: `Insufficient stock for ${product.name}. Only ${product.stock} available.`,
        });
        return;
      }
      const authoritativeUnitPrice = product.price;
      verifiedItems.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        slug: product.slug,
        gemstone: product.gemstone,
        quantity: qty,
        unitPrice: authoritativeUnitPrice,
        lineTotal: authoritativeUnitPrice * qty,
        selectedSize: String(reqItem.selectedSize || product.sizes[0] || 'Standard').slice(0, 80),
        selectedColor: String(reqItem.selectedColor || product.colors[0] || 'Natural').slice(0, 80),
        image: product.images[0] || '',
      });
    }

    const subtotal = verifiedItems.reduce((sum, item) => sum + item.lineTotal, 0);

    let appliedCoupon: DiscountCode | undefined;
    let discountAmount = 0;
    if (body.discountCode?.trim()) {
      appliedCoupon = db.discountCodes.find(
        (c) => c.code.toUpperCase() === body.discountCode!.trim().toUpperCase() && c.active
      );
      if (appliedCoupon) {
        discountAmount = computeDiscount(subtotal, appliedCoupon);
        if (discountAmount > 0) {
          appliedCoupon.usageCount += 1;
        }
      }
    }

    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const shippingFee =
      discountedSubtotal >= db.settings.freeShippingThreshold ? 0 : db.settings.shippingFee;
    const total = discountedSubtotal + shippingFee;

    const orderSeq = db.nextOrderSeq++;
    const orderNumber = `AT-${orderSeq}`;
    const now = new Date().toISOString();

    // Decrement product inventory once and record movement ledger
    for (const [productId, qty] of requestedTotals.entries()) {
      const prod = db.products.find((p) => p.id === productId);
      if (prod) {
        const previousStock = prod.stock;
        prod.stock = Math.max(0, prod.stock - qty);
        prod.updatedAt = now;
        recordStockMovement(db, {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || prod.id,
          type: 'order_deduction',
          previousStock,
          newStock: prod.stock,
          reason: `Deducted for order ${orderNumber}`,
          referenceId: orderNumber,
          actor: 'storefront_checkout',
        });
      }
    }

    const paymentStatus: PaymentStatus =
      paymentMethod === 'cod' ? 'unpaid' : 'awaiting_verification';

    const newOrder: Order = {
      id: `ord-${crypto.randomUUID().slice(0, 10)}`,
      orderNumber,
      userId: authenticatedUserId,
      idempotencyKey: cleanIdempotency,
      customer: {
        fullName: customer.fullName.trim().slice(0, 120),
        phone: customer.phone.trim().slice(0, 30),
        whatsapp: customer.whatsapp.trim().slice(0, 30),
        email: customer.email?.trim() ? customer.email.trim().slice(0, 254) : activeUser.email,
        address: customer.address.trim().slice(0, 300),
        city: customer.city.trim().slice(0, 80),
        province: customer.province.trim().slice(0, 80),
        postalCode: customer.postalCode?.trim() ? customer.postalCode.trim().slice(0, 20) : undefined,
        orderNotes: customer.orderNotes?.trim() ? customer.orderNotes.trim().slice(0, 1000) : undefined,
      },
      items: verifiedItems,
      subtotal,
      discountCode: discountAmount > 0 && appliedCoupon ? appliedCoupon.code : undefined,
      discountAmount,
      shippingFee,
      total,
      paymentMethod,
      paymentStatus,
      paymentReference: body.paymentReference?.trim()
        ? body.paymentReference.trim().slice(0, 120)
        : undefined,
      status: 'pending',
      activityHistory: [],
      whatsappNotificationStatus: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    appendOrderActivity(
      newOrder,
      customer.fullName.trim(),
      `Order ${orderNumber} placed via ${paymentMethod.replace(/_/g, ' ')}`
    );

    db.orders.unshift(newOrder);
    activeUser.savedCart = [];
    saveDb(db);

    // For COD & manual transfers, immediately dispatch WhatsApp Cloud API notification.
    // For online_gateway, notification waits until verified payment webhook/confirmation.
    let whatsappLog = null;
    if (paymentMethod !== 'online_gateway') {
      whatsappLog = await dispatchWhatsAppNotification(newOrder);
    }

    const updatedDb = getDb();
    const savedOrder = updatedDb.orders.find((o) => o.id === newOrder.id) || newOrder;

    res.status(201).json({
      order: savedOrder,
      whatsappLog,
    });
  });

  app.get('/api/orders/:orderNumber', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminSession = validateAdminSession(req);
    const activeUserId = await resolveAuthenticatedUserId(req);

    if (!adminSession && !activeUserId) {
      res.status(401).json({ error: 'Authentication is required to view this order.' });
      return;
    }

    const db = getDb();
    const order = db.orders.find(
      (o) =>
        o.orderNumber.toUpperCase() === req.params.orderNumber.toUpperCase() ||
        o.id === req.params.orderNumber
    );
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (!adminSession) {
      const user = db.users.find(
        (u) => u.id === activeUserId || (u.clerkUserId && u.clerkUserId === activeUserId)
      );
      if (!user || !belongsToUser(order, user)) {
        res.status(403).json({ error: 'You do not have permission to view this order.' });
        return;
      }
    }

    res.json({ order, settings: db.settings });
  });

  // Real payment verification hook (no simulated payment approvals)
  app.post('/api/payments/verify', async (req, res) => {
    const webhookSecret = process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      res.status(501).json({
        error:
          'Online payment verification is disabled because no real PAYMENT_GATEWAY_WEBHOOK_SECRET is configured.',
      });
      return;
    }
    const signature = req.headers['x-payment-signature'];
    if (typeof signature !== 'string') {
      res.status(401).json({ error: 'Missing payment verification signature.' });
      return;
    }
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const payload = rawBody ? rawBody : JSON.stringify(req.body);
    const expected = crypto.createHmac('sha256', webhookSecret).update(payload).digest('hex');
    if (
      signature.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    ) {
      res.status(403).json({ error: 'Invalid payment signature.' });
      return;
    }

    const { orderNumber, transactionId, verifiedPaid } = req.body as {
      orderNumber?: string;
      transactionId?: string;
      verifiedPaid?: boolean;
    };

    if (typeof orderNumber !== 'string' || !orderNumber.trim()) {
      res.status(400).json({ error: 'Valid orderNumber is required.' });
      return;
    }

    const db = getDb();
    const order = db.orders.find((o) => o.orderNumber === orderNumber.trim());
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (verifiedPaid) {
      if (typeof transactionId !== 'string' || !transactionId.trim()) {
        res.status(400).json({ error: 'Valid transactionId is required to confirm payment.' });
        return;
      }
      order.paymentStatus = 'paid';
      order.paymentReference = transactionId.trim().slice(0, 120);
      order.status = 'confirmed';
      order.updatedAt = new Date().toISOString();
      saveDb(db);
      await dispatchWhatsAppNotification(order);
    } else {
      order.paymentStatus = 'failed';
      order.updatedAt = new Date().toISOString();
      saveDb(db);
    }

    res.json({ order });
  });

  // 14-day Return & Exchange request submission
  app.post('/api/returns', (req, res) => {
    if (!checkPublicFormRateLimit(req, 'returns', 8, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many return requests. Please wait before submitting again.' });
      return;
    }
    const { orderNumber, customerName, phone, email, itemDetails, reason, resolutionType } =
      req.body as {
        orderNumber?: string;
        customerName?: string;
        phone?: string;
        email?: string;
        itemDetails?: string;
        reason?: string;
        resolutionType?: 'refund' | 'exchange';
      };

    if (!orderNumber?.trim() || !customerName?.trim() || !phone?.trim() || !reason?.trim()) {
      res.status(400).json({ error: 'Please provide your Order ID, name, phone, and return reason.' });
      return;
    }
    if (!isValidPhone(phone.trim())) {
      res.status(400).json({ error: 'Please provide a valid phone number.' });
      return;
    }
    if (email?.trim() && !isValidEmail(email.trim())) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    const db = getDb();
    const newReq = {
      id: `ret-${crypto.randomUUID().slice(0, 8)}`,
      orderNumber: orderNumber.trim().toUpperCase().slice(0, 40),
      customerName: customerName.trim().slice(0, 120),
      phone: phone.trim().slice(0, 30),
      email: email?.trim() ? email.trim().slice(0, 254) : undefined,
      itemDetails: (itemDetails?.trim() || 'Specified in order').slice(0, 500),
      reason: reason.trim().slice(0, 1500),
      resolutionType: resolutionType === 'exchange' ? ('exchange' as const) : ('refund' as const),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.returnRequests.unshift(newReq);
    saveDb(db);
    res.status(201).json({ returnRequest: newReq });
  });

  // Contact form submission
  app.post('/api/contact', async (req, res) => {
    if (!checkPublicFormRateLimit(req, 'contact', 10, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many messages sent. Please wait a few minutes and try again.' });
      return;
    }
    const { name, phone, email, subject, message } = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      subject?: string;
      message?: string;
    };
    if (!name?.trim() || !phone?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Please complete your name, phone number, and message.' });
      return;
    }
    if (!isValidPhone(phone.trim())) {
      res.status(400).json({ error: 'Please provide a valid phone number.' });
      return;
    }
    if (email?.trim() && !isValidEmail(email.trim())) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const db = getDb();
    const inquiry = {
      id: `inq-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim().slice(0, 120),
      phone: phone.trim().slice(0, 30),
      email: email?.trim() ? email.trim().slice(0, 254) : undefined,
      subject: (subject?.trim() || 'General Boutique Inquiry').slice(0, 160),
      message: message.trim().slice(0, 2000),
      createdAt: new Date().toISOString(),
    };
    db.contactInquiries.unshift(inquiry);
    saveDb(db);

    const waResult = await dispatchWhatsAppContactNotification(inquiry);
    res.status(201).json({
      inquiry,
      whatsappUrl: waResult.whatsappUrl,
      whatsappStatus: waResult.whatsappStatus,
    });
  });

  // Newsletter subscription
  app.post('/api/newsletter', (req, res) => {
    if (!checkPublicFormRateLimit(req, 'newsletter', 10, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many subscription attempts. Please try again later.' });
      return;
    }
    const { email } = req.body as { email?: string };
    if (!email || !isValidEmail(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const db = getDb();
    const normalized = email.trim().toLowerCase();
    const exists = db.newsletterSubscribers.some((s) => s.email === normalized);
    if (!exists) {
      db.newsletterSubscribers.unshift({
        id: `sub-${crypto.randomUUID().slice(0, 8)}`,
        email: normalized,
        subscribedAt: new Date().toISOString(),
      });
      saveDb(db);
    }
    res.status(201).json({ subscribed: true, email: normalized });
  });

  // ---------------- ADMIN AUTH & FULL CRUD API ----------------
  registerAdminRoutes(app);

  // Dynamic SEO Sitemap & Robots.txt
  app.get('/robots.txt', (req, res) => {
    const baseUrl = getSafeBaseUrl(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        'Disallow: /login',
        'Disallow: /sign-in',
        'Disallow: /sign-up',
        'Disallow: /sso-callback',
        'Disallow: /account',
        'Disallow: /checkout',
        'Disallow: /order-confirmation',
        'Disallow: /cart',
        'Disallow: /wishlist',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        '',
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const db = getDb();
    const baseUrl = getSafeBaseUrl(req);
    const staticRoutes = [
      '/',
      '/shop',
      '/jewellery',
      '/mens-collection',
      '/womens-collection',
      '/stone-art',
      '/about',
      '/contact',
      '/shipping-policy',
      '/return-policy',
      '/privacy-policy',
      '/terms',
    ];
    const urls = [
      ...staticRoutes.map(
        (route) =>
          `<url><loc>${escapeXml(`${baseUrl}${route}`)}</loc><changefreq>weekly</changefreq><priority>${
            route === '/' ? '1.0' : '0.8'
          }</priority></url>`
      ),
      ...db.products
        .filter(isProductPublic)
        .map(
          (p) =>
            `<url><loc>${escapeXml(`${baseUrl}/product/${encodeURIComponent(p.slug)}`)}</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>`
        ),
    ].join('\n');

    res
      .type('application/xml')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
      );
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  // Vite Dev Middleware or Static Production Build
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ash & Treasures server running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectExecution =
  !process.env.VERCEL &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  startServer();
}
