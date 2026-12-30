import { Download } from 'lucide-react';
import { formatPKR } from '../../context/StoreContext';
import { ORDER_STATUS_META, PAYMENT_METHOD_LABEL, type AdminAnalytics } from './types';
import type { Order, OrderStatus, PaymentMethod } from '../../types';

interface AnalyticsSectionProps {
  analytics: AdminAnalytics;
  orders: Order[];
}

function csvCell(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function AnalyticsSection({ analytics, orders }: AnalyticsSectionProps) {
  const exportOrdersCsv = () => {
    const header = [
      'Order Number',
      'Date',
      'Customer',
      'Phone',
      'City',
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Subtotal (PKR)',
      'Discount (PKR)',
      'Shipping (PKR)',
      'Total (PKR)',
    ];
    const rows = orders.map((o) => [
      o.orderNumber,
      o.createdAt,
      o.customer.fullName,
      o.customer.phone,
      o.customer.city,
      o.paymentMethod,
      o.paymentStatus,
      o.status,
      o.subtotal,
      o.discountAmount,
      o.shippingFee,
      o.total,
    ]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ash-treasures-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusEntries = Object.entries(analytics.ordersByStatus).sort((a, b) => b[1] - a[1]);
  const paymentEntries = Object.entries(analytics.revenueByPaymentMethod).sort(
    (a, b) => b[1].total - a[1].total
  );
  const maxStatusCount = Math.max(1, ...statusEntries.map(([, c]) => c));
  const maxPaymentTotal = Math.max(1, ...paymentEntries.map(([, v]) => v.total));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-[#57534E]">
          Live figures computed strictly from stored orders, inventory, and customer accounts.
        </p>
        <button
          type="button"
          onClick={exportOrdersCsv}
          disabled={orders.length === 0}
          className="min-h-[44px] px-4 rounded-lg border border-[#B69A65] bg-white text-xs font-semibold text-[#263B32] inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          Export Orders CSV
        </button>
      </div>

      {/* Headline figures */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          { label: 'Gross Sales (Excl. Cancelled)', value: formatPKR(analytics.totalSales) },
          { label: 'Paid Revenue', value: formatPKR(analytics.paidSales) },
          { label: 'Average Order Value', value: formatPKR(analytics.averageOrderValue) },
          { label: 'Delivered Orders', value: String(analytics.completedOrders) },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-1.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
              {stat.label}
            </p>
            <p className="font-serif text-2xl font-medium text-[#263B32] tabular-nums">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Orders by Status */}
        <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
          <h2 className="font-serif text-lg font-medium text-[#263B32]">Orders by Status</h2>
          {statusEntries.length === 0 ? (
            <p className="text-xs text-[#57534E] py-6 text-center">No order data recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {statusEntries.map(([st, count]) => {
                const meta = ORDER_STATUS_META[st as OrderStatus] || {
                  label: st,
                  dot: 'bg-stone-400',
                  text: 'text-stone-700',
                };
                const pct = Math.round((count / maxStatusCount) * 100);
                return (
                  <div key={st} className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="font-medium text-[#252525]">{meta.label}</span>
                      <span className="text-[#57534E]">{count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F6F3ED] overflow-hidden">
                      <div className="h-full rounded-full bg-[#263B32]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Revenue by Payment Method */}
        <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
          <h2 className="font-serif text-lg font-medium text-[#263B32]">
            Sales by Payment Method
          </h2>
          {paymentEntries.length === 0 ? (
            <p className="text-xs text-[#57534E] py-6 text-center">No payment data recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {paymentEntries.map(([method, stats]) => {
                const pct = Math.round((stats.total / maxPaymentTotal) * 100);
                return (
                  <div key={method} className="space-y-1">
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="font-medium text-[#252525]">
                        {PAYMENT_METHOD_LABEL[method as PaymentMethod] || method} ({stats.count})
                      </span>
                      <span className="font-semibold text-[#263B32]">
                        {formatPKR(stats.total)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F6F3ED] overflow-hidden">
                      <div className="h-full rounded-full bg-[#B69A65]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Products */}
        <section className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DDCC]">
            <h2 className="font-serif text-lg font-medium text-[#263B32]">Top Selling Products</h2>
          </div>
          {analytics.topProducts.length === 0 ? (
            <p className="text-xs text-[#57534E] py-8 text-center">
              Product sales rankings populate once orders are placed.
            </p>
          ) : (
            <div className="divide-y divide-[#E8DDCC]/70">
              {analytics.topProducts.map((tp) => (
                <div key={tp.productId} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#252525] truncate">{tp.name}</p>
                    <p className="text-xs text-[#57534E] tabular-nums">{tp.units} units sold</p>
                  </div>
                  <span className="font-semibold text-[#263B32] tabular-nums shrink-0">
                    {formatPKR(tp.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Catalogue Stock Breakdown */}
        <section className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DDCC]">
            <h2 className="font-serif text-lg font-medium text-[#263B32]">Inventory by Category</h2>
          </div>
          <div className="divide-y divide-[#E8DDCC]/70">
            {analytics.categoryBreakdown.map((cat) => (
              <div key={cat.category} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-[#252525] truncate">{cat.category}</span>
                <span className="text-xs text-[#57534E] tabular-nums shrink-0">
                  {cat.productCount} products · {cat.stockUnits} units
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
