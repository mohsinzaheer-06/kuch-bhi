import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  appendOrderActivity,
  getDb,
  isProductPublic,
  recordActivityLog,
  recordStockMovement,
  saveDb,
} from './store.ts';
import {
  checkLoginRateLimit,
  claimOneTimeAdminAccount,
  clearLoginRateLimit,
  createAdminSession,
  createAdminUser,
  deleteAdminUser,
  destroyAdminSession,
  getAdminAuthStatus,
  getAdminSecuritySummary,
  listAdminUsers,
  recordFailedLoginAttempt,
  requireAdmin,
  requireAdminCsrf,
  requireRole,
  verifyAdminLogin,
  type AdminAuthedRequest,
} from './adminAuth.ts';
import { dispatchWhatsAppNotification } from './whatsapp.ts';
import {
  deleteLocalUploadByUrl,
  getUploadLimits,
  isCloudinaryConfigured,
  validateAndStoreMedia,
  type MediaKind,
} from './mediaStorage.ts';
import type {
  AdminRole,
  AvailabilityStatus,
  Category,
  DiscountCode,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductVariant,
  StoreContent,
} from '../src/types.ts';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const VALID_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
  'refunded',
]);

const VALID_PAYMENT_STATUSES: ReadonlySet<PaymentStatus> = new Set([
  'pending',
  'unpaid',
  'awaiting_verification',
  'paid',
  'failed',
  'refunded',
]);

const VALID_AVAILABILITY: ReadonlySet<AvailabilityStatus> = new Set([
  'active',
  'draft',
  'archived',
]);

function isSafeMediaUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeLinkUrl(url: unknown): url is string {
  return isSafeMediaUrl(url);
}

function sanitizeImageList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((i): i is string => isSafeMediaUrl(i)).map((i) => i.trim());
}

function sanitizeVariants(raw: unknown): ProductVariant[] {
  if (!Array.isArray(raw)) return [];
  const results: ProductVariant[] = [];
  for (const v of raw) {
    if (!v || typeof v !== 'object') continue;
    const obj = v as Partial<ProductVariant>;
    const label = String(obj.label || '').trim();
    if (!label) continue;
    results.push({
      id: obj.id && String(obj.id).trim() ? String(obj.id).trim() : `var-${crypto.randomUUID().slice(0, 6)}`,
      label,
      sku: obj.sku ? String(obj.sku).trim() : undefined,
      size: obj.size ? String(obj.size).trim() : undefined,
      color: obj.color ? String(obj.color).trim() : undefined,
      price:
        obj.price !== undefined && obj.price !== null && String(obj.price) !== '' && Number.isFinite(Number(obj.price))
          ? Math.max(0, Number(obj.price))
          : undefined,
      stock: Math.max(0, Math.floor(Number(obj.stock) || 0)),
    });
  }
  return results;
}

function normalizeProductPricing(
  regularPrice: number,
  salePrice?: number | null,
  originalPrice?: number | null
): { price: number; salePrice?: number; originalPrice?: number } {
  const cleanRegular = Math.max(1, Math.round(Number(regularPrice) || 0));
  const cleanSale =
    salePrice !== undefined && salePrice !== null && String(salePrice) !== '' && Number(salePrice) > 0
      ? Math.round(Number(salePrice))
      : undefined;

  if (cleanSale && cleanSale < cleanRegular) {
    return {
      price: cleanSale,
      salePrice: cleanSale,
      originalPrice: cleanRegular,
    };
  }
  const cleanOrig =
    originalPrice !== undefined && originalPrice !== null && Number(originalPrice) > cleanRegular
      ? Math.round(Number(originalPrice))
      : undefined;
  return {
    price: cleanRegular,
    salePrice: undefined,
    originalPrice: cleanOrig,
  };
}

function computeAnalytics(db: ReturnType<typeof getDb>) {
  const validOrders = db.orders.filter(
    (o) => o.status !== 'cancelled' && o.status !== 'refunded'
  );
  const totalSales = validOrders.reduce((s, o) => s + o.total, 0);
  const paidSales = db.orders
    .filter((o) => o.paymentStatus === 'paid' && o.status !== 'refunded')
    .reduce((s, o) => s + o.total, 0);
  const pendingOrders = db.orders.filter(
    (o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'processing'
  ).length;
  const completedOrders = db.orders.filter((o) => o.status === 'delivered').length;
  const averageOrderValue = validOrders.length > 0 ? Math.round(totalSales / validOrders.length) : 0;

  const activeProducts = db.products.filter((p) => (p.availabilityStatus || 'active') === 'active');
  const lowStockProducts = db.products.filter((p) => {
    const threshold = p.lowStockThreshold ?? 5;
    return p.stock > 0 && p.stock <= threshold && (p.availabilityStatus || 'active') !== 'archived';
  });
  const outOfStockProducts = db.products.filter(
    (p) => p.stock <= 0 && (p.availabilityStatus || 'active') !== 'archived'
  );

  const ordersByStatus: Record<string, number> = {};
  for (const o of db.orders) {
    ordersByStatus[o.status] = (ordersByStatus[o.status] || 0) + 1;
  }

  const revenueByPaymentMethod: Record<string, { count: number; total: number }> = {};
  for (const o of validOrders) {
    if (!revenueByPaymentMethod[o.paymentMethod]) {
      revenueByPaymentMethod[o.paymentMethod] = { count: 0, total: 0 };
    }
    revenueByPaymentMethod[o.paymentMethod].count += 1;
    revenueByPaymentMethod[o.paymentMethod].total += o.total;
  }

  const productSalesMap = new Map<string, { productId: string; name: string; units: number; revenue: number }>();
  for (const o of validOrders) {
    for (const item of o.items) {
      const existing = productSalesMap.get(item.productId) || {
        productId: item.productId,
        name: item.name,
        units: 0,
        revenue: 0,
      };
      existing.units += item.quantity;
      existing.revenue += item.lineTotal;
      productSalesMap.set(item.productId, existing);
    }
  }
  const topProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const categoryBreakdownMap = new Map<string, { category: string; productCount: number; stockUnits: number }>();
  for (const p of db.products) {
    if ((p.availabilityStatus || 'active') === 'archived') continue;
    const entry = categoryBreakdownMap.get(p.category) || {
      category: p.category,
      productCount: 0,
      stockUnits: 0,
    };
    entry.productCount += 1;
    entry.stockUnits += Math.max(0, p.stock);
    categoryBreakdownMap.set(p.category, entry);
  }
  const categoryBreakdown = Array.from(categoryBreakdownMap.values()).sort(
    (a, b) => b.productCount - a.productCount
  );

  // Unique customers count (registered users + distinct order emails/phones not registered)
  const customerCount = db.users.length;

  return {
    totalProducts: db.products.length,
    activeProducts: activeProducts.length,
    archivedProducts: db.products.filter((p) => p.availabilityStatus === 'archived').length,
    draftProducts: db.products.filter((p) => p.availabilityStatus === 'draft').length,
    totalOrders: db.orders.length,
    pendingOrders,
    completedOrders,
    totalCustomers: customerCount,
    lowStockCount: lowStockProducts.length,
    outOfStockCount: outOfStockProducts.length,
    totalSales,
    paidSales,
    averageOrderValue,
    ordersByStatus,
    revenueByPaymentMethod,
    topProducts,
    categoryBreakdown,
    lowStockProductIds: lowStockProducts.map((p) => p.id),
    outOfStockProductIds: outOfStockProducts.map((p) => p.id),
  };
}

function buildSafeCustomerSummary(db: ReturnType<typeof getDb>) {
  return db.users.map((u) => {
    const orders = db.orders.filter(
      (o) =>
        o.userId === u.id ||
        (o.customer.email && o.customer.email.toLowerCase() === u.email.toLowerCase()) ||
        (u.phone && o.customer.phone === u.phone)
    );
    const totalSpend = orders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
      .reduce((s, o) => s + o.total, 0);
    const lastOrderAt = orders[0]?.createdAt || null;
    return {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      marketingOptIn: Boolean(u.marketingOptIn),
      savedAddressesCount: u.savedAddresses.length,
      defaultCity: u.savedAddresses.find((a) => a.isDefault)?.city || u.savedAddresses[0]?.city || '—',
      ordersCount: orders.length,
      totalSpend,
      lastOrderAt,
      status: 'active' as const,
      createdAt: u.createdAt,
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        total: o.total,
        itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
        createdAt: o.createdAt,
      })),
    };
  });
}

function buildMediaLibrary(db: ReturnType<typeof getDb>) {
  type UsageRef = { type: 'product' | 'category' | 'content'; id: string; label: string; role: string };
  const map = new Map<string, { url: string; kind: 'image' | 'video'; usages: UsageRef[] }>();

  const track = (url: string | undefined, kind: 'image' | 'video', usage: UsageRef) => {
    if (!url || !url.trim()) return;
    const key = url.trim();
    const existing = map.get(key) || { url: key, kind, usages: [] };
    existing.usages.push(usage);
    map.set(key, existing);
  };

  for (const p of db.products) {
    for (const img of p.images || []) {
      track(img, 'image', { type: 'product', id: p.id, label: p.name, role: 'gallery' });
    }
    if (p.videoUrl) {
      track(p.videoUrl, 'video', { type: 'product', id: p.id, label: p.name, role: 'model_video' });
    }
    if (p.videoThumbnailUrl) {
      track(p.videoThumbnailUrl, 'image', {
        type: 'product',
        id: p.id,
        label: p.name,
        role: 'video_thumbnail',
      });
    }
  }

  for (const c of db.categories || []) {
    track(c.image, 'image', { type: 'category', id: c.id, label: c.name, role: 'category_image' });
  }

  if (db.storeContent?.hero) {
    track(db.storeContent.hero.desktopVideoUrl, 'video', {
      type: 'content',
      id: 'hero',
      label: 'Homepage Hero (Desktop)',
      role: 'hero_video',
    });
    track(db.storeContent.hero.mobileVideoUrl, 'video', {
      type: 'content',
      id: 'hero',
      label: 'Homepage Hero (Mobile)',
      role: 'hero_video',
    });
    track(db.storeContent.hero.posterImageUrl, 'image', {
      type: 'content',
      id: 'hero',
      label: 'Homepage Hero Poster',
      role: 'hero_poster',
    });
  }

  for (const gem of db.storeContent?.gemstoneCards || []) {
    track(gem.image, 'image', {
      type: 'content',
      id: gem.id,
      label: `Gemstone: ${gem.name}`,
      role: 'gemstone_card',
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'video' ? -1 : 1;
    return b.usages.length - a.usages.length;
  });
}

export function registerAdminRoutes(app: Express): void {
  const requireCatalogEditor = requireRole('super_admin', 'admin');
  const requireSuperAdmin = requireRole('super_admin');

  // ---------------- PUBLIC ADMIN AUTH STATUS & LOGIN ----------------
  app.get('/api/admin/auth/status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getAdminAuthStatus(req));
  });

  // One-time initial admin claim (automatically locked forever once claimed or env vars configured)
  app.post('/api/admin/auth/setup', requireAdminCsrf, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { email, password } = req.body as { email?: string; password?: string };
    const rate = checkLoginRateLimit(req, String(email || 'setup'));
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many attempts. Please wait ${rate.retryAfterSeconds} seconds before trying again.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Please provide both an email address and a strong password.' });
      return;
    }

    const result = claimOneTimeAdminAccount(req, email, password);
    if (!result.ok) {
      recordFailedLoginAttempt(req, email);
      res.status(result.status).json({ error: result.error });
      return;
    }

    clearLoginRateLimit(req, result.email);
    const session = createAdminSession(req, res, result.email, 'super_admin');
    res.status(201).json({
      authenticated: true,
      needsSetup: false,
      authMode: 'claimed',
      adminEmail: result.email,
      role: 'super_admin',
      sessionExpiresAt: session.expiresAt,
    });
  });

  app.post('/api/admin/auth/login', requireAdminCsrf, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();

    const rate = checkLoginRateLimit(req, cleanEmail);
    if (!rate.allowed) {
      const db = getDb();
      recordActivityLog(db, {
        action: 'login_rate_limited',
        category: 'auth',
        summary: `Login temporarily locked due to repeated failed attempts`,
        actor: cleanEmail || 'anonymous',
      });
      saveDb(db);
      res.status(429).json({
        error: `Too many failed sign-in attempts. Please wait ${rate.retryAfterSeconds} seconds and try again.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    if (!cleanEmail || !password || typeof password !== 'string') {
      res.status(400).json({ error: 'Please enter both your admin email and password.' });
      return;
    }

    const verify = verifyAdminLogin(cleanEmail, password);
    if (!verify.ok) {
      if (verify.mode === 'misconfigured') {
        res.status(503).json({
          error:
            verify.message ||
            'Administrator authentication is not properly configured on the server.',
        });
        return;
      }

      const retryAfterSeconds = recordFailedLoginAttempt(req, cleanEmail);
      const db = getDb();
      recordActivityLog(db, {
        action: 'login_failed',
        category: 'auth',
        summary:
          verify.mode === 'unconfigured'
            ? 'Login attempt rejected — initial admin account not configured'
            : 'Invalid admin credentials submitted',
        actor: cleanEmail || 'anonymous',
      });
      saveDb(db);

      if (verify.mode === 'unconfigured') {
        res.status(403).json({
          error: 'No administrator account is configured yet. Complete initial setup first.',
          needsSetup: true,
        });
        return;
      }

      if (retryAfterSeconds > 0) {
        res.status(429).json({
          error: `Too many failed sign-in attempts. Please wait ${retryAfterSeconds} seconds and try again.`,
          retryAfterSeconds,
        });
        return;
      }

      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    clearLoginRateLimit(req, verify.email);
    const session = createAdminSession(req, res, verify.email, verify.role);
    const db = getDb();
    recordActivityLog(db, {
      action: 'login_success',
      category: 'auth',
      targetType: 'session',
      targetId: session.id,
      summary: `Administrator signed in (${verify.email}, ${verify.role})`,
      actor: verify.email,
    });
    saveDb(db);

    res.json({
      authenticated: true,
      needsSetup: false,
      authMode: getAdminAuthStatus(req).authMode,
      adminEmail: verify.email,
      role: verify.role,
      sessionExpiresAt: session.expiresAt,
    });
  });

  app.post('/api/admin/auth/logout', requireAdminCsrf, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const removed = destroyAdminSession(req, res);
    if (removed) {
      const db = getDb();
      recordActivityLog(db, {
        action: 'logout',
        category: 'auth',
        targetType: 'session',
        targetId: removed.id,
        summary: `Administrator signed out (${removed.email})`,
        actor: removed.email,
      });
      saveDb(db);
    }
    res.json({ authenticated: false });
  });

  app.get('/api/admin/auth/session', requireAdmin, (req: AdminAuthedRequest, res: Response) => {
    res.json(getAdminAuthStatus(req));
  });

  // Legacy endpoint alias — explicitly disabled in favor of email + scrypt auth
  app.post('/api/admin/login', (_req: Request, res: Response) => {
    res.status(410).json({
      error: 'Legacy passcode login has been replaced. Please sign in at /admin/login with your email and password.',
    });
  });

  // ---------------- PROTECTED DASHBOARD OVERVIEW & ANALYTICS ----------------
  app.get('/api/admin/overview', requireAdmin, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const analytics = computeAnalytics(db);
    const recentProductUpdates = [...db.products]
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt))
      .slice(0, 6);

    res.json({
      adminEmail: req.adminEmail,
      adminRole: req.adminRole || 'staff',
      analytics,
      orders: db.orders,
      products: db.products,
      categories: [...(db.categories || [])].sort((a, b) => a.sortOrder - b.sortOrder),
      stockMovements: (db.stockMovements || []).slice(0, 200),
      storeContent: db.storeContent,
      discountCodes: db.discountCodes,
      settings: db.settings,
      customers: buildSafeCustomerSummary(db),
      mediaLibrary: buildMediaLibrary(db),
      whatsappLogs: db.whatsappLogs,
      returnRequests: db.returnRequests,
      contactInquiries: db.contactInquiries,
      newsletterSubscribers: db.newsletterSubscribers,
      activityLogs: (db.activityLogs || []).slice(0, 250),
      recentProductUpdates,
      envStatus: {
        whatsappCloudApiConfigured: Boolean(
          process.env.WHATSAPP_CLOUD_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
        ),
        whatsappPhoneNumberIdSet: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID),
        whatsappBusinessNumber:
          process.env.WHATSAPP_BUSINESS_NUMBER || db.settings.whatsappBusinessNumber,
        onlineGatewayConfigured: db.settings.onlineGatewayConfigured,
        maxVideoUploadMb: getUploadLimits().maxVideoMb,
        maxImageUploadMb: getUploadLimits().maxImageMb,
        mediaStorageProvider: isCloudinaryConfigured() ? 'cloudinary' : 'local',
        security: getAdminSecuritySummary(),
      },
    });
  });

  app.get('/api/admin/analytics', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    res.json(computeAnalytics(db));
  });

  // ---------------- PRODUCTS CRUD ----------------
  app.get('/api/admin/products', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    res.json({ products: db.products });
  });

  app.post('/api/admin/products', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const body = req.body as Partial<Product> & { regularPrice?: number };
    const name = String(body.name || '').trim();
    const category = String(body.category || '').trim();
    const gemstone = String(body.gemstone || '').trim();
    const rawRegularPrice = body.regularPrice ?? body.originalPrice ?? body.price;

    if (!name || !category || !gemstone || !rawRegularPrice || Number(rawRegularPrice) <= 0) {
      res.status(400).json({
        error: 'Product name, category, gemstone, and a positive regular price (PKR) are required.',
      });
      return;
    }

    const db = getDb();
    const baseSlug = slugify(body.slug || name) || `product-${Date.now()}`;
    const uniqueSlug = db.products.some((p) => p.slug === baseSlug)
      ? `${baseSlug}-${Date.now().toString().slice(-4)}`
      : baseSlug;

    const pricing = normalizeProductPricing(
      Number(rawRegularPrice),
      body.salePrice,
      body.originalPrice
    );

    const stock = Number.isFinite(Number(body.stock)) ? Math.max(0, Math.floor(Number(body.stock))) : 0;
    const lowStockThreshold = Number.isFinite(Number(body.lowStockThreshold))
      ? Math.max(0, Math.floor(Number(body.lowStockThreshold)))
      : 5;

    const cleanVideoUrl = isSafeMediaUrl(body.videoUrl) ? body.videoUrl.trim() : undefined;
    const cleanThumbUrl = isSafeMediaUrl(body.videoThumbnailUrl)
      ? body.videoThumbnailUrl.trim()
      : undefined;
    const safeImages = sanitizeImageList(body.images);
    const availabilityStatus: AvailabilityStatus =
      body.availabilityStatus && VALID_AVAILABILITY.has(body.availabilityStatus)
        ? body.availabilityStatus
        : 'active';

    const nowIso = new Date().toISOString();
    const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
    const sku =
      typeof body.sku === 'string' && body.sku.trim()
        ? body.sku.trim().toUpperCase()
        : `AT-${category.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X')}-${id.slice(-4).toUpperCase()}`;

    const newProduct: Product = {
      id,
      slug: uniqueSlug,
      sku,
      name,
      category,
      collection: body.collection || 'women',
      gemstone,
      price: pricing.price,
      salePrice: pricing.salePrice,
      originalPrice: pricing.originalPrice,
      rating: Number(body.rating) || 4.9,
      reviewCount: Number(body.reviewCount) || 1,
      images:
        safeImages.length > 0
          ? safeImages
          : ['/src/assets/images/product_jade_necklace_1794915707752.jpg'],
      videoUrl: cleanVideoUrl,
      videoThumbnailUrl: cleanVideoUrl ? cleanThumbUrl : undefined,
      videoType: cleanVideoUrl ? body.videoType || 'mp4' : undefined,
      videoAspectRatio: cleanVideoUrl ? body.videoAspectRatio || '9:16' : undefined,
      mediaOrder: Array.isArray(body.mediaOrder) ? body.mediaOrder : undefined,
      shortDescription: body.shortDescription?.trim() || `${gemstone} crafted piece`,
      description: body.description?.trim() || body.shortDescription?.trim() || '',
      sizes:
        Array.isArray(body.sizes) && body.sizes.length > 0
          ? body.sizes.map((s) => String(s).trim()).filter(Boolean)
          : ['Standard'],
      colors:
        Array.isArray(body.colors) && body.colors.length > 0
          ? body.colors.map((c) => String(c).trim()).filter(Boolean)
          : ['Natural'],
      variants: sanitizeVariants(body.variants),
      stock,
      lowStockThreshold,
      isBestseller: Boolean(body.isBestseller),
      featured: Boolean(body.featured ?? body.isBestseller),
      availabilityStatus,
      seoTitle: body.seoTitle?.trim() || undefined,
      seoDescription: body.seoDescription?.trim() || undefined,
      provenance: body.provenance || {
        origin: 'Authentic Natural Deposit',
        mohsHardness: '6.0 – 6.5 Mohs',
        treatment: 'Natural Untreated',
        craftNote: 'Hand-finished by Ash & Treasures artisans',
      },
      materialAndCare: body.materialAndCare || 'Wipe gently with a soft dry cloth after wear.',
      isDemoSample: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.products.unshift(newProduct);
    recordStockMovement(db, {
      productId: newProduct.id,
      productName: newProduct.name,
      sku: newProduct.sku || newProduct.id,
      type: 'initial',
      previousStock: 0,
      newStock: stock,
      reason: 'Initial stock on product creation',
      actor: req.adminEmail || 'admin',
    });
    recordActivityLog(db, {
      action: 'product_created',
      category: 'product',
      targetType: 'product',
      targetId: newProduct.id,
      summary: `Created product "${newProduct.name}" (${newProduct.sku}) at Rs. ${newProduct.price.toLocaleString('en-PK')}`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.status(201).json({ product: newProduct });
  });

  app.put('/api/admin/products/:id', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const existing = db.products[idx];
    const patch = req.body as Partial<Product> & { regularPrice?: number };

    const rawRegular =
      patch.regularPrice !== undefined
        ? Number(patch.regularPrice)
        : patch.originalPrice !== undefined
        ? Number(patch.originalPrice)
        : patch.price !== undefined
        ? Number(patch.price)
        : existing.originalPrice && existing.salePrice
        ? existing.originalPrice
        : existing.price;

    const pricing = normalizeProductPricing(
      rawRegular,
      patch.salePrice !== undefined ? patch.salePrice : existing.salePrice,
      patch.originalPrice !== undefined ? patch.originalPrice : existing.originalPrice
    );

    const nextVideoUrl =
      patch.videoUrl !== undefined
        ? isSafeMediaUrl(patch.videoUrl)
          ? patch.videoUrl.trim()
          : undefined
        : existing.videoUrl;

    const nextVideoThumb =
      nextVideoUrl === undefined
        ? undefined
        : patch.videoThumbnailUrl !== undefined
        ? isSafeMediaUrl(patch.videoThumbnailUrl)
          ? patch.videoThumbnailUrl.trim()
          : undefined
        : existing.videoThumbnailUrl;

    const nextImages =
      patch.images !== undefined
        ? sanitizeImageList(patch.images).length > 0
          ? sanitizeImageList(patch.images)
          : existing.images
        : existing.images;

    const nextStock =
      patch.stock !== undefined && Number.isFinite(Number(patch.stock))
        ? Math.max(0, Math.floor(Number(patch.stock)))
        : existing.stock;

    const nextAvailability: AvailabilityStatus =
      patch.availabilityStatus && VALID_AVAILABILITY.has(patch.availabilityStatus)
        ? patch.availabilityStatus
        : existing.availabilityStatus || 'active';

    const nextSlug =
      patch.slug && slugify(patch.slug) && slugify(patch.slug) !== existing.slug
        ? db.products.some((p) => p.id !== existing.id && p.slug === slugify(patch.slug!))
          ? `${slugify(patch.slug)}-${Date.now().toString().slice(-4)}`
          : slugify(patch.slug)
        : existing.slug;

    const updated: Product = {
      ...existing,
      id: existing.id,
      slug: nextSlug,
      sku: patch.sku !== undefined ? String(patch.sku).trim().toUpperCase().slice(0, 64) : existing.sku,
      name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 200) : existing.name,
      category:
        typeof patch.category === 'string' && patch.category.trim()
          ? patch.category.trim().slice(0, 100)
          : existing.category,
      collection:
        patch.collection && ['men', 'women', 'unisex', 'art'].includes(patch.collection)
          ? patch.collection
          : existing.collection,
      gemstone:
        typeof patch.gemstone === 'string' && patch.gemstone.trim()
          ? patch.gemstone.trim().slice(0, 100)
          : existing.gemstone,
      shortDescription:
        typeof patch.shortDescription === 'string'
          ? patch.shortDescription.trim().slice(0, 500)
          : existing.shortDescription,
      description:
        typeof patch.description === 'string'
          ? patch.description.trim().slice(0, 5000)
          : existing.description,
      images: nextImages,
      sizes:
        Array.isArray(patch.sizes) && patch.sizes.length > 0
          ? patch.sizes.map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 30)
          : existing.sizes,
      colors:
        Array.isArray(patch.colors) && patch.colors.length > 0
          ? patch.colors.map((c) => String(c).trim().slice(0, 80)).filter(Boolean).slice(0, 30)
          : existing.colors,
      provenance:
        patch.provenance && typeof patch.provenance === 'object'
          ? {
              origin: String(patch.provenance.origin ?? existing.provenance.origin).trim().slice(0, 200),
              mohsHardness: String(
                patch.provenance.mohsHardness ?? existing.provenance.mohsHardness
              ).trim().slice(0, 100),
              treatment: String(patch.provenance.treatment ?? existing.provenance.treatment).trim().slice(0, 200),
              craftNote: String(patch.provenance.craftNote ?? existing.provenance.craftNote).trim().slice(0, 500),
            }
          : existing.provenance,
      materialAndCare:
        typeof patch.materialAndCare === 'string'
          ? patch.materialAndCare.trim().slice(0, 2000)
          : existing.materialAndCare,
      price: pricing.price,
      salePrice: pricing.salePrice,
      originalPrice: pricing.originalPrice,
      stock: nextStock,
      lowStockThreshold:
        patch.lowStockThreshold !== undefined && Number.isFinite(Number(patch.lowStockThreshold))
          ? Math.max(0, Math.floor(Number(patch.lowStockThreshold)))
          : existing.lowStockThreshold ?? 5,
      availabilityStatus: nextAvailability,
      featured: patch.featured !== undefined ? Boolean(patch.featured) : existing.featured,
      isBestseller:
        patch.isBestseller !== undefined ? Boolean(patch.isBestseller) : existing.isBestseller,
      variants: patch.variants !== undefined ? sanitizeVariants(patch.variants) : existing.variants,
      videoUrl: nextVideoUrl,
      videoThumbnailUrl: nextVideoThumb,
      videoType: nextVideoUrl ? patch.videoType ?? existing.videoType ?? 'mp4' : undefined,
      videoAspectRatio: nextVideoUrl
        ? patch.videoAspectRatio ?? existing.videoAspectRatio ?? '9:16'
        : undefined,
      mediaOrder: Array.isArray(patch.mediaOrder)
        ? patch.mediaOrder.filter((m) => (nextVideoUrl ? true : m.type !== 'video'))
        : existing.mediaOrder,
      seoTitle: patch.seoTitle !== undefined ? String(patch.seoTitle).trim().slice(0, 200) || undefined : existing.seoTitle,
      seoDescription:
        patch.seoDescription !== undefined
          ? String(patch.seoDescription).trim().slice(0, 400) || undefined
          : existing.seoDescription,
      isDemoSample: false,
      updatedAt: new Date().toISOString(),
    };

    const priceChanged = existing.price !== updated.price;
    const stockChanged = existing.stock !== updated.stock;

    db.products[idx] = updated;

    if (stockChanged) {
      recordStockMovement(db, {
        productId: updated.id,
        productName: updated.name,
        sku: updated.sku || updated.id,
        type: 'admin_edit',
        previousStock: existing.stock,
        newStock: updated.stock,
        reason: 'Updated inside product editor',
        actor: req.adminEmail || 'admin',
      });
    }

    if (priceChanged) {
      recordActivityLog(db, {
        action: 'price_changed',
        category: 'product',
        targetType: 'product',
        targetId: updated.id,
        summary: `Changed price for "${updated.name}" from Rs. ${existing.price.toLocaleString('en-PK')} to Rs. ${updated.price.toLocaleString('en-PK')}`,
        actor: req.adminEmail || 'admin',
      });
    }

    recordActivityLog(db, {
      action: 'product_updated',
      category: 'product',
      targetType: 'product',
      targetId: updated.id,
      summary: `Updated product "${updated.name}" (${updated.sku})`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ product: updated });
  });

  app.patch('/api/admin/products/:id/status', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const { availabilityStatus } = req.body as { availabilityStatus?: AvailabilityStatus };
    if (!availabilityStatus || !VALID_AVAILABILITY.has(availabilityStatus)) {
      res.status(400).json({ error: 'Invalid availability status.' });
      return;
    }
    product.availabilityStatus = availabilityStatus;
    product.updatedAt = new Date().toISOString();
    recordActivityLog(db, {
      action: availabilityStatus === 'archived' ? 'product_archived' : 'product_status_changed',
      category: 'product',
      targetType: 'product',
      targetId: product.id,
      summary: `Set "${product.name}" status to ${availabilityStatus}`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ product });
  });

  app.delete('/api/admin/products/:id', requireAdmin, requireCatalogEditor, async (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const target = db.products.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const referencedOrders = db.orders.filter((o) =>
      o.items.some((i) => i.productId === target.id)
    ).length;

    db.products = db.products.filter((p) => p.id !== req.params.id);
    recordActivityLog(db, {
      action: 'product_deleted',
      category: 'product',
      targetType: 'product',
      targetId: target.id,
      summary:
        referencedOrders > 0
          ? `Deleted "${target.name}" (${referencedOrders} historical orders preserved via line-item snapshot)`
          : `Deleted "${target.name}"`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);

    const remainingUrls = new Set(
      db.products.flatMap((p) => [...p.images, p.videoUrl || '', p.videoThumbnailUrl || ''])
    );
    if (target.videoUrl && !remainingUrls.has(target.videoUrl)) {
      deleteLocalUploadByUrl(target.videoUrl).catch(() => undefined);
    }
    if (target.videoThumbnailUrl && !remainingUrls.has(target.videoThumbnailUrl)) {
      deleteLocalUploadByUrl(target.videoThumbnailUrl).catch(() => undefined);
    }

    res.json({ deleted: true, preservedOrderCount: referencedOrders });
  });

  // ---------------- CATEGORIES & COLLECTIONS CRUD ----------------
  app.get('/api/admin/categories', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const sorted = [...(db.categories || [])].sort((a, b) => a.sortOrder - b.sortOrder);
    res.json({ categories: sorted });
  });

  app.post('/api/admin/categories', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const { name, description, image, sortOrder, active } = req.body as Partial<Category>;
    if (!name?.trim()) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const db = getDb();
    if (!Array.isArray(db.categories)) db.categories = [];
    const baseSlug = slugify(name);
    const uniqueSlug = db.categories.some((c) => c.slug === baseSlug)
      ? `${baseSlug}-${Date.now().toString().slice(-4)}`
      : baseSlug;
    const nowIso = new Date().toISOString();
    const category: Category = {
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      slug: uniqueSlug,
      description: description?.trim() || '',
      image: isSafeMediaUrl(image)
        ? image.trim()
        : '/src/assets/images/product_jade_necklace_1794915707752.jpg',
      sortOrder: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : db.categories.length + 1,
      active: active !== false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.categories.push(category);
    recordActivityLog(db, {
      action: 'category_created',
      category: 'category',
      targetType: 'category',
      targetId: category.id,
      summary: `Created category "${category.name}"`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.status(201).json({ category });
  });

  app.put('/api/admin/categories/:id', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const cat = (db.categories || []).find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const patch = req.body as Partial<Category>;
    const prevName = cat.name;
    if (patch.name !== undefined && patch.name.trim()) cat.name = patch.name.trim().slice(0, 120);
    if (patch.description !== undefined) cat.description = patch.description.trim().slice(0, 1000);
    if (patch.image !== undefined && isSafeMediaUrl(patch.image)) cat.image = patch.image.trim();
    if (patch.sortOrder !== undefined && Number.isFinite(Number(patch.sortOrder))) {
      cat.sortOrder = Number(patch.sortOrder);
    }
    if (typeof patch.active === 'boolean') cat.active = patch.active;
    if (typeof patch.archived === 'boolean') {
      cat.archived = patch.archived;
      if (patch.archived) cat.active = false;
    }
    cat.updatedAt = new Date().toISOString();

    recordActivityLog(db, {
      action: patch.archived ? 'category_archived' : 'category_updated',
      category: 'category',
      targetType: 'category',
      targetId: cat.id,
      summary: `Updated category "${prevName}"${cat.name !== prevName ? ` → "${cat.name}"` : ''}`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ category: cat });
  });

  app.delete('/api/admin/categories/:id', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const target = (db.categories || []).find((c) => c.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    db.categories = db.categories.filter((c) => c.id !== req.params.id);
    recordActivityLog(db, {
      action: 'category_deleted',
      category: 'category',
      targetType: 'category',
      targetId: target.id,
      summary: `Deleted category "${target.name}"`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ deleted: true });
  });

  // ---------------- MEDIA LIBRARY & UPLOADS ----------------
  app.get('/api/admin/media', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    res.json({
      media: buildMediaLibrary(db),
      storageProvider: isCloudinaryConfigured() ? 'cloudinary' : 'local',
      limits: getUploadLimits(),
    });
  });

  app.post('/api/admin/upload', requireAdmin, requireCatalogEditor, async (req: AdminAuthedRequest, res: Response) => {
    const { filename, dataUrl } = req.body as { filename?: string; dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'No image data provided.' });
      return;
    }
    const match = /^data:image\/(png|jpe?g|webp);base64,(.+)$/i.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Unsupported image format. Use PNG, JPG, or WebP.' });
      return;
    }
    try {
      const buffer = Buffer.from(match[2], 'base64');
      const stored = await validateAndStoreMedia({
        buffer,
        filename: filename || `gemstone.${match[1]}`,
        declaredMime: `image/${match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase()}`,
        kind: 'image',
      });
      const db = getDb();
      recordActivityLog(db, {
        action: 'media_uploaded',
        category: 'media',
        targetType: 'image',
        targetId: stored.url,
        summary: `Uploaded image (${Math.round(stored.bytes / 1024)} KB)`,
        actor: req.adminEmail || 'admin',
      });
      saveDb(db);
      res.status(201).json(stored);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
    }
  });

  app.post('/api/admin/upload-media', requireAdmin, requireCatalogEditor, async (req: AdminAuthedRequest, res: Response) => {
    const rawKind = String(req.headers['x-media-kind'] || req.query.kind || '').toLowerCase();
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const kind: MediaKind =
      rawKind === 'video' || contentType.startsWith('video/') ? 'video' : 'image';

    const limits = getUploadLimits();
    const maxBytes = kind === 'video' ? limits.maxVideoBytes : limits.maxImageBytes;
    const maxMb = kind === 'video' ? limits.maxVideoMb : limits.maxImageMb;

    const declaredLength = Number(req.headers['content-length'] || 0);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      res.status(413).json({
        error: `File exceeds maximum allowed size of ${maxMb} MB.`,
      });
      return;
    }

    const rawHeaderFilename = String(req.headers['x-file-name'] || '');
    let decodedFilename = rawHeaderFilename;
    try {
      decodedFilename = decodeURIComponent(rawHeaderFilename);
    } catch {
      // keep raw
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let abortedForSize = false;

    await new Promise<void>((resolve) => {
      req.on('data', (chunk: Buffer) => {
        if (abortedForSize) return;
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          abortedForSize = true;
          chunks.length = 0;
          resolve();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => resolve());
      req.on('error', () => resolve());
    });

    if (abortedForSize) {
      res.status(413).json({
        error: `File exceeds maximum allowed size of ${maxMb} MB.`,
      });
      return;
    }

    try {
      const buffer = Buffer.concat(chunks);
      const stored = await validateAndStoreMedia({
        buffer,
        filename: decodedFilename || (kind === 'video' ? 'model-video.mp4' : 'gemstone-photo.jpg'),
        declaredMime: contentType,
        kind,
      });
      const db = getDb();
      recordActivityLog(db, {
        action: kind === 'video' ? 'video_uploaded' : 'image_uploaded',
        category: 'media',
        targetType: kind,
        targetId: stored.url,
        summary: `Uploaded ${kind} (${Math.round(stored.bytes / 1024)} KB)`,
        actor: req.adminEmail || 'admin',
      });
      saveDb(db);
      res.status(201).json(stored);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Media upload failed.' });
    }
  });

  app.delete('/api/admin/upload-media', requireAdmin, requireCatalogEditor, async (req: AdminAuthedRequest, res: Response) => {
    const { url } = req.body as { url?: string };
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'Media URL is required.' });
      return;
    }
    try {
      const deleted = await deleteLocalUploadByUrl(url);
      const db = getDb();
      recordActivityLog(db, {
        action: 'media_deleted',
        category: 'media',
        targetType: 'file',
        targetId: url,
        summary: deleted ? `Deleted uploaded file ${url}` : `Removed media reference ${url}`,
        actor: req.adminEmail || 'admin',
      });
      saveDb(db);
      res.json({ deleted });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not delete media.' });
    }
  });

  // ---------------- INVENTORY MANAGEMENT ----------------
  app.get('/api/admin/inventory', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    res.json({
      products: db.products.map((p) => ({
        id: p.id,
        sku: p.sku || p.id,
        name: p.name,
        category: p.category,
        image: p.images[0] || '',
        stock: p.stock,
        lowStockThreshold: p.lowStockThreshold ?? 5,
        availabilityStatus: p.availabilityStatus || 'active',
        price: p.price,
      })),
      movements: (db.stockMovements || []).slice(0, 300),
    });
  });

  app.post('/api/admin/inventory/:id/adjust', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const { mode, quantity, reason } = req.body as {
      mode?: 'set' | 'add' | 'subtract';
      quantity?: number;
      reason?: string;
    };
    const numericQty = Math.floor(Number(quantity));
    if (!Number.isFinite(numericQty) || numericQty < 0) {
      res.status(400).json({ error: 'Please enter a valid non-negative quantity.' });
      return;
    }
    const previousStock = product.stock;
    let newStock = previousStock;
    if (mode === 'add') newStock = previousStock + numericQty;
    else if (mode === 'subtract') newStock = Math.max(0, previousStock - numericQty);
    else newStock = numericQty;

    product.stock = newStock;
    product.updatedAt = new Date().toISOString();

    const cleanReason = String(reason || '').trim() || 'Manual inventory adjustment';
    const movement = recordStockMovement(db, {
      productId: product.id,
      productName: product.name,
      sku: product.sku || product.id,
      type: 'manual_adjustment',
      previousStock,
      newStock,
      reason: cleanReason,
      actor: req.adminEmail || 'admin',
    });

    recordActivityLog(db, {
      action: 'inventory_adjusted',
      category: 'inventory',
      targetType: 'product',
      targetId: product.id,
      summary: `Adjusted stock for "${product.name}": ${previousStock} → ${newStock} (${cleanReason})`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ product, movement });
  });

  app.patch('/api/admin/inventory/:id/threshold', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const threshold = Math.floor(Number(req.body?.lowStockThreshold));
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1000) {
      res.status(400).json({ error: 'Threshold must be between 0 and 1,000.' });
      return;
    }
    product.lowStockThreshold = threshold;
    product.updatedAt = new Date().toISOString();
    recordActivityLog(db, {
      action: 'low_stock_threshold_updated',
      category: 'inventory',
      targetType: 'product',
      targetId: product.id,
      summary: `Updated low-stock alert threshold for "${product.name}" to ${threshold}`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ product });
  });

  // ---------------- ORDERS CRUD ----------------
  app.get('/api/admin/orders', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    res.json({ orders: db.orders });
  });

  app.get('/api/admin/orders/:id', requireAdmin, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order });
  });

  app.patch('/api/admin/orders/:id', requireAdmin, (req: AdminAuthedRequest, res: Response) => {
    const { status, paymentStatus, internalNotes, paymentReference } = req.body as {
      status?: OrderStatus;
      paymentStatus?: PaymentStatus;
      internalNotes?: string;
      paymentReference?: string;
    };
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const changes: string[] = [];

    if (paymentStatus !== undefined) {
      if (!VALID_PAYMENT_STATUSES.has(paymentStatus)) {
        res.status(400).json({ error: 'Invalid payment status.' });
        return;
      }
      // Strictly forbid manually marking unverified online gateway payments as paid
      if (order.paymentMethod === 'online_gateway' && paymentStatus === 'paid' && order.paymentStatus !== 'paid') {
        res.status(403).json({
          error:
            'Online gateway payments can only be marked Paid via verified payment provider webhook confirmation.',
        });
        return;
      }
      if (paymentStatus !== order.paymentStatus) {
        const prev = order.paymentStatus;
        order.paymentStatus = paymentStatus;
        changes.push(`payment ${prev} → ${paymentStatus}`);
        appendOrderActivity(
          order,
          req.adminEmail || 'admin',
          `Payment status updated from ${prev.replace(/_/g, ' ')} to ${paymentStatus.replace(/_/g, ' ')}`
        );
      }
    }

    if (status !== undefined) {
      if (!VALID_ORDER_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid order status.' });
        return;
      }
      if (status !== order.status) {
        const prev = order.status;
        order.status = status;
        changes.push(`status ${prev} → ${status}`);
        appendOrderActivity(
          order,
          req.adminEmail || 'admin',
          `Order status updated from ${prev} to ${status}`
        );

        // Restock once automatically if transitioning into cancelled/returned
        if ((status === 'cancelled' || status === 'returned') && !order.restockedOnCancel) {
          for (const item of order.items) {
            const prod = db.products.find((p) => p.id === item.productId);
            if (prod) {
              const previousStock = prod.stock;
              prod.stock += item.quantity;
              prod.updatedAt = new Date().toISOString();
              recordStockMovement(db, {
                productId: prod.id,
                productName: prod.name,
                sku: prod.sku || prod.id,
                type: 'return_restock',
                previousStock,
                newStock: prod.stock,
                reason: `Restocked from order ${order.orderNumber} (${status})`,
                referenceId: order.orderNumber,
                actor: req.adminEmail || 'admin',
              });
            }
          }
          order.restockedOnCancel = true;
        }
      }
    }

    if (internalNotes !== undefined && internalNotes !== order.internalNotes) {
      order.internalNotes = String(internalNotes).slice(0, 2000);
      changes.push('internal note updated');
      appendOrderActivity(order, req.adminEmail || 'admin', 'Updated internal order note');
    }

    if (paymentReference !== undefined && paymentReference !== order.paymentReference) {
      order.paymentReference = String(paymentReference).trim() || undefined;
      changes.push('payment reference updated');
      appendOrderActivity(
        order,
        req.adminEmail || 'admin',
        'Updated payment reference'
      );
    }

    order.updatedAt = new Date().toISOString();
    if (changes.length > 0) {
      recordActivityLog(db, {
        action: 'order_updated',
        category: 'order',
        targetType: 'order',
        targetId: order.orderNumber,
        summary: `Order ${order.orderNumber}: ${changes.join(', ')}`,
        actor: req.adminEmail || 'admin',
      });
    }
    saveDb(db);
    res.json({ order });
  });

  app.post('/api/admin/whatsapp-logs/:id/retry', requireAdmin, async (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const log = db.whatsappLogs.find((l) => l.id === req.params.id);
    if (!log) {
      res.status(404).json({ error: 'Notification log not found.' });
      return;
    }
    const order = db.orders.find((o) => o.id === log.orderId);
    if (!order) {
      res.status(404).json({ error: 'Associated order not found.' });
      return;
    }
    const updatedLog = await dispatchWhatsAppNotification(order, log.id);
    res.json({ log: updatedLog });
  });

  app.post('/api/admin/orders/:id/resend-whatsapp', requireAdmin, async (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const log = await dispatchWhatsAppNotification(order);
    res.json({ log });
  });

  // ---------------- CUSTOMERS ----------------
  app.get('/api/admin/customers', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    res.json({ customers: buildSafeCustomerSummary(db) });
  });

  // ---------------- HOMEPAGE & STORE CONTENT MANAGEMENT ----------------
  app.get('/api/admin/content', requireAdmin, (_req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    res.json({ storeContent: db.storeContent });
  });

  app.put('/api/admin/content', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const patch = req.body as Partial<StoreContent>;
    const current = db.storeContent;

    const cleanAnnouncements = Array.isArray(patch.announcements)
      ? patch.announcements.map((a) => String(a).trim()).filter(Boolean).slice(0, 10)
      : current.announcements;

    const cleanHero = patch.hero
      ? {
          eyebrow: String(patch.hero.eyebrow ?? current.hero.eyebrow).trim(),
          headline: String(patch.hero.headline ?? current.hero.headline).trim() || current.hero.headline,
          description: String(patch.hero.description ?? current.hero.description).trim(),
          ctaLabel: String(patch.hero.ctaLabel ?? current.hero.ctaLabel).trim() || current.hero.ctaLabel,
          ctaLink: isSafeLinkUrl(patch.hero.ctaLink)
            ? patch.hero.ctaLink.trim()
            : current.hero.ctaLink || '/shop',
          desktopVideoUrl: isSafeMediaUrl(patch.hero.desktopVideoUrl)
            ? patch.hero.desktopVideoUrl.trim()
            : current.hero.desktopVideoUrl,
          mobileVideoUrl: isSafeMediaUrl(patch.hero.mobileVideoUrl)
            ? patch.hero.mobileVideoUrl.trim()
            : current.hero.mobileVideoUrl,
          posterImageUrl: isSafeMediaUrl(patch.hero.posterImageUrl)
            ? patch.hero.posterImageUrl.trim()
            : current.hero.posterImageUrl,
        }
      : current.hero;

    const cleanPromo = patch.promotionalBanner
      ? {
          enabled: Boolean(patch.promotionalBanner.enabled),
          label: String(patch.promotionalBanner.label ?? current.promotionalBanner.label).trim(),
          headline: String(patch.promotionalBanner.headline ?? current.promotionalBanner.headline).trim(),
          description: String(
            patch.promotionalBanner.description ?? current.promotionalBanner.description
          ).trim(),
          ctaLabel: String(patch.promotionalBanner.ctaLabel ?? current.promotionalBanner.ctaLabel).trim(),
          ctaLink: isSafeLinkUrl(patch.promotionalBanner.ctaLink)
            ? patch.promotionalBanner.ctaLink.trim()
            : current.promotionalBanner.ctaLink || '/shop',
        }
      : current.promotionalBanner;

    db.storeContent = {
      announcements: cleanAnnouncements.length > 0 ? cleanAnnouncements : current.announcements,
      hero: cleanHero,
      promotionalBanner: cleanPromo,
      featuredProductIds: Array.isArray(patch.featuredProductIds)
        ? patch.featuredProductIds.map(String)
        : current.featuredProductIds,
      featuredCollectionSlugs: Array.isArray(patch.featuredCollectionSlugs)
        ? patch.featuredCollectionSlugs
        : current.featuredCollectionSlugs,
      gemstoneCards: Array.isArray(patch.gemstoneCards)
        ? patch.gemstoneCards
        : current.gemstoneCards,
      shippingPolicySummary:
        patch.shippingPolicySummary !== undefined
          ? String(patch.shippingPolicySummary).trim()
          : current.shippingPolicySummary,
      returnPolicySummary:
        patch.returnPolicySummary !== undefined
          ? String(patch.returnPolicySummary).trim()
          : current.returnPolicySummary,
      updatedAt: new Date().toISOString(),
    };

    recordActivityLog(db, {
      action: 'store_content_updated',
      category: 'content',
      targetType: 'store_content',
      targetId: 'homepage',
      summary: 'Updated homepage & storefront content',
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ storeContent: db.storeContent });
  });

  // ---------------- PROMOTIONS / COUPONS CRUD ----------------
  app.post('/api/admin/coupons', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const { code, type, value, minOrderAmount, description } = req.body as Partial<DiscountCode>;
    if (!code?.trim() || !value || Number(value) <= 0) {
      res.status(400).json({ error: 'Coupon code and a positive value are required.' });
      return;
    }
    const db = getDb();
    const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!normalized) {
      res.status(400).json({ error: 'Coupon code must contain letters or numbers.' });
      return;
    }
    if (db.discountCodes.some((c) => c.code === normalized)) {
      res.status(409).json({ error: 'This discount code already exists.' });
      return;
    }
    const coupon: DiscountCode = {
      id: `disc-${crypto.randomUUID().slice(0, 8)}`,
      code: normalized,
      type: type === 'fixed' ? 'fixed' : 'percentage',
      value: type === 'percentage' ? Math.min(100, Number(value)) : Number(value),
      minOrderAmount: Math.max(0, Number(minOrderAmount) || 0),
      active: true,
      usageCount: 0,
      description: description?.trim() || `${normalized} Store Offer`,
    };
    db.discountCodes.unshift(coupon);
    recordActivityLog(db, {
      action: 'coupon_created',
      category: 'promotion',
      targetType: 'coupon',
      targetId: coupon.code,
      summary: `Created discount code ${coupon.code}`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.status(201).json({ coupon });
  });

  app.patch('/api/admin/coupons/:id', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const coupon = db.discountCodes.find((c) => c.id === req.params.id);
    if (!coupon) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    const { active, value, minOrderAmount, description } = req.body as Partial<DiscountCode>;
    if (typeof active === 'boolean') coupon.active = active;
    if (value !== undefined && Number(value) > 0) {
      coupon.value = coupon.type === 'percentage' ? Math.min(100, Number(value)) : Number(value);
    }
    if (minOrderAmount !== undefined) coupon.minOrderAmount = Math.max(0, Number(minOrderAmount) || 0);
    if (description !== undefined) coupon.description = description.trim();
    recordActivityLog(db, {
      action: 'coupon_updated',
      category: 'promotion',
      targetType: 'coupon',
      targetId: coupon.code,
      summary: `Updated discount code ${coupon.code} (${coupon.active ? 'active' : 'paused'})`,
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ coupon });
  });

  app.delete('/api/admin/coupons/:id', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const target = db.discountCodes.find((c) => c.id === req.params.id);
    db.discountCodes = db.discountCodes.filter((c) => c.id !== req.params.id);
    if (target) {
      recordActivityLog(db, {
        action: 'coupon_deleted',
        category: 'promotion',
        targetType: 'coupon',
        targetId: target.code,
        summary: `Deleted discount code ${target.code}`,
        actor: req.adminEmail || 'admin',
      });
    }
    saveDb(db);
    res.json({ deleted: true });
  });

  // ---------------- STORE SETTINGS & RETURNS ----------------
  app.put('/api/admin/settings', requireAdmin, requireCatalogEditor, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const patch = req.body as Record<string, unknown>;
    db.settings = {
      ...db.settings,
      ...(patch.brandName !== undefined ? { brandName: String(patch.brandName).trim() } : {}),
      ...(patch.whatsappBusinessNumber !== undefined
        ? { whatsappBusinessNumber: String(patch.whatsappBusinessNumber).trim() }
        : {}),
      ...(patch.supportEmail !== undefined ? { supportEmail: String(patch.supportEmail).trim() } : {}),
      ...(patch.supportPhoneDisplay !== undefined
        ? { supportPhoneDisplay: String(patch.supportPhoneDisplay).trim() }
        : {}),
      ...(patch.instagramHandle !== undefined
        ? { instagramHandle: String(patch.instagramHandle).trim() }
        : {}),
      ...(patch.facebookHandle !== undefined
        ? { facebookHandle: String(patch.facebookHandle).trim() }
        : {}),
      ...(patch.atelierAddress !== undefined
        ? { atelierAddress: String(patch.atelierAddress).trim() }
        : {}),
      ...(patch.estimatedDeliveryText !== undefined
        ? { estimatedDeliveryText: String(patch.estimatedDeliveryText).trim() }
        : {}),
      ...(patch.bankTransferInstructions !== undefined
        ? { bankTransferInstructions: String(patch.bankTransferInstructions).trim() }
        : {}),
      ...(patch.jazzCashInstructions !== undefined
        ? { jazzCashInstructions: String(patch.jazzCashInstructions).trim() }
        : {}),
      ...(patch.easypaisaInstructions !== undefined
        ? { easypaisaInstructions: String(patch.easypaisaInstructions).trim() }
        : {}),
      ...(Array.isArray(patch.enabledPaymentMethods)
        ? { enabledPaymentMethods: patch.enabledPaymentMethods }
        : {}),
      freeShippingThreshold:
        patch.freeShippingThreshold !== undefined
          ? Math.max(0, Number(patch.freeShippingThreshold) || 0)
          : db.settings.freeShippingThreshold,
      shippingFee:
        patch.shippingFee !== undefined
          ? Math.max(0, Number(patch.shippingFee) || 0)
          : db.settings.shippingFee,
      returnWindowDays:
        patch.returnWindowDays !== undefined
          ? Math.max(1, Number(patch.returnWindowDays) || 14)
          : db.settings.returnWindowDays,
      onlineGatewayConfigured: Boolean(
        process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET && process.env.PAYMENT_GATEWAY_PROVIDER
      ),
    };
    recordActivityLog(db, {
      action: 'settings_updated',
      category: 'settings',
      targetType: 'settings',
      targetId: 'store',
      summary: 'Updated store configuration & delivery settings',
      actor: req.adminEmail || 'admin',
    });
    saveDb(db);
    res.json({ settings: db.settings });
  });

  app.patch('/api/admin/returns/:id', requireAdmin, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const ret = db.returnRequests.find((r) => r.id === req.params.id);
    if (!ret) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }
    const { status } = req.body as { status?: 'pending' | 'approved' | 'completed' | 'rejected' };
    if (status) {
      ret.status = status;
      recordActivityLog(db, {
        action: 'return_status_updated',
        category: 'order',
        targetType: 'return_request',
        targetId: ret.orderNumber,
        summary: `Updated return request for ${ret.orderNumber} to ${status}`,
        actor: req.adminEmail || 'admin',
      });
    }
    saveDb(db);
    res.json({ returnRequest: ret });
  });

  // ---------------- ACTIVITY LOGS ----------------
  app.get('/api/admin/activity-logs', requireAdmin, (req: AdminAuthedRequest, res: Response) => {
    const db = getDb();
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    let logs = db.activityLogs || [];
    if (category && category !== 'all') {
      logs = logs.filter((l) => l.category === category);
    }
    if (q) {
      logs = logs.filter(
        (l) =>
          l.summary.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.actor.toLowerCase().includes(q) ||
          (l.targetId && l.targetId.toLowerCase().includes(q))
      );
    }
    res.json({ logs: logs.slice(0, 300), total: logs.length });
  });

  // ---------------- ADMINISTRATOR ACCOUNTS (SUPER ADMIN ONLY) ----------------
  app.get('/api/admin/admins', requireAdmin, requireSuperAdmin, (_req: AdminAuthedRequest, res: Response) => {
    res.json({ admins: listAdminUsers() });
  });

  app.post('/api/admin/admins', requireAdmin, requireSuperAdmin, (req: AdminAuthedRequest, res: Response) => {
    const { email, name, role, password } = req.body as {
      email?: string;
      name?: string;
      role?: AdminRole;
      password?: string;
    };
    if (!email?.trim() || !password || !role) {
      res.status(400).json({ error: 'Email, role, and password are required.' });
      return;
    }
    const result = createAdminUser({
      email,
      name: name || '',
      role,
      password,
      actor: req.adminEmail || 'super_admin',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ admin: result.user });
  });

  app.delete('/api/admin/admins/:id', requireAdmin, requireSuperAdmin, (req: AdminAuthedRequest, res: Response) => {
    const result = deleteAdminUser(req.params.id, req.adminEmail || 'super_admin');
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ deleted: true });
  });

  // Prevent unused import lint warning on helper
  void isProductPublic;
}
