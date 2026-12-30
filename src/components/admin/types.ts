import type {
  AdminActivityLog,
  AdminRole,
  Category,
  ContactInquiry,
  DiscountCode,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  ReturnRequest,
  StockMovement,
  StoreContent,
  StoreSettings,
  WhatsAppLog,
} from '../../types';

export type AdminSectionId =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'media'
  | 'inventory'
  | 'orders'
  | 'customers'
  | 'content'
  | 'promotions'
  | 'analytics'
  | 'settings'
  | 'logs';

export interface AdminNavItem {
  id: AdminSectionId;
  label: string;
  shortLabel: string;
  description: string;
}

export const ADMIN_SECTIONS: AdminNavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', description: 'Store overview, pending actions & live alerts' },
  { id: 'products', label: 'Products', shortLabel: 'Products', description: 'Catalogue pricing, variants, media & availability' },
  { id: 'categories', label: 'Categories & Collections', shortLabel: 'Categories', description: 'Organize storefront categories & display order' },
  { id: 'media', label: 'Images & Videos', shortLabel: 'Media', description: 'Manage uploaded product & campaign assets' },
  { id: 'inventory', label: 'Inventory', shortLabel: 'Stock', description: 'Stock adjustments, low-stock alerts & ledger' },
  { id: 'orders', label: 'Orders', shortLabel: 'Orders', description: 'Fulfilment workflow, payments & order notes' },
  { id: 'customers', label: 'Customers', shortLabel: 'Customers', description: 'Registered clients & verified order history' },
  { id: 'content', label: 'Homepage Content', shortLabel: 'Content', description: 'Announcements, hero campaign, banners & policies' },
  { id: 'promotions', label: 'Promotions', shortLabel: 'Promos', description: 'Discount codes, thresholds & usage tracking' },
  { id: 'analytics', label: 'Analytics & Reports', shortLabel: 'Reports', description: 'Verified sales performance & CSV exports' },
  { id: 'settings', label: 'Store Settings', shortLabel: 'Settings', description: 'Shipping, payments, returns, WhatsApp & security' },
  { id: 'logs', label: 'Activity Logs', shortLabel: 'Logs', description: 'Audit trail of administrator actions' },
];

export interface AdminAnalytics {
  totalProducts: number;
  activeProducts: number;
  archivedProducts: number;
  draftProducts: number;
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  totalCustomers: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalSales: number;
  paidSales: number;
  averageOrderValue: number;
  ordersByStatus: Record<string, number>;
  revenueByPaymentMethod: Record<string, { count: number; total: number }>;
  topProducts: Array<{ productId: string; name: string; units: number; revenue: number }>;
  categoryBreakdown: Array<{ category: string; productCount: number; stockUnits: number }>;
  lowStockProductIds: string[];
  outOfStockProductIds: string[];
}

export interface AdminCustomerOrderRef {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  total: number;
  itemCount: number;
  createdAt: string;
}

export interface AdminCustomerSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  marketingOptIn: boolean;
  savedAddressesCount: number;
  defaultCity: string;
  ordersCount: number;
  totalSpend: number;
  lastOrderAt: string | null;
  status: 'active';
  createdAt: string;
  orders: AdminCustomerOrderRef[];
}

export interface AdminMediaUsageRef {
  type: 'product' | 'category' | 'content';
  id: string;
  label: string;
  role: string;
}

export interface AdminMediaItem {
  url: string;
  kind: 'image' | 'video';
  usages: AdminMediaUsageRef[];
}

export interface AdminNewsletterSubscriber {
  id: string;
  email: string;
  createdAt: string;
}

export interface AdminSecuritySummary {
  authMode: 'env' | 'claimed' | 'unconfigured';
  envEmailConfigured: boolean;
  envHashConfigured: boolean;
  envHashFormatValid?: boolean;
  envSecretConfigured: boolean;
  sessionSecretConfigured?: boolean;
  isEphemeralStorage?: boolean;
  hashAlgorithm?: string;
  sessionTtlHours: number;
  activeSessionsCount: number;
  rateLimitMaxAttempts: number;
  rateLimitWindowMinutes: number;
}

export interface AdminEnvStatus {
  whatsappCloudApiConfigured: boolean;
  whatsappPhoneNumberIdSet: boolean;
  whatsappBusinessNumber: string;
  onlineGatewayConfigured: boolean;
  maxVideoUploadMb: number;
  maxImageUploadMb: number;
  mediaStorageProvider: 'cloudinary' | 'local';
  security: AdminSecuritySummary;
}

export interface AdminOverviewData {
  adminEmail: string;
  adminRole: AdminRole;
  analytics: AdminAnalytics;
  orders: Order[];
  products: Product[];
  categories: Category[];
  stockMovements: StockMovement[];
  storeContent: StoreContent;
  discountCodes: DiscountCode[];
  settings: StoreSettings;
  customers: AdminCustomerSummary[];
  mediaLibrary: AdminMediaItem[];
  whatsappLogs: WhatsAppLog[];
  returnRequests: ReturnRequest[];
  contactInquiries: ContactInquiry[];
  newsletterSubscribers: AdminNewsletterSubscriber[];
  activityLogs: AdminActivityLog[];
  recentProductUpdates: Product[];
  envStatus: AdminEnvStatus;
}

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; dot: string; text: string }> = {
  pending: { label: 'Pending', dot: 'bg-amber-500', text: 'text-amber-800' },
  confirmed: { label: 'Confirmed', dot: 'bg-sky-600', text: 'text-sky-900' },
  processing: { label: 'Processing', dot: 'bg-indigo-600', text: 'text-indigo-900' },
  shipped: { label: 'Shipped', dot: 'bg-cyan-700', text: 'text-cyan-900' },
  delivered: { label: 'Delivered', dot: 'bg-emerald-700', text: 'text-emerald-900' },
  cancelled: { label: 'Cancelled', dot: 'bg-rose-600', text: 'text-rose-900' },
  returned: { label: 'Returned', dot: 'bg-orange-600', text: 'text-orange-900' },
  refunded: { label: 'Refunded', dot: 'bg-stone-500', text: 'text-stone-700' },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; dot: string; text: string }
> = {
  pending: { label: 'Pending', dot: 'bg-amber-500', text: 'text-amber-800' },
  unpaid: { label: 'Unpaid', dot: 'bg-stone-400', text: 'text-stone-700' },
  awaiting_verification: { label: 'Awaiting Verification', dot: 'bg-sky-600', text: 'text-sky-900' },
  paid: { label: 'Paid', dot: 'bg-emerald-700', text: 'text-emerald-900' },
  failed: { label: 'Failed', dot: 'bg-rose-600', text: 'text-rose-900' },
  refunded: { label: 'Refunded', dot: 'bg-stone-500', text: 'text-stone-700' },
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cod: 'Cash on Delivery',
  bank_transfer: 'Bank Transfer (IBFT)',
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  online_gateway: 'Online Gateway',
};

export function formatAdminDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatAdminDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
