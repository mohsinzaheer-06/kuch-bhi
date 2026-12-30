import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Archive, Edit3, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { SafeImage } from '../SafeImage';
import { adminFetch, uploadAdminMedia } from './adminApi';
import { ConfirmDialog } from './ConfirmDialog';
import type { Category, Product } from '../../types';

interface CategoriesSectionProps {
  categories: Category[];
  products: Product[];
  onChanged: (message: string) => Promise<void>;
}

interface CategoryFormState {
  id?: string;
  name: string;
  description: string;
  image: string;
  sortOrder: string;
  active: boolean;
}

export function CategoriesSection({ categories, products, onChanged }: CategoriesSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CategoryFormState>({
    name: '',
    description: '',
    image: '',
    sortOrder: '1',
    active: true,
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const countFor = (catName: string) =>
    products.filter((p) => p.category.toLowerCase() === catName.toLowerCase()).length;

  const openCreate = () => {
    setForm({
      name: '',
      description: '',
      image: '',
      sortOrder: String(categories.length + 1),
      active: true,
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setForm({
      id: cat.id,
      name: cat.name,
      description: cat.description || '',
      image: cat.image || '',
      sortOrder: String(cat.sortOrder),
      active: cat.active,
    });
    setError('');
    setModalOpen(true);
  };

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    const res = await uploadAdminMedia(file, 'image');
    setUploading(false);
    e.target.value = '';
    if (!res.ok || !res.data?.url) {
      setError(res.error || 'Could not upload category image.');
      return;
    }
    setForm((prev) => ({ ...prev, image: res.data!.url }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Category name is required.');
      return;
    }
    setSaving(true);
    setError('');
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      image: form.image.trim(),
      sortOrder: Number(form.sortOrder) || 0,
      active: form.active,
    };
    const res = form.id
      ? await adminFetch(`/api/admin/categories/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      : await adminFetch('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Failed to save category.');
      return;
    }
    setModalOpen(false);
    await onChanged(form.id ? `Updated category "${payload.name}"` : `Created category "${payload.name}"`);
  };

  const toggleArchive = async (cat: Category) => {
    const nextArchived = !cat.archived;
    const res = await adminFetch(`/api/admin/categories/${cat.id}`, {
      method: 'PUT',
      body: JSON.stringify({ archived: nextArchived, active: !nextArchived }),
    });
    if (res.ok) {
      await onChanged(nextArchived ? `Archived "${cat.name}"` : `Restored "${cat.name}"`);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await adminFetch(`/api/admin/categories/${deleteTarget.id}`, { method: 'DELETE' });
    setDeleting(false);
    const name = deleteTarget.name;
    setDeleteTarget(null);
    if (res.ok) {
      await onChanged(`Deleted category "${name}"`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-[#57534E]">
          Changes to category visibility, images, and order sync live to the storefront.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[44px] px-5 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold hover:bg-[#10251D] inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Category
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const itemCount = countFor(cat.name);
          return (
            <div
              key={cat.id}
              className="bg-white border border-[#E8DDCC] rounded-xl overflow-hidden flex flex-col"
            >
              <div className="flex items-start gap-3.5 p-4 flex-1">
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#F6F3ED] shrink-0">
                  <SafeImage
                    src={cat.image}
                    alt={cat.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-base font-medium text-[#263B32] truncate">
                      {cat.name}
                    </h3>
                    <span className="text-[11px] text-[#57534E] tabular-nums shrink-0">
                      #{cat.sortOrder}
                    </span>
                  </div>
                  <p className="text-xs text-[#57534E] line-clamp-2">
                    {cat.description || 'No description'}
                  </p>
                  <p className="text-xs text-[#57534E] tabular-nums pt-0.5">
                    {itemCount} product{itemCount === 1 ? '' : 's'} ·{' '}
                    <span className={cat.archived ? 'text-stone-500' : cat.active ? 'text-emerald-800' : 'text-amber-800'}>
                      {cat.archived ? 'Archived' : cat.active ? 'Active' : 'Hidden'}
                    </span>
                  </p>
                </div>
              </div>
              <div className="px-4 py-2.5 border-t border-[#E8DDCC]/70 bg-[#FCF9F3] flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(cat)}
                  className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-[#263B32] hover:bg-[#E8DDCC]/60 inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => toggleArchive(cat)}
                  className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[#57534E] hover:bg-[#E8DDCC]/60 inline-flex items-center gap-1"
                >
                  {cat.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                  {cat.archived ? 'Restore' : 'Archive'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(cat)}
                  aria-label={`Delete ${cat.name}`}
                  className="min-w-[36px] min-h-[36px] rounded-lg text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#10251D]/55"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-[#E8DDCC] rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E8DDCC] bg-[#FCF9F3] flex items-center justify-between">
              <h2 className="font-serif text-xl font-medium text-[#263B32]">
                {form.id ? 'Edit Category' : 'Add Category'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#E8DDCC]/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#263B32] mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#263B32] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full p-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Display Order
                  </label>
                  <input
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm text-[#263B32] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.active}
                      onChange={(e) => setForm({ ...form, active: e.target.checked })}
                      className="w-4 h-4 accent-[#263B32]"
                    />
                    Visible on storefront
                  </label>
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#263B32]">Category Image</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.image}
                    onChange={(e) => setForm({ ...form, image: e.target.value })}
                    placeholder="/uploads/images/..."
                    className="flex-1 h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleUpload}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="h-10 px-3 rounded-lg border border-[#B69A65] text-xs font-semibold text-[#263B32] inline-flex items-center gap-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? '...' : 'Upload'}
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8DDCC]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-lg border border-[#E8DDCC] text-sm text-[#263B32]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Category"
        description={`Delete "${deleteTarget?.name}"? Existing products assigned to this category will keep their category label unchanged.`}
        confirmLabel="Delete Category"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
