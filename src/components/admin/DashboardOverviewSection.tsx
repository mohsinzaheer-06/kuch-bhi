import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Clock,
  DollarSign,
  Gem,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { formatPKR } from '../../context/StoreContext';
import { SafeImage } from '../SafeImage';
import {
  formatAdminDate,
  formatAdminDateTime,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  type AdminOverviewData,
  type AdminSectionId,
} from './types';

interface DashboardOverviewSectionProps {
  data: AdminOverviewData;
  onNavigate: (section: AdminSectionId) => void;
}

export function DashboardOverviewSection({ data, onNavigate }: DashboardOverviewSectionProps) {
  const { analytics, orders, products, recentProductUpdates, returnRequests } = data;

  const lowStockItems = products.filter(
    (p) =>
      analytics.lowStockProductIds.includes(p.id) || analytics.outOfStockProductIds.includes(p.id)
  );
  const openReturns = returnRequests.filter((r) => r.status === 'pending').length;
  const recentOrders = orders.slice(0, 6);

  const kpis = [
    {
      label: 'Total Sales',
      value: formatPKR(analytics.totalSales),
      detail: `${formatPKR(analytics.paidSales)} paid · AOV ${formatPKR(analytics.averageOrderValue)}`,
      icon: DollarSign,
      target: 'analytics' as AdminSectionId,
    },
    {
      label: 'Total Orders',
      value: String(analytics.totalOrders),
      detail: `${analytics.pendingOrders} active · ${analytics.completedOrders} delivered`,
      icon: ShoppingBag,
      target: 'orders' as AdminSectionId,
    },
    {
      label: 'Catalogue Products',
      value: String(analytics.activeProducts),
      detail: `${analytics.totalProducts} total · ${analytics.draftProducts} draft`,
      icon: Gem,
      target: 'products' as AdminSectionId,
    },
    {
      label: 'Registered Customers',
      value: String(analytics.totalCustomers),
      detail: `${data.newsletterSubscribers.length} newsletter subscribers`,
      icon: Users,
      target: 'customers' as AdminSectionId,
    },
    {
      label: 'Low / Out of Stock',
      value: String(analytics.lowStockCount + analytics.outOfStockCount),
      detail: `${analytics.outOfStockCount} out of stock · ${analytics.lowStockCount} low`,
      icon: Boxes,
      target: 'inventory' as AdminSectionId,
    },
    {
      label: 'Pending Actions',
      value: String(analytics.pendingOrders + openReturns),
      detail: `${openReturns} open returns · ${data.contactInquiries.length} inquiries`,
      icon: Clock,
      target: openReturns > 0 ? ('settings' as AdminSectionId) : ('orders' as AdminSectionId),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Low-stock alert banner only when real items need attention */}
      {lowStockItems.length > 0 && (
        <div className="bg-white border border-amber-300 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="text-sm text-[#252525]">
              <strong className="font-semibold text-amber-900">
                {lowStockItems.length} product{lowStockItems.length === 1 ? '' : 's'}
              </strong>{' '}
              currently need restocking ({analytics.outOfStockCount} out of stock,{' '}
              {analytics.lowStockCount} below alert threshold).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="min-h-[40px] px-3.5 rounded-lg border border-amber-400 text-xs font-semibold text-amber-900 hover:bg-amber-50 transition-colors inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
          >
            Review Inventory
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.target)}
              className="text-left bg-white border border-[#E8DDCC] rounded-xl p-5 hover:border-[#B69A65] transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#57534E]">
                  {kpi.label}
                </span>
                <Icon className="w-4 h-4 text-[#B69A65] shrink-0" />
              </div>
              <div className="space-y-1">
                <p className="font-serif text-2xl sm:text-3xl font-medium text-[#263B32] tabular-nums">
                  {kpi.value}
                </p>
                <p className="text-xs text-[#57534E] tabular-nums">{kpi.detail}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Recent Orders + Recent Catalogue Updates */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DDCC] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg font-medium text-[#263B32]">Recent Orders</h2>
              <p className="text-xs text-[#57534E]">Latest customer orders recorded in database</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="min-h-[36px] px-3 text-xs font-semibold text-[#263B32] hover:text-[#725B2C] inline-flex items-center gap-1"
            >
              All orders
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentOrders.length === 0 ? (
            <div className="px-5 py-12 text-center space-y-1">
              <p className="text-sm font-medium text-[#263B32]">No orders placed yet</p>
              <p className="text-xs text-[#57534E]">
                Customer orders placed on the storefront will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E8DDCC]/70">
              {recentOrders.map((order) => {
                const st = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending;
                const pst = PAYMENT_STATUS_META[order.paymentStatus] || PAYMENT_STATUS_META.pending;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => onNavigate('orders')}
                    className="w-full text-left px-5 py-3.5 hover:bg-[#FCF9F3] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#263B32] tabular-nums">
                        {order.orderNumber}{' '}
                        <span className="font-normal text-[#57534E]">· {order.customer.fullName}</span>
                      </p>
                      <p className="text-xs text-[#57534E] tabular-nums mt-0.5">
                        {formatAdminDateTime(order.createdAt)} · {order.customer.city} ·{' '}
                        <span className={pst.text}>{pst.label}</span>
                      </p>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                      <span className="text-sm font-semibold text-[#263B32] tabular-nums">
                        {formatPKR(order.total)}
                      </span>
                      <span className={`inline-flex items-center gap-1.5 text-xs ${st.text}`}>
                        <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="xl:col-span-5 bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DDCC] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg font-medium text-[#263B32]">Recent Product Updates</h2>
              <p className="text-xs text-[#57534E]">Most recently edited or added pieces</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="min-h-[36px] px-3 text-xs font-semibold text-[#263B32] hover:text-[#725B2C] inline-flex items-center gap-1"
            >
              Manage
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentProductUpdates.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-[#57534E]">
              No products in catalogue yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E8DDCC]/70">
              {recentProductUpdates.map((product) => {
                const isLow = product.stock > 0 && product.stock <= (product.lowStockThreshold ?? 5);
                const isOut = product.stock <= 0;
                return (
                  <div key={product.id} className="px-5 py-3 flex items-center gap-3">
                    <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#F6F3ED] shrink-0">
                      <SafeImage
                        src={product.images[0] || ''}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#252525] truncate">{product.name}</p>
                      <p className="text-xs text-[#57534E] tabular-nums truncate">
                        {formatPKR(product.price)} ·{' '}
                        <span className={isOut ? 'text-rose-700 font-medium' : isLow ? 'text-amber-800 font-medium' : ''}>
                          {isOut ? 'Out of stock' : `${product.stock} in stock`}
                        </span>{' '}
                        · {formatAdminDate(product.updatedAt || product.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
