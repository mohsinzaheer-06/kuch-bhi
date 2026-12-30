import { useEffect, useState, type FormEvent } from 'react';
import { Copy, RefreshCw, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { adminFetch } from './adminApi';
import { formatAdminDateTime, type AdminEnvStatus } from './types';
import type {
  AdminRole,
  AdminUserSummary,
  ContactInquiry,
  PaymentMethod,
  ReturnRequest,
  StoreSettings,
  WhatsAppLog,
} from '../../types';

interface StoreSettingsSectionProps {
  adminRole?: AdminRole;
  settings: StoreSettings;
  envStatus: AdminEnvStatus;
  returnRequests: ReturnRequest[];
  whatsappLogs: WhatsAppLog[];
  contactInquiries: ContactInquiry[];
  onChanged: (message: string) => Promise<void>;
}

const HASH_COMMAND = `node scripts/hash-password.mjs "YourStrongPassword"`;

const METHOD_OPTIONS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'cod', label: 'Cash on Delivery (COD)' },
  { id: 'bank_transfer', label: 'Bank Transfer (IBFT)' },
  { id: 'jazzcash', label: 'JazzCash' },
  { id: 'easypaisa', label: 'Easypaisa' },
  { id: 'online_gateway', label: 'Online Gateway' },
];

export function StoreSettingsSection({
  adminRole = 'staff',
  settings,
  envStatus,
  returnRequests,
  whatsappLogs,
  contactInquiries,
  onChanged,
}: StoreSettingsSectionProps) {
  const canEditSettings = adminRole === 'super_admin' || adminRole === 'admin';
  const isSuperAdmin = adminRole === 'super_admin';

  const [form, setForm] = useState<StoreSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  // Team Administrator accounts (super_admin only)
  const [admins, setAdmins] = useState<AdminUserSummary[]>([]);
  const [adminForm, setAdminForm] = useState<{
    name: string;
    email: string;
    role: AdminRole;
    password: string;
  }>({ name: '', email: '', role: 'staff', password: '' });
  const [adminMsg, setAdminMsg] = useState('');
  const [adminErr, setAdminErr] = useState('');
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    (async () => {
      const res = await adminFetch<{ admins: AdminUserSummary[] }>('/api/admin/admins');
      if (active && res.ok && res.data?.admins) {
        setAdmins(res.data.admins);
      }
    })();
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAdminErr('');
    setAdminMsg('');
    if (!adminForm.email.trim() || adminForm.password.length < 10) {
      setAdminErr('Enter a valid email and a password of at least 10 characters.');
      return;
    }
    setCreatingAdmin(true);
    const res = await adminFetch<{ admin: AdminUserSummary }>('/api/admin/admins', {
      method: 'POST',
      body: JSON.stringify(adminForm),
    });
    setCreatingAdmin(false);
    if (!res.ok) {
      setAdminErr(res.error || 'Could not add administrator.');
      return;
    }
    if (res.data?.admin) {
      setAdmins((prev) => [...prev, res.data!.admin]);
    }
    setAdminForm({ name: '', email: '', role: 'staff', password: '' });
    setAdminMsg('Administrator account added.');
    await onChanged('Added administrator account');
  };

  const handleDeleteAdmin = async (id: string) => {
    setAdminErr('');
    setAdminMsg('');
    const res = await adminFetch(`/api/admin/admins/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setAdminErr(res.error || 'Could not remove administrator.');
      return;
    }
    setAdmins((prev) => prev.filter((a) => a.id !== id));
    await onChanged('Removed administrator account');
  };

  const toggleMethod = (id: PaymentMethod) => {
    setForm((prev) => {
      const exists = prev.enabledPaymentMethods.includes(id);
      const next = exists
        ? prev.enabledPaymentMethods.filter((m) => m !== id)
        : [...prev.enabledPaymentMethods, id];
      return { ...prev, enabledPaymentMethods: next.length > 0 ? next : ['cod'] };
    });
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(form),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not save store settings.');
      return;
    }
    await onChanged('Saved store settings');
  };

  const updateReturnStatus = async (id: string, status: ReturnRequest['status']) => {
    const res = await adminFetch(`/api/admin/returns/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await onChanged(`Return request updated to ${status}`);
    }
  };

  const retryWhatsApp = async (id: string) => {
    setRetryingLogId(id);
    const res = await adminFetch(`/api/admin/whatsapp-logs/${id}/retry`, { method: 'POST' });
    setRetryingLogId(null);
    if (res.ok) {
      await onChanged('WhatsApp retry attempted');
    }
  };

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(HASH_COMMAND);
      await onChanged('Copied password hash generator command');
    } catch {
      // ignore clipboard refusal
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
          <h2 className="font-serif text-lg font-medium text-[#263B32]">Store &amp; Contact Information</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Brand Name</label>
              <input
                type="text"
                value={form.brandName}
                onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Support Email</label>
              <input
                type="email"
                value={form.supportEmail}
                onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">WhatsApp Business Number</label>
              <input
                type="text"
                value={form.whatsappBusinessNumber}
                onChange={(e) => setForm({ ...form, whatsappBusinessNumber: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Display Phone</label>
              <input
                type="text"
                value={form.supportPhoneDisplay}
                onChange={(e) => setForm({ ...form, supportPhoneDisplay: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Instagram Handle</label>
              <input
                type="text"
                value={form.instagramHandle}
                onChange={(e) => setForm({ ...form, instagramHandle: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Facebook Handle</label>
              <input
                type="text"
                value={form.facebookHandle}
                onChange={(e) => setForm({ ...form, facebookHandle: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Atelier Address</label>
              <input
                type="text"
                value={form.atelierAddress}
                onChange={(e) => setForm({ ...form, atelierAddress: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
          </div>
        </section>

        <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
          <h2 className="font-serif text-lg font-medium text-[#263B32]">Delivery, Returns &amp; Payments</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Flat Shipping Fee (PKR)</label>
              <input
                type="number"
                min="0"
                value={form.shippingFee}
                onChange={(e) => setForm({ ...form, shippingFee: Number(e.target.value) || 0 })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Free Shipping Threshold (PKR)</label>
              <input
                type="number"
                min="0"
                value={form.freeShippingThreshold}
                onChange={(e) =>
                  setForm({ ...form, freeShippingThreshold: Number(e.target.value) || 0 })
                }
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Return Window (days)</label>
              <input
                type="number"
                min="1"
                value={form.returnWindowDays}
                onChange={(e) => setForm({ ...form, returnWindowDays: Number(e.target.value) || 14 })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[#263B32] mb-1">Estimated Delivery Text</label>
              <input
                type="text"
                value={form.estimatedDeliveryText}
                onChange={(e) => setForm({ ...form, estimatedDeliveryText: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <p className="text-xs font-semibold text-[#263B32]">Enabled Checkout Payment Methods</p>
            <div className="flex flex-wrap gap-3">
              {METHOD_OPTIONS.map((m) => (
                <label key={m.id} className="inline-flex items-center gap-2 text-xs text-[#252525] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.enabledPaymentMethods.includes(m.id)}
                    onChange={() => toggleMethod(m.id)}
                    className="w-4 h-4 accent-[#263B32]"
                  />
                  {m.label}
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-2">
            <input
              type="text"
              placeholder="Bank transfer instructions"
              value={form.bankTransferInstructions}
              onChange={(e) => setForm({ ...form, bankTransferInstructions: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
            />
            <input
              type="text"
              placeholder="JazzCash instructions"
              value={form.jazzCashInstructions}
              onChange={(e) => setForm({ ...form, jazzCashInstructions: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
            />
            <input
              type="text"
              placeholder="Easypaisa instructions"
              value={form.easypaisaInstructions}
              onChange={(e) => setForm({ ...form, easypaisaInstructions: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            {!canEditSettings && (
              <span className="text-xs text-[#57534E]">
                Read-only for Staff accounts
              </span>
            )}
            <button
              type="submit"
              disabled={saving || !canEditSettings}
              className="min-h-[44px] px-6 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Store Settings'}
            </button>
          </div>
        </section>
      </form>

      {/* Return Requests Queue */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8DDCC]">
          <h2 className="font-serif text-lg font-medium text-[#263B32]">
            Return &amp; Exchange Requests ({returnRequests.length})
          </h2>
        </div>
        {returnRequests.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#57534E]">No return requests submitted yet.</p>
        ) : (
          <div className="divide-y divide-[#E8DDCC]/70">
            {returnRequests.map((req) => (
              <div
                key={req.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="font-semibold text-[#263B32]">
                    {req.orderNumber} · {req.customerName} ({req.resolutionType})
                  </p>
                  <p className="text-[#57534E]">{req.reason}</p>
                  <p className="text-[11px] text-[#57534E] tabular-nums">
                    {req.phone} · {formatAdminDateTime(req.createdAt)}
                  </p>
                </div>
                <select
                  value={req.status}
                  onChange={(e) =>
                    updateReturnStatus(req.id, e.target.value as ReturnRequest['status'])
                  }
                  className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs font-semibold text-[#263B32] shrink-0"
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="completed">Completed</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Contact Inquiries */}
      {contactInquiries.length > 0 && (
        <section className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DDCC]">
            <h2 className="font-serif text-lg font-medium text-[#263B32]">
              Contact Inquiries ({contactInquiries.length})
            </h2>
          </div>
          <div className="divide-y divide-[#E8DDCC]/70">
            {contactInquiries.slice(0, 15).map((inq) => (
              <div key={inq.id} className="px-5 py-3 space-y-0.5 text-xs">
                <p className="font-semibold text-[#263B32]">
                  {inq.subject} · {inq.name} ({inq.phone})
                </p>
                <p className="text-[#57534E]">{inq.message}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* WhatsApp Logs */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8DDCC] flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-medium text-[#263B32]">
            WhatsApp Notifications ({whatsappLogs.length})
          </h2>
          <span className="text-xs text-[#57534E]">
            Cloud API: {envStatus.whatsappCloudApiConfigured ? 'Configured' : 'Not configured'}
          </span>
        </div>
        {whatsappLogs.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#57534E]">No WhatsApp delivery logs yet.</p>
        ) : (
          <div className="divide-y divide-[#E8DDCC]/70">
            {whatsappLogs.slice(0, 15).map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-medium text-[#252525]">
                    {log.orderNumber} → {log.recipientNumber} ·{' '}
                    <span className="capitalize">{log.status}</span>
                  </p>
                  {log.errorMessage && <p className="text-rose-700">{log.errorMessage}</p>}
                </div>
                <button
                  type="button"
                  disabled={retryingLogId === log.id}
                  onClick={() => retryWhatsApp(log.id)}
                  className="min-h-[34px] px-3 rounded-lg border border-[#E8DDCC] font-semibold text-[#263B32] inline-flex items-center gap-1 shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${retryingLogId === log.id ? 'animate-spin' : ''}`} />
                  Retry
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Read-only Security & Environment Status */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#263B32]" />
          <h2 className="font-serif text-lg font-medium text-[#263B32]">
            Admin Security &amp; Environment Configuration
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#FCF9F3] border border-[#E8DDCC]">
            <p className="text-[#57534E]">Auth Mode</p>
            <p className="font-semibold text-[#263B32] capitalize mt-0.5">
              {envStatus.security.authMode === 'env'
                ? 'Environment variables'
                : envStatus.security.authMode === 'claimed'
                ? 'Claimed owner account'
                : 'Unconfigured'}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FCF9F3] border border-[#E8DDCC]">
            <p className="text-[#57534E]">Session Lifetime</p>
            <p className="font-semibold text-[#263B32] tabular-nums mt-0.5">
              {envStatus.security.sessionTtlHours} hours ({envStatus.security.activeSessionsCount} active)
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FCF9F3] border border-[#E8DDCC]">
            <p className="text-[#57534E]">Rate Limiting</p>
            <p className="font-semibold text-[#263B32] tabular-nums mt-0.5">
              {envStatus.security.rateLimitMaxAttempts} attempts / {envStatus.security.rateLimitWindowMinutes} min
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FCF9F3] border border-[#E8DDCC]">
            <p className="text-[#57534E]">Media Storage</p>
            <p className="font-semibold text-[#263B32] capitalize mt-0.5">
              {envStatus.mediaStorageProvider} (max {envStatus.maxVideoUploadMb} MB video)
            </p>
          </div>
        </div>

        {envStatus.security.isEphemeralStorage && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
            Running on serverless ephemeral storage (<code className="font-mono">/tmp</code>). Edits persist only inside the active function container until a hosted database (PostgreSQL / Supabase) is connected.
          </div>
        )}

        {envStatus.security.envHashConfigured && envStatus.security.envHashFormatValid === false && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
            <code className="font-mono">ADMIN_PASSWORD_HASH</code> does not look like a valid bcrypt or scrypt hash. Generate a fresh bcrypt hash locally using the command below and update your hosting environment variable.
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-[#E8DDCC]">
          <p className="text-xs font-semibold text-[#263B32]">
            Generate <code className="font-mono">ADMIN_PASSWORD_HASH</code> (bcrypt, run locally in Node.js)
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <code className="flex-1 p-3 rounded-lg bg-[#14251E] text-[#E8DDCC] text-[11px] font-mono overflow-x-auto">
              {HASH_COMMAND}
            </code>
            <button
              type="button"
              onClick={copyCommand}
              className="min-h-[42px] px-4 rounded-lg border border-[#B69A65] text-xs font-semibold text-[#263B32] inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
          </div>
          <p className="text-[11px] text-[#57534E]">
            Session secret (<code className="font-mono">SESSION_SECRET</code>):{' '}
            {envStatus.security.sessionSecretConfigured ? 'Configured' : 'Using ephemeral runtime secret — set SESSION_SECRET in production'}
          </p>
        </div>
      </section>

      {/* Team Administrators (Super Admin Only) */}
      {isSuperAdmin && (
        <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-[#263B32]" />
            <h2 className="font-serif text-lg font-medium text-[#263B32]">
              Administrator Accounts
            </h2>
          </div>

          <div className="divide-y divide-[#E8DDCC]/70 border border-[#E8DDCC] rounded-lg overflow-hidden">
            {admins.map((adm) => (
              <div
                key={adm.id}
                className="px-4 py-3 flex items-center justify-between gap-3 text-xs bg-[#FCF9F3]/60"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#263B32] truncate">
                    {adm.name} · <span className="font-normal text-[#57534E]">{adm.email}</span>
                  </p>
                  <p className="text-[11px] text-[#725B2C] uppercase tracking-[0.08em]">
                    {adm.role.replace('_', ' ')} · {adm.source === 'env' ? 'Environment' : 'Store DB'}
                  </p>
                </div>
                {adm.id !== 'env-super-admin' && adm.id !== 'claimed-super-admin' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAdmin(adm.id)}
                    aria-label={`Remove ${adm.email}`}
                    className="min-h-[34px] px-2.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>
            ))}
            {admins.length === 0 && (
              <p className="py-5 text-center text-xs text-[#57534E]">No additional administrator accounts loaded.</p>
            )}
          </div>

          <form onSubmit={handleCreateAdmin} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
            <input
              type="text"
              placeholder="Display name"
              value={adminForm.name}
              onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })}
              className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
            />
            <input
              type="email"
              required
              placeholder="Email address"
              value={adminForm.email}
              onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
              className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
            />
            <select
              value={adminForm.role}
              onChange={(e) => setAdminForm({ ...adminForm, role: e.target.value as AdminRole })}
              className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs font-medium text-[#263B32]"
            >
              <option value="staff">Staff (orders &amp; view)</option>
              <option value="admin">Admin (catalogue &amp; settings)</option>
              <option value="super_admin">Super Admin (full access)</option>
            </select>
            <input
              type="password"
              required
              minLength={10}
              placeholder="Password (min. 10 chars)"
              value={adminForm.password}
              onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
              className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
            />
            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                {adminErr && <span className="text-rose-700">{adminErr}</span>}
                {adminMsg && <span className="text-emerald-800">{adminMsg}</span>}
              </div>
              <button
                type="submit"
                disabled={creatingAdmin}
                className="min-h-[40px] px-4 rounded-lg bg-[#263B32] text-[#F8F5EF] text-xs font-semibold disabled:opacity-60"
              >
                {creatingAdmin ? 'Adding...' : 'Add Administrator'}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
