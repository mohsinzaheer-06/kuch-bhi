import { useMemo, useState, type FormEvent } from 'react';
import { Boxes, Search, X } from 'lucide-react';
import { SafeImage } from '../SafeImage';
import { adminFetch } from './adminApi';
import { formatAdminDateTime } from './types';
import type { Product, StockMovement } from '../../types';

interface InventorySectionProps {
  products: Product[];
  movements: StockMovement[];
  onChanged: (message: string) => Promise<void>;
}

export function InventorySection({ products, movements, onChanged }: InventorySectionProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all');
  const [tab, setTab] = useState<'levels' | 'ledger'>('levels');

  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [mode, setMode] = useState<'set' | 'add' | 'subtract'>('add');
  const [qty, setQty] = useState('5');
  const [reason, setReason] = useState('');
  const [thresholdInput, setThresholdInput] = useState('5');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const th = p.lowStockThreshold ?? 5;
      if (filter === 'out' && p.stock > 0) return false;
      if (filter === 'low' && (p.stock <= 0 || p.stock > th)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, filter]);

  const openAdjust = (p: Product) => {
    setAdjustTarget(p);
    setMode('add');
    setQty('5');
    setReason('');
    setThresholdInput(String(p.lowStockThreshold ?? 5));
    setError('');
  };

  const handleAdjustSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const numericQty = Number(qty);
    if (!Number.isFinite(numericQty) || numericQty < 0) {
      setError('Enter a valid non-negative quantity.');
      return;
    }
    setSaving(true);
    setError('');

    const adjRes = await adminFetch(`/api/admin/inventory/${adjustTarget.id}/adjust`, {
      method: 'POST',
      body: JSON.stringify({
        mode,
        quantity: numericQty,
        reason: reason.trim() || 'Manual stock adjustment',
      }),
    });

    const thNum = Number(thresholdInput);
    if (
      adjRes.ok &&
      Number.isFinite(thNum) &&
      thNum >= 0 &&
      thNum !== (adjustTarget.lowStockThreshold ?? 5)
    ) {
      await adminFetch(`/api/admin/inventory/${adjustTarget.id}/threshold`, {
        method: 'PATCH',
        body: JSON.stringify({ lowStockThreshold: thNum }),
      });
    }

    setSaving(false);
    if (!adjRes.ok) {
      setError(adjRes.error || 'Could not update stock.');
      return;
    }
    const name = adjustTarget.name;
    setAdjustTarget(null);
    await onChanged(`Updated stock for "${name}"`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('levels')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold border transition-colors ${
              tab === 'levels'
                ? 'bg-[#263B32] text-[#F8F5EF] border-[#263B32]'
                : 'bg-white text-[#263B32] border-[#E8DDCC]'
            }`}
          >
            Stock Levels ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold border transition-colors ${
              tab === 'ledger'
                ? 'bg-[#263B32] text-[#F8F5EF] border-[#263B32]'
                : 'bg-white text-[#263B32] border-[#E8DDCC]'
            }`}
          >
            Movement Ledger ({movements.length})
          </button>
        </div>

        {tab === 'levels' && (
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU or product..."
                className="w-full sm:w-56 h-10 pl-9 pr-3 rounded-lg border border-[#E8DDCC] bg-white text-sm"
              />
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as 'all' | 'low' | 'out')}
              className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-white text-sm text-[#263B32]"
            >
              <option value="all">All Stock Levels</option>
              <option value="low">Low Stock Only</option>
              <option value="out">Out of Stock Only</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'levels' ? (
        <div className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E8DDCC] bg-[#FCF9F3] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
                  <th className="py-3 pl-5 pr-3">Product</th>
                  <th className="py-3 px-3">SKU</th>
                  <th className="py-3 px-3 text-right">On Hand</th>
                  <th className="py-3 px-3 text-right">Alert At</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DDCC]/70">
                {filteredProducts.map((p) => {
                  const th = p.lowStockThreshold ?? 5;
                  const out = p.stock <= 0;
                  const low = !out && p.stock <= th;
                  return (
                    <tr key={p.id} className="hover:bg-[#FCF9F3]/70">
                      <td className="py-3 pl-5 pr-3">
                        <div className="flex items-center gap-3 min-w-[180px]">
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#F6F3ED] shrink-0">
                            <SafeImage
                              src={p.images[0] || ''}
                              alt={p.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-[#252525] truncate max-w-[240px]">
                              {p.name}
                            </p>
                            <p className="text-xs text-[#57534E]">{p.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#57534E] whitespace-nowrap">
                        {p.sku || '—'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-semibold tabular-nums ${
                          out ? 'text-rose-700' : low ? 'text-amber-800' : 'text-[#263B32]'
                        }`}
                      >
                        {p.stock}
                      </td>
                      <td className="py-3 px-3 text-right text-xs text-[#57534E] tabular-nums">
                        {th}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              out ? 'bg-rose-600' : low ? 'bg-amber-500' : 'bg-emerald-700'
                            }`}
                          />
                          {out ? 'Out of Stock' : low ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => openAdjust(p)}
                          className="min-h-[38px] px-3.5 rounded-lg border border-[#B69A65] text-xs font-semibold text-[#263B32] hover:bg-[#FCF9F3]"
                        >
                          Adjust
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#57534E]">
                      No matching products found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
          {movements.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Boxes className="w-6 h-6 text-[#B69A65] mx-auto" />
              <p className="text-sm text-[#57534E]">No stock movements logged yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8DDCC] bg-[#FCF9F3] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
                    <th className="py-3 pl-5 pr-3">When</th>
                    <th className="py-3 px-3">Product</th>
                    <th className="py-3 px-3">Change</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Reason</th>
                    <th className="py-3 pl-3 pr-5">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDCC]/70">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 pl-5 pr-3 tabular-nums text-[#57534E] whitespace-nowrap">
                        {formatAdminDateTime(m.createdAt)}
                      </td>
                      <td className="py-3 px-3 font-medium text-[#252525]">
                        {m.productName}
                        <span className="block font-mono text-[11px] text-[#57534E]">{m.sku}</span>
                      </td>
                      <td
                        className={`py-3 px-3 font-semibold tabular-nums whitespace-nowrap ${
                          m.delta >= 0 ? 'text-emerald-800' : 'text-rose-700'
                        }`}
                      >
                        {m.delta >= 0 ? `+${m.delta}` : m.delta} ({m.previousStock} → {m.newStock})
                      </td>
                      <td className="py-3 px-3 capitalize text-[#57534E] whitespace-nowrap">
                        {m.type.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-3 text-[#57534E]">{m.reason}</td>
                      <td className="py-3 pl-3 pr-5 text-[#57534E] whitespace-nowrap">{m.actor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Adjust Stock Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#10251D]/55"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-[#E8DDCC] rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E8DDCC] bg-[#FCF9F3] flex items-center justify-between">
              <h2 className="font-serif text-lg font-medium text-[#263B32]">Adjust Inventory</h2>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#E8DDCC]/50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdjustSubmit} className="p-5 space-y-4">
              <div>
                <p className="text-sm font-semibold text-[#263B32]">{adjustTarget.name}</p>
                <p className="text-xs text-[#57534E] tabular-nums">
                  Current stock: {adjustTarget.stock} units
                </p>
              </div>
              {error && (
                <p className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {error}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as 'set' | 'add' | 'subtract')}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                  >
                    <option value="add">Add Stock</option>
                    <option value="subtract">Remove Stock</option>
                    <option value="set">Set Exact Count</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">Quantity</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#263B32] mb-1">
                  Low-Stock Alert Threshold
                </label>
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#263B32] mb-1">Reason</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. New studio restock batch"
                  className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8DDCC]">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="min-h-[44px] px-4 rounded-lg border border-[#E8DDCC] text-sm text-[#263B32]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? 'Updating...' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
