import { useMemo, useState } from 'react';
import { MessageSquare, Search, Send, X } from 'lucide-react';
import { formatPKR } from '../../context/StoreContext';
import { SafeImage } from '../SafeImage';
import { adminFetch } from './adminApi';
import {
  formatAdminDateTime,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
} from './types';
import type { Order, OrderStatus, PaymentStatus } from '../../types';

interface OrdersSectionProps {
  orders: Order[];
  onChanged: (message: string) => Promise<void>;
}

const ALL_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
  'refunded',
];

const ALL_PAYMENT_STATUSES: PaymentStatus[] = [
  'pending',
  'unpaid',
  'awaiting_verification',
  'paid',
  'failed',
  'refunded',
];

export function OrdersSection({ orders, onChanged }: OrdersSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentStatus>('all');

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [editStatus, setEditStatus] = useState<OrderStatus>('pending');
  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentStatus>('pending');
  const [editNotes, setEditNotes] = useState('');
  const [editRef, setEditRef] = useState('');
  const [saving, setSaving] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (paymentFilter !== 'all' && o.paymentStatus !== paymentFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customer.fullName.toLowerCase().includes(q) ||
        o.customer.phone.toLowerCase().includes(q) ||
        o.customer.city.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, paymentFilter]);

  const openOrder = (order: Order) => {
    setSelectedOrder(order);
    setEditStatus(order.status);
    setEditPaymentStatus(order.paymentStatus);
    setEditNotes(order.internalNotes || '');
    setEditRef(order.paymentReference || '');
    setError('');
  };

  const handleSave = async () => {
    if (!selectedOrder) return;
    setSaving(true);
    setError('');
    const res = await adminFetch<{ order: Order }>(`/api/admin/orders/${selectedOrder.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: editStatus,
        paymentStatus: editPaymentStatus,
        internalNotes: editNotes,
        paymentReference: editRef,
      }),
    });
    setSaving(false);
    if (!res.ok || !res.data?.order) {
      setError(res.error || 'Could not update order.');
      return;
    }
    setSelectedOrder(res.data.order);
    await onChanged(`Updated order ${res.data.order.orderNumber}`);
  };

  const handleResendWhatsApp = async () => {
    if (!selectedOrder) return;
    setSendingWa(true);
    const res = await adminFetch(`/api/admin/orders/${selectedOrder.id}/resend-whatsapp`, {
      method: 'POST',
    });
    setSendingWa(false);
    if (res.ok) {
      await onChanged(`WhatsApp notification queued for ${selectedOrder.orderNumber}`);
    } else {
      setError(res.error || 'Failed to resend WhatsApp notification.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer, phone, or city..."
            className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#E8DDCC] bg-white text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
          className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-white text-sm text-[#263B32]"
        >
          <option value="all">All Order Statuses</option>
          {ALL_ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {ORDER_STATUS_META[st].label}
            </option>
          ))}
        </select>
        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentStatus)}
          className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-white text-sm text-[#263B32]"
        >
          <option value="all">All Payment Statuses</option>
          {ALL_PAYMENT_STATUSES.map((pst) => (
            <option key={pst} value={pst}>
              {PAYMENT_STATUS_META[pst].label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E8DDCC] bg-[#FCF9F3] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
                <th className="py-3 pl-5 pr-3">Order</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Payment</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 pr-5 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8DDCC]/70">
              {filtered.map((order) => {
                const st = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending;
                const pst = PAYMENT_STATUS_META[order.paymentStatus] || PAYMENT_STATUS_META.pending;
                return (
                  <tr key={order.id} className="hover:bg-[#FCF9F3]/70">
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                      <p className="font-semibold text-[#263B32] tabular-nums">
                        {order.orderNumber}
                      </p>
                      <p className="text-[11px] text-[#57534E] tabular-nums">
                        {formatAdminDateTime(order.createdAt)}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-[#252525]">{order.customer.fullName}</p>
                      <p className="text-xs text-[#57534E]">
                        {order.customer.city} · {order.customer.phone}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <p className="text-[#252525]">{PAYMENT_METHOD_LABEL[order.paymentMethod]}</p>
                      <span className={`inline-flex items-center gap-1 ${pst.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pst.dot}`} />
                        {pst.label}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-[#263B32] tabular-nums whitespace-nowrap">
                      {formatPKR(order.total)}
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 ${st.text}`}>
                        <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => openOrder(order)}
                        className="min-h-[38px] px-3.5 rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32] hover:border-[#B69A65]"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-[#57534E]">
                    No orders match your current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {filtered.map((order) => {
          const st = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending;
          return (
            <button
              key={order.id}
              type="button"
              onClick={() => openOrder(order)}
              className="w-full text-left bg-white border border-[#E8DDCC] rounded-xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-[#263B32] tabular-nums">
                  {order.orderNumber}
                </span>
                <span className="font-semibold text-sm text-[#263B32] tabular-nums">
                  {formatPKR(order.total)}
                </span>
              </div>
              <p className="text-xs text-[#57534E]">
                {order.customer.fullName} · {order.customer.city}
              </p>
              <div className="flex items-center justify-between text-xs pt-1 border-t border-[#E8DDCC]/70">
                <span className="text-[#57534E] tabular-nums">
                  {formatAdminDateTime(order.createdAt)}
                </span>
                <span className={`inline-flex items-center gap-1.5 ${st.text}`}>
                  <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                  {st.label}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#10251D]/55"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[92vh] bg-white border border-[#E8DDCC] rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E8DDCC] bg-[#FCF9F3] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-medium text-[#263B32] tabular-nums">
                  Order {selectedOrder.orderNumber}
                </h2>
                <p className="text-xs text-[#57534E] tabular-nums">
                  Placed {formatAdminDateTime(selectedOrder.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#E8DDCC]/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {error}
                </div>
              )}

              {/* Customer + Totals */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pb-5 border-b border-[#E8DDCC]">
                <div className="space-y-1 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#725B2C]">
                    Customer &amp; Delivery
                  </p>
                  <p className="font-semibold text-[#263B32]">{selectedOrder.customer.fullName}</p>
                  <p className="text-xs text-[#57534E]">
                    Phone: {selectedOrder.customer.phone} · WhatsApp: {selectedOrder.customer.whatsapp}
                  </p>
                  {selectedOrder.customer.email && (
                    <p className="text-xs text-[#57534E]">{selectedOrder.customer.email}</p>
                  )}
                  <p className="text-xs text-[#252525] pt-1">
                    {selectedOrder.customer.address}, {selectedOrder.customer.city},{' '}
                    {selectedOrder.customer.province}
                    {selectedOrder.customer.postalCode ? ` ${selectedOrder.customer.postalCode}` : ''}
                  </p>
                  {selectedOrder.customer.orderNotes && (
                    <p className="text-xs text-[#725B2C] pt-1">
                      Note: {selectedOrder.customer.orderNotes}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 text-xs tabular-nums">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#725B2C]">
                    Payment Summary
                  </p>
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Method</span>
                    <span className="font-medium text-[#252525]">
                      {PAYMENT_METHOD_LABEL[selectedOrder.paymentMethod]}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Subtotal</span>
                    <span>{formatPKR(selectedOrder.subtotal)}</span>
                  </div>
                  {selectedOrder.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-800">
                      <span>Discount ({selectedOrder.discountCode})</span>
                      <span>-{formatPKR(selectedOrder.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-[#57534E]">Shipping</span>
                    <span>{formatPKR(selectedOrder.shippingFee)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#E8DDCC] text-sm font-semibold text-[#263B32]">
                    <span>Total</span>
                    <span>{formatPKR(selectedOrder.total)}</span>
                  </div>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#725B2C]">
                  Ordered Items ({selectedOrder.items.length})
                </p>
                <div className="divide-y divide-[#E8DDCC]/70 border border-[#E8DDCC] rounded-xl overflow-hidden">
                  {selectedOrder.items.map((item, idx) => (
                    <div key={`${item.productId}-${idx}`} className="p-3 flex items-center gap-3">
                      <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#F6F3ED] shrink-0">
                        <SafeImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#252525] truncate">{item.name}</p>
                        <p className="text-xs text-[#57534E]">
                          {item.sku ? `${item.sku} · ` : ''}Qty {item.quantity} · {item.selectedSize} ·{' '}
                          {item.selectedColor}
                        </p>
                      </div>
                      <p className="text-sm font-semibold text-[#263B32] tabular-nums shrink-0">
                        {formatPKR(item.lineTotal)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Workflow Controls */}
              <div className="space-y-4 pt-4 border-t border-[#E8DDCC]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      Order Status
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as OrderStatus)}
                      className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    >
                      {ALL_ORDER_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {ORDER_STATUS_META[st].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      Payment Status
                    </label>
                    <select
                      value={editPaymentStatus}
                      onChange={(e) => setEditPaymentStatus(e.target.value as PaymentStatus)}
                      className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    >
                      {ALL_PAYMENT_STATUSES.map((pst) => {
                        const lockPaid =
                          selectedOrder.paymentMethod === 'online_gateway' &&
                          pst === 'paid' &&
                          selectedOrder.paymentStatus !== 'paid';
                        return (
                          <option key={pst} value={pst} disabled={lockPaid}>
                            {PAYMENT_STATUS_META[pst].label}
                            {lockPaid ? ' (Webhook only)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
                {selectedOrder.paymentMethod === 'online_gateway' &&
                  selectedOrder.paymentStatus !== 'paid' && (
                    <p className="text-xs text-[#725B2C]">
                      Online gateway orders cannot be marked Paid manually. Settlement requires
                      verified gateway webhook confirmation.
                    </p>
                  )}

                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Payment Reference / TID
                  </label>
                  <input
                    type="text"
                    value={editRef}
                    onChange={(e) => setEditRef(e.target.value)}
                    placeholder="IBFT / JazzCash / Easypaisa reference"
                    className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Internal Staff Note (private)
                  </label>
                  <textarea
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Courier tracking ID, verification note, or packing comment..."
                    className="w-full p-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                  />
                </div>
              </div>

              {/* Activity History */}
              {selectedOrder.activityHistory && selectedOrder.activityHistory.length > 0 && (
                <div className="space-y-2 pt-4 border-t border-[#E8DDCC]">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#725B2C] flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    Order Timeline
                  </p>
                  <div className="space-y-2">
                    {selectedOrder.activityHistory.map((entry) => (
                      <div key={entry.id} className="text-xs text-[#57534E] flex justify-between gap-3">
                        <span>
                          <strong className="text-[#252525]">{entry.action}</strong> · {entry.actor}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatAdminDateTime(entry.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E8DDCC]">
                <button
                  type="button"
                  disabled={sendingWa}
                  onClick={handleResendWhatsApp}
                  className="min-h-[44px] px-4 rounded-lg border border-[#B69A65] text-xs font-semibold text-[#263B32] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingWa ? 'Sending...' : 'Resend WhatsApp Alert'}
                </button>
                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="min-h-[44px] px-4 rounded-lg border border-[#E8DDCC] text-sm text-[#263B32]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="min-h-[44px] px-5 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Update Order'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
