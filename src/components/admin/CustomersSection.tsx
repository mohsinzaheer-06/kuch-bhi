import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { formatPKR } from '../../context/StoreContext';
import {
  formatAdminDate,
  ORDER_STATUS_META,
  type AdminCustomerSummary,
} from './types';

interface CustomersSectionProps {
  customers: AdminCustomerSummary[];
}

export function CustomersSection({ customers }: CustomersSectionProps) {
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.defaultCity.toLowerCase().includes(q)
    );
  }, [customers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name, email, phone, or city..."
            className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#E8DDCC] bg-white text-sm"
          />
        </div>
        <p className="text-xs text-[#57534E] tabular-nums">
          {filtered.length} registered customer{filtered.length === 1 ? '' : 's'}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E8DDCC] rounded-xl py-14 text-center space-y-1">
          <p className="text-sm font-medium text-[#263B32]">No customers found</p>
          <p className="text-xs text-[#57534E]">
            Registered storefront accounts appear here with verified order history.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((customer) => {
            const expanded = expandedId === customer.id;
            return (
              <div
                key={customer.id}
                className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : customer.id)}
                  className="w-full text-left px-5 py-4 hover:bg-[#FCF9F3]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-sm text-[#263B32]">{customer.fullName}</p>
                    <p className="text-xs text-[#57534E] truncate">
                      {customer.email} · {customer.phone} · {customer.defaultCity}
                    </p>
                    <p className="text-[11px] text-[#57534E] tabular-nums">
                      Joined {formatAdminDate(customer.createdAt)} ·{' '}
                      {customer.marketingOptIn ? 'Marketing opted in' : 'No marketing opt-in'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0">
                    <div className="text-left sm:text-right tabular-nums">
                      <p className="text-sm font-semibold text-[#263B32]">
                        {formatPKR(customer.totalSpend)}
                      </p>
                      <p className="text-xs text-[#57534E]">
                        {customer.ordersCount} order{customer.ordersCount === 1 ? '' : 's'}
                      </p>
                    </div>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-[#57534E]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#57534E]" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="px-5 py-4 border-t border-[#E8DDCC]/70 bg-[#FCF9F3] space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#725B2C]">
                      Order History
                    </p>
                    {customer.orders.length === 0 ? (
                      <p className="text-xs text-[#57534E]">No orders placed by this customer yet.</p>
                    ) : (
                      <div className="divide-y divide-[#E8DDCC]/60">
                        {customer.orders.map((ord) => {
                          const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                          return (
                            <div
                              key={ord.id}
                              className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                            >
                              <span>
                                <strong className="text-[#263B32]">{ord.orderNumber}</strong> ·{' '}
                                {formatAdminDate(ord.createdAt)} · {ord.itemCount} item(s)
                              </span>
                              <span className="flex items-center gap-3 shrink-0">
                                <span className={st.text}>{st.label}</span>
                                <strong className="text-[#263B32]">{formatPKR(ord.total)}</strong>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
