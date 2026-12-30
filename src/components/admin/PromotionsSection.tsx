import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatPKR } from '../../context/StoreContext';
import { adminFetch } from './adminApi';
import { ConfirmDialog } from './ConfirmDialog';
import type { DiscountCode } from '../../types';

interface PromotionsSectionProps {
  coupons: DiscountCode[];
  onChanged: (message: string) => Promise<void>;
}

export function PromotionsSection({ coupons, onChanged }: PromotionsSectionProps) {
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percentage' | 'fixed'>('percentage');
  const [value, setValue] = useState('10');
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DiscountCode | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !value || Number(value) <= 0) {
      setError('Enter a valid promo code and positive discount value.');
      return;
    }
    setCreating(true);
    setError('');
    const res = await adminFetch('/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: code.trim(),
        type,
        value: Number(value),
        minOrderAmount: Number(minOrderAmount) || 0,
        description: description.trim(),
      }),
    });
    setCreating(false);
    if (!res.ok) {
      setError(res.error || 'Could not create promo code.');
      return;
    }
    const createdCode = code.trim().toUpperCase();
    setCode('');
    setValue('10');
    setMinOrderAmount('0');
    setDescription('');
    await onChanged(`Created promo code ${createdCode}`);
  };

  const toggleActive = async (coupon: DiscountCode) => {
    const res = await adminFetch(`/api/admin/coupons/${coupon.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !coupon.active }),
    });
    if (res.ok) {
      await onChanged(`${coupon.code} ${coupon.active ? 'paused' : 'activated'}`);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await adminFetch(`/api/admin/coupons/${deleteTarget.id}`, { method: 'DELETE' });
    setDeleting(false);
    const deletedCode = deleteTarget.code;
    setDeleteTarget(null);
    if (res.ok) {
      await onChanged(`Deleted promo code ${deletedCode}`);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4"
      >
        <h2 className="font-serif text-lg font-medium text-[#263B32]">Create Discount Code</h2>
        {error && (
          <p className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            required
            placeholder="Code (e.g. EID15)"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm font-mono"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'percentage' | 'fixed')}
            className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
          >
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed Amount (PKR)</option>
          </select>
          <input
            type="number"
            min="1"
            required
            placeholder="Value"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
          />
          <input
            type="number"
            min="0"
            placeholder="Min order (PKR)"
            value={minOrderAmount}
            onChange={(e) => setMinOrderAmount(e.target.value)}
            className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
          />
          <button
            type="submit"
            disabled={creating}
            className="h-11 px-4 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Adding...' : 'Add Code'}
          </button>
        </div>
        <input
          type="text"
          placeholder="Short description shown at checkout (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
        />
      </form>

      <div className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E8DDCC] bg-[#FCF9F3] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
                <th className="py-3 pl-5 pr-3">Code</th>
                <th className="py-3 px-3">Discount</th>
                <th className="py-3 px-3">Min. Order</th>
                <th className="py-3 px-3 text-right">Uses</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8DDCC]/70">
              {coupons.map((c) => (
                <tr key={c.id}>
                  <td className="py-3 pl-5 pr-3">
                    <span className="font-mono font-semibold text-[#263B32]">{c.code}</span>
                    <span className="block text-xs text-[#57534E]">{c.description}</span>
                  </td>
                  <td className="py-3 px-3 tabular-nums font-medium text-[#252525] whitespace-nowrap">
                    {c.type === 'percentage' ? `${c.value}% off` : `${formatPKR(c.value)} off`}
                  </td>
                  <td className="py-3 px-3 tabular-nums text-xs text-[#57534E] whitespace-nowrap">
                    {c.minOrderAmount > 0 ? formatPKR(c.minOrderAmount) : 'None'}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-[#252525]">
                    {c.usageCount}
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${c.active ? 'bg-emerald-700' : 'bg-stone-400'}`}
                      />
                      {c.active ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleActive(c)}
                        className="min-h-[36px] px-3 rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32]"
                      >
                        {c.active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        aria-label={`Delete ${c.code}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {coupons.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-[#57534E]">
                    No promotional codes created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Promo Code"
        description={`Delete discount code "${deleteTarget?.code}"? Customers will no longer be able to apply it at checkout.`}
        confirmLabel="Delete Code"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
