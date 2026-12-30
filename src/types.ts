export type ProductCategory =
  | 'Gemstone Necklaces'
  | 'Bracelets'
  | 'Pendants'
  | 'Beads'
  | 'Earrings'
  | "Men's Bracelets"
  | "Men's Rings"
  | 'Gua Sha Stones'
  | 'Stone Art';

export type CollectionGroup = 'women' | 'men' | 'stone-art' | 'unisex';

export type GemstoneType =
  | 'Lapis Lazuli'
  | 'Jasper'
  | 'Green Jasper'
  | 'Red Jasper'
  | 'Turkish Blue Chalcedony'
  | 'K2 Jasper'
  | 'Kunzite'
  | 'Nephrite Jade';

export interface ProductProvenance {
  origin: string;
  mohsHardness: string;
  treatment: string;
  craftNote: string;
}

export interface ProductUsageAndMeaning {
  howToUse: string;
  symbolismMeaning: string;
  placementOrStyling: string;
}

export type ProductVideoAspectRatio = '9:16' | '16:9' | '4:5' | '1:1' | '3:4';

export interface ProductMediaItem {
  type: 'image' | 'video';
  url: string;
}

export interface ProductVariant {
  id: string;
  label: string;
  sku?: string;
  size?: string;
  color?: string;
  price?: number;
  stock: number;
}

export type AvailabilityStatus = 'active' | 'draft' | 'archived';

export interface Product {
  id: string;
  slug: string;
  sku?: string;
  name: string;
  category: ProductCategory | string;
  collection: CollectionGroup;
  gemstone: GemstoneType | string;
  price: number;
  salePrice?: number;
  originalPrice?: number;
  rating: number;
  reviewCount: number;
  images: string[];
  videoUrl?: string;
  videoThumbnailUrl?: string;
  videoType?: string;
  videoAspectRatio?: ProductVideoAspectRatio;
  mediaOrder?: ProductMediaItem[];
  shortDescription: string;
  description: string;
  sizes: string[];
  sizeGuide?: string;
  colors: string[];
  variants?: ProductVariant[];
  stock: number;
  lowStockThreshold?: number;
  isBestseller: boolean;
  featured?: boolean;
  availabilityStatus?: AvailabilityStatus;
  seoTitle?: string;
  seoDescription?: string;
  provenance: ProductProvenance;
  usageAndMeaning?: ProductUsageAndMeaning;
  materialAndCare: string;
  isDemoSample?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  sortOrder: number;
  active: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  image: string;
  gemstone: string;
  price: number;
  originalPrice?: number;
  quantity: number;
  selectedSize: string;
  selectedColor: string;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned'
  | 'refunded';

export type PaymentMethod =
  | 'cod'
  | 'bank_transfer'
  | 'jazzcash'
  | 'easypaisa'
  | 'online_gateway';

export type PaymentStatus =
  | 'pending'
  | 'unpaid'
  | 'awaiting_verification'
  | 'paid'
  | 'failed'
  | 'refunded';

export interface OrderActivityEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  note?: string;
}

export interface OrderItem {
  productId: string;
  sku?: string;
  name: string;
  slug: string;
  gemstone: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  selectedSize: string;
  selectedColor: string;
  image: string;
}

export interface CustomerInfo {
  fullName: string;
  phone: string;
  whatsapp: string;
  email?: string;
  address: string;
  city: string;
  province: string;
  postalCode?: string;
  orderNotes?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId?: string;
  idempotencyKey?: string;
  customer: CustomerInfo;
  items: OrderItem[];
  subtotal: number;
  discountCode?: string;
  discountAmount: number;
  shippingFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  status: OrderStatus;
  internalNotes?: string;
  activityHistory?: OrderActivityEntry[];
  restockedOnCancel?: boolean;
  whatsappNotificationStatus: 'sent' | 'failed' | 'unconfigured' | 'pending';
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType =
  | 'initial'
  | 'order_deduction'
  | 'manual_adjustment'
  | 'return_restock'
  | 'admin_edit';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: StockMovementType;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  referenceId?: string;
  actor: string;
  createdAt: string;
}

export interface GemstoneShowcaseCard {
  id: string;
  name: string;
  origin: string;
  hardness: string;
  description: string;
  image: string;
}

export interface StoreHeroContent {
  eyebrow: string;
  headline: string;
  description: string;
  ctaLabel: string;
  ctaLink: string;
  desktopVideoUrl: string;
  mobileVideoUrl: string;
  posterImageUrl: string;
}

export interface PromotionalBannerContent {
  enabled: boolean;
  label: string;
  headline: string;
  description: string;
  ctaLabel: string;
  ctaLink: string;
}

export interface StoreContent {
  announcements: string[];
  hero: StoreHeroContent;
  promotionalBanner: PromotionalBannerContent;
  featuredProductIds: string[];
  featuredCollectionSlugs: CollectionGroup[];
  gemstoneCards: GemstoneShowcaseCard[];
  shippingPolicySummary: string;
  returnPolicySummary: string;
  updatedAt: string;
}

export interface AdminActivityLog {
  id: string;
  action: string;
  category:
    | 'auth'
    | 'product'
    | 'category'
    | 'media'
    | 'inventory'
    | 'order'
    | 'content'
    | 'promotion'
    | 'settings';
  targetType?: string;
  targetId?: string;
  summary: string;
  actor: string;
  timestamp: string;
}

export type AdminRole = 'super_admin' | 'admin' | 'staff';

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  source: 'env' | 'database';
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuthStatus {
  authenticated: boolean;
  needsSetup: boolean;
  authMode: 'env' | 'claimed' | 'unconfigured';
  adminEmail?: string;
  role?: AdminRole;
  sessionExpiresAt?: string;
  configError?: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  whatsapp: string;
  address: string;
  city: string;
  province: string;
  postalCode?: string;
  isDefault: boolean;
}

export interface SavedPaymentMethod {
  id: string;
  method: Exclude<PaymentMethod, 'online_gateway'>;
  label: string;
  accountName?: string;
  accountIdentifier?: string;
  isDefault: boolean;
}

export interface UserAccount {
  id: string;
  clerkUserId?: string;
  authProvider?: 'clerk' | 'local';
  imageUrl?: string;
  fullName: string;
  email: string;
  phone: string;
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

export interface DiscountCode {
  id: string;
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderAmount: number;
  active: boolean;
  usageCount: number;
  description: string;
}

export interface StoreSettings {
  brandName: string;
  whatsappBusinessNumber: string;
  supportEmail: string;
  supportPhoneDisplay: string;
  instagramHandle: string;
  facebookHandle: string;
  atelierAddress: string;
  freeShippingThreshold: number;
  shippingFee: number;
  estimatedDeliveryText: string;
  returnWindowDays: number;
  enabledPaymentMethods: PaymentMethod[];
  bankTransferInstructions: string;
  jazzCashInstructions: string;
  easypaisaInstructions: string;
  onlineGatewayConfigured: boolean;
  onlineGatewayProvider: string;
}

export interface WhatsAppLog {
  id: string;
  orderId: string;
  orderNumber: string;
  recipientNumber: string;
  messageBody: string;
  status: 'sent' | 'failed' | 'unconfigured';
  httpStatus?: number;
  providerMessageId?: string;
  errorMessage?: string;
  attempts: number;
  createdAt: string;
  lastAttemptAt: string;
}

export interface ReturnRequest {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  email?: string;
  itemDetails: string;
  reason: string;
  resolutionType: 'refund' | 'exchange';
  status: 'pending' | 'approved' | 'completed' | 'rejected';
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  phone: string;
  email?: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface SampleReview {
  id: string;
  customerName: string;
  city: string;
  productName: string;
  productSlug: string;
  rating: number;
  comment: string;
  dateLabel: string;
  isSample: boolean;
}

export interface ChatCartItemInput {
  productId: string;
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
}

export interface ChatCartSummary {
  itemCount: number;
  items: Array<{
    productId: string;
    slug: string;
    name: string;
    gemstone: string;
    image: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    selectedSize: string;
    selectedColor: string;
    inStock: boolean;
    availableStock: number;
  }>;
  subtotal: number;
  discountCode?: string;
  discountAmount: number;
  shippingFee: number;
  freeShippingThreshold: number;
  remainingForFreeShipping: number;
  total: number;
}

export interface ChatCartActionProposal {
  proposalId: string;
  actionType: 'add' | 'update' | 'remove';
  product: Product;
  quantity: number;
  selectedSize: string;
  selectedColor: string;
  summaryText: string;
  status?: 'pending' | 'confirmed' | 'cancelled';
}

export interface ChatVerifiedOrderSummary {
  orderNumber: string;
  orderDate: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  deliveryStatus: string;
  estimatedDeliveryText: string;
  itemsSummary: Array<{
    name: string;
    quantity: number;
    selectedSize: string;
    selectedColor: string;
    lineTotal: number;
  }>;
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  total: number;
}

export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
  recommendedProductIds?: string[];
}
