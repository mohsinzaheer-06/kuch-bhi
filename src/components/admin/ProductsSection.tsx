import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Edit3,
  Film,
  ImagePlus,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatPKR } from '../../context/StoreContext';
import { SafeImage } from '../SafeImage';
import { adminFetch, uploadAdminMedia } from './adminApi';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  AvailabilityStatus,
  Category,
  CollectionGroup,
  Product,
  ProductVariant,
  ProductVideoAspectRatio,
} from '../../types';

interface ProductsSectionProps {
  products: Product[];
  categories: Category[];
  maxImageMb: number;
  maxVideoMb: number;
  onChanged: (message: string) => Promise<void>;
}

interface ProductFormState {
  id?: string;
  name: string;
  slug: string;
  sku: string;
  category: string;
  collection: CollectionGroup;
  gemstone: string;
  regularPrice: string;
  salePrice: string;
  stock: string;
  lowStockThreshold: string;
  shortDescription: string;
  description: string;
  sizesText: string;
  colorsText: string;
  variants: ProductVariant[];
  images: string[];
  videoUrl: string;
  videoThumbnailUrl: string;
  videoAspectRatio: ProductVideoAspectRatio;
  featured: boolean;
  isBestseller: boolean;
  availabilityStatus: AvailabilityStatus;
  seoTitle: string;
  seoDescription: string;
  materialAndCare: string;
  origin: string;
  mohsHardness: string;
  treatment: string;
  craftNote: string;
}

function emptyForm(defaultCategory: string): ProductFormState {
  return {
    name: '',
    slug: '',
    sku: '',
    category: defaultCategory || 'Gemstone Necklaces',
    collection: 'women',
    gemstone: 'Nephrite Jade',
    regularPrice: '',
    salePrice: '',
    stock: '10',
    lowStockThreshold: '5',
    shortDescription: '',
    description: '',
    sizesText: 'Standard',
    colorsText: 'Natural',
    variants: [],
    images: [],
    videoUrl: '',
    videoThumbnailUrl: '',
    videoAspectRatio: '9:16',
    featured: false,
    isBestseller: false,
    availabilityStatus: 'active',
    seoTitle: '',
    seoDescription: '',
    materialAndCare: 'Wipe gently with a soft dry cloth after wear.',
    origin: 'Authentic Natural Deposit',
    mohsHardness: '6.0 – 6.5 Mohs',
    treatment: 'Natural Untreated',
    craftNote: 'Hand-finished by Ash & Treasures artisans',
  };
}

function formFromProduct(p: Product): ProductFormState {
  const hasSale = Boolean(p.salePrice && p.originalPrice && p.salePrice < p.originalPrice);
  const regular = hasSale ? p.originalPrice! : p.price;
  const sale = hasSale ? String(p.salePrice) : '';

  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku || '',
    category: p.category,
    collection: p.collection,
    gemstone: p.gemstone,
    regularPrice: String(regular),
    salePrice: sale,
    stock: String(p.stock),
    lowStockThreshold: String(p.lowStockThreshold ?? 5),
    shortDescription: p.shortDescription || '',
    description: p.description || '',
    sizesText: (p.sizes || []).join(', '),
    colorsText: (p.colors || []).join(', '),
    variants: p.variants ? p.variants.map((v) => ({ ...v })) : [],
    images: [...(p.images || [])],
    videoUrl: p.videoUrl || '',
    videoThumbnailUrl: p.videoThumbnailUrl || '',
    videoAspectRatio: p.videoAspectRatio || '9:16',
    featured: Boolean(p.featured),
    isBestseller: Boolean(p.isBestseller),
    availabilityStatus: p.availabilityStatus || 'active',
    seoTitle: p.seoTitle || '',
    seoDescription: p.seoDescription || '',
    materialAndCare: p.materialAndCare || '',
    origin: p.provenance?.origin || '',
    mohsHardness: p.provenance?.mohsHardness || '',
    treatment: p.provenance?.treatment || '',
    craftNote: p.provenance?.craftNote || '',
  };
}

export function ProductsSection({
  products,
  categories,
  maxImageMb,
  maxVideoMb,
  onChanged,
}: ProductsSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AvailabilityStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<ProductFormState>(() => emptyForm(categories[0]?.name || 'Gemstone Necklaces'));
  const [newImageUrl, setNewImageUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingLabel, setUploadingLabel] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);

  const categoryNames = useMemo(() => {
    const set = new Set<string>(categories.map((c) => c.name));
    products.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [categories, products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const st = p.availabilityStatus || 'active';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        p.gemstone.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, statusFilter, categoryFilter]);

  const openCreate = () => {
    setForm(emptyForm(categories[0]?.name || 'Gemstone Necklaces'));
    setFormError('');
    setNewImageUrl('');
    setEditorOpen(true);
  };

  const openEdit = (p: Product) => {
    setForm(formFromProduct(p));
    setFormError('');
    setNewImageUrl('');
    setEditorOpen(true);
  };

  const handleImageFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFormError('');
    for (const file of Array.from(files)) {
      setUploadingLabel(`Uploading ${file.name}...`);
      setUploadProgress(5);
      const res = await uploadAdminMedia(file, 'image', (pct) => setUploadProgress(pct));
      if (!res.ok || !res.data?.url) {
        setFormError(res.error || `Failed to upload ${file.name}.`);
        break;
      }
      setForm((prev) => ({ ...prev, images: [...prev.images, res.data!.url] }));
    }
    setUploadProgress(null);
    setUploadingLabel('');
    e.target.value = '';
  };

  const handleVideoFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setUploadingLabel(`Uploading video ${file.name}...`);
    setUploadProgress(5);
    const res = await uploadAdminMedia(file, 'video', (pct) => setUploadProgress(pct));
    setUploadProgress(null);
    setUploadingLabel('');
    e.target.value = '';
    if (!res.ok || !res.data?.url) {
      setFormError(res.error || 'Video upload failed.');
      return;
    }
    setForm((prev) => ({ ...prev, videoUrl: res.data!.url }));
  };

  const handleThumbUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setUploadingLabel(`Uploading thumbnail...`);
    setUploadProgress(5);
    const res = await uploadAdminMedia(file, 'image', (pct) => setUploadProgress(pct));
    setUploadProgress(null);
    setUploadingLabel('');
    e.target.value = '';
    if (!res.ok || !res.data?.url) {
      setFormError(res.error || 'Thumbnail upload failed.');
      return;
    }
    setForm((prev) => ({ ...prev, videoThumbnailUrl: res.data!.url }));
  };

  const moveImage = (index: number, direction: -1 | 1) => {
    setForm((prev) => {
      const next = [...prev.images];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, images: next };
    });
  };

  const addImageUrl = () => {
    const trimmed = newImageUrl.trim();
    if (!trimmed) return;
    setForm((prev) => ({ ...prev, images: [...prev.images, trimmed] }));
    setNewImageUrl('');
  };

  const addVariant = () => {
    setForm((prev) => ({
      ...prev,
      variants: [
        ...prev.variants,
        {
          id: `var-${Date.now().toString().slice(-5)}`,
          label: '',
          sku: '',
          size: '',
          color: '',
          stock: 0,
        },
      ],
    }));
  };

  const updateVariant = (idx: number, patch: Partial<ProductVariant>) => {
    setForm((prev) => {
      const next = [...prev.variants];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, variants: next };
    });
  };

  const removeVariant = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const regPrice = Number(form.regularPrice);
    if (!form.name.trim() || !form.category.trim() || !form.gemstone.trim()) {
      setFormError('Name, category, and gemstone type are required.');
      return;
    }
    if (!Number.isFinite(regPrice) || regPrice <= 0) {
      setFormError('Regular price (PKR) must be greater than zero.');
      return;
    }
    if (form.salePrice.trim() && Number(form.salePrice) >= regPrice) {
      setFormError('Sale price must be lower than the regular price.');
      return;
    }

    const sizes = form.sizesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const colors = form.colorsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim() || undefined,
      sku: form.sku.trim() || undefined,
      category: form.category.trim(),
      collection: form.collection,
      gemstone: form.gemstone.trim(),
      regularPrice: regPrice,
      salePrice: form.salePrice.trim() ? Number(form.salePrice) : null,
      stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
      lowStockThreshold: Math.max(0, Math.floor(Number(form.lowStockThreshold) || 0)),
      shortDescription: form.shortDescription.trim(),
      description: form.description.trim(),
      sizes: sizes.length > 0 ? sizes : ['Standard'],
      colors: colors.length > 0 ? colors : ['Natural'],
      variants: form.variants.filter((v) => v.label.trim()),
      images: form.images,
      videoUrl: form.videoUrl.trim() || '',
      videoThumbnailUrl: form.videoUrl.trim() ? form.videoThumbnailUrl.trim() || '' : '',
      videoAspectRatio: form.videoAspectRatio,
      featured: form.featured,
      isBestseller: form.isBestseller,
      availabilityStatus: form.availabilityStatus,
      seoTitle: form.seoTitle.trim(),
      seoDescription: form.seoDescription.trim(),
      materialAndCare: form.materialAndCare.trim(),
      provenance: {
        origin: form.origin.trim(),
        mohsHardness: form.mohsHardness.trim(),
        treatment: form.treatment.trim(),
        craftNote: form.craftNote.trim(),
      },
    };

    setSaving(true);
    const res = form.id
      ? await adminFetch<{ product: Product }>(`/api/admin/products/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      : await adminFetch<{ product: Product }>('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error || 'Could not save product.');
      return;
    }

    setEditorOpen(false);
    await onChanged(form.id ? `Updated "${form.name.trim()}"` : `Created "${form.name.trim()}"`);
  };

  const handleStatusToggle = async (product: Product, nextStatus: AvailabilityStatus) => {
    setStatusBusyId(product.id);
    const res = await adminFetch(`/api/admin/products/${product.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ availabilityStatus: nextStatus }),
    });
    setStatusBusyId(null);
    if (res.ok) {
      await onChanged(`Set "${product.name}" to ${nextStatus}`);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await adminFetch<{ deleted: boolean; preservedOrderCount: number }>(
      `/api/admin/products/${deleteTarget.id}`,
      { method: 'DELETE' }
    );
    setDeleting(false);
    const name = deleteTarget.name;
    setDeleteTarget(null);
    if (res.ok) {
      const note =
        res.data?.preservedOrderCount && res.data.preservedOrderCount > 0
          ? ` (${res.data.preservedOrderCount} historical orders preserved)`
          : '';
      await onChanged(`Deleted "${name}"${note}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#57534E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, or gemstone..."
              className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#E8DDCC] bg-white text-sm focus:outline-none focus:border-[#B69A65]"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-white text-sm text-[#263B32] focus:outline-none focus:border-[#B69A65]"
          >
            <option value="all">All Categories</option>
            {categoryNames.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AvailabilityStatus)}
            aria-label="Filter by availability"
            className="h-11 px-3 rounded-lg border border-[#E8DDCC] bg-white text-sm text-[#263B32] focus:outline-none focus:border-[#B69A65]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="min-h-[44px] px-5 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold hover:bg-[#10251D] transition-colors inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Results count */}
      <p className="text-xs text-[#57534E] tabular-nums">
        Showing {filteredProducts.length} of {products.length} products
      </p>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-[#E8DDCC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E8DDCC] bg-[#FCF9F3] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57534E]">
                <th className="py-3 pl-5 pr-3">Product</th>
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3 text-right">Price</th>
                <th className="py-3 px-3 text-right">Stock</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8DDCC]/70">
              {filteredProducts.map((p) => {
                const st = p.availabilityStatus || 'active';
                const low = p.stock > 0 && p.stock <= (p.lowStockThreshold ?? 5);
                const out = p.stock <= 0;
                return (
                  <tr key={p.id} className="hover:bg-[#FCF9F3]/70 transition-colors">
                    <td className="py-3 pl-5 pr-3">
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#F6F3ED] shrink-0 relative">
                          <SafeImage
                            src={p.images[0] || ''}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                          {p.videoUrl && (
                            <span
                              title="Includes video"
                              className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded bg-[#10251D]/80 flex items-center justify-center"
                            >
                              <Film className="w-2.5 h-2.5 text-[#F8F5EF]" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#252525] truncate max-w-[240px]">
                            {p.name}
                          </p>
                          <p className="text-xs text-[#57534E] truncate">
                            {p.gemstone}
                            {p.featured && (
                              <span className="inline-flex items-center gap-0.5 ml-2 text-[#725B2C]">
                                <Star className="w-3 h-3 fill-current" />
                                Featured
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs font-mono text-[#57534E] whitespace-nowrap">
                      {p.sku || '—'}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#57534E] whitespace-nowrap">
                      {p.category}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-[#263B32]">{formatPKR(p.price)}</span>
                      {p.originalPrice && p.originalPrice > p.price && (
                        <span className="block text-[11px] text-[#57534E] line-through">
                          {formatPKR(p.originalPrice)}
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-3 text-right tabular-nums text-sm font-medium whitespace-nowrap ${
                        out ? 'text-rose-700' : low ? 'text-amber-800' : 'text-[#252525]'
                      }`}
                    >
                      {p.stock}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-xs capitalize text-[#252525]">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            st === 'active'
                              ? 'bg-emerald-700'
                              : st === 'draft'
                              ? 'bg-amber-500'
                              : 'bg-stone-400'
                          }`}
                        />
                        {st}
                      </span>
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Edit ${p.name}`}
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[#263B32] hover:bg-[#E8DDCC]/50"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {st !== 'archived' ? (
                          <button
                            type="button"
                            disabled={statusBusyId === p.id}
                            onClick={() => handleStatusToggle(p, 'archived')}
                            aria-label={`Archive ${p.name}`}
                            title="Archive"
                            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[#57534E] hover:bg-[#E8DDCC]/50"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={statusBusyId === p.id}
                            onClick={() => handleStatusToggle(p, 'active')}
                            aria-label={`Restore ${p.name}`}
                            title="Restore to active"
                            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[#263B32] hover:bg-[#E8DDCC]/50"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={`Delete ${p.name}`}
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#57534E]">
                    No products match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {filteredProducts.map((p) => {
          const st = p.availabilityStatus || 'active';
          return (
            <div
              key={p.id}
              className="bg-white border border-[#E8DDCC] rounded-xl p-4 space-y-3"
            >
              <div className="flex gap-3">
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#F6F3ED] shrink-0">
                  <SafeImage
                    src={p.images[0] || ''}
                    alt={p.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="font-medium text-sm text-[#263B32] line-clamp-2">{p.name}</p>
                  <p className="text-xs text-[#57534E] tabular-nums">
                    {p.sku || '—'} · {p.category}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-semibold text-[#263B32]">{formatPKR(p.price)}</span>
                    <span className="text-[#57534E]">
                      {p.stock} in stock · <span className="capitalize">{st}</span>
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#E8DDCC]/70">
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="flex-1 min-h-[44px] rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32] inline-flex items-center justify-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleStatusToggle(p, st === 'archived' ? 'active' : 'archived')}
                  className="min-h-[44px] px-3 rounded-lg border border-[#E8DDCC] text-xs font-medium text-[#57534E]"
                >
                  {st === 'archived' ? 'Restore' : 'Archive'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(p)}
                  aria-label={`Delete ${p.name}`}
                  className="min-w-[44px] min-h-[44px] rounded-lg border border-rose-200 text-rose-700 inline-flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Product Editor Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#10251D]/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl max-h-[92vh] bg-white border border-[#E8DDCC] rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E8DDCC] flex items-center justify-between gap-3 shrink-0 bg-[#FCF9F3]">
              <h2 className="font-serif text-xl font-medium text-[#263B32]">
                {form.id ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close editor"
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#E8DDCC]/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-6">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {formError}
                </div>
              )}

              {/* Basics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    SKU
                  </label>
                  <input
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="Auto-generated if blank"
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm font-mono focus:outline-none focus:border-[#B69A65]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="Auto-generated from name"
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Category *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  >
                    {categoryNames.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Collection *
                  </label>
                  <select
                    value={form.collection}
                    onChange={(e) =>
                      setForm({ ...form, collection: e.target.value as CollectionGroup })
                    }
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  >
                    <option value="women">Women&apos;s Collection</option>
                    <option value="men">Men&apos;s Collection</option>
                    <option value="unisex">Unisex</option>
                    <option value="stone-art">Stone Art &amp; Wellness</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Gemstone / Mineral *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.gemstone}
                    onChange={(e) => setForm({ ...form, gemstone: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Regular Price (PKR) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={form.regularPrice}
                    onChange={(e) => setForm({ ...form, regularPrice: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Sale Price (PKR, optional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.salePrice}
                    onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                    placeholder="Must be lower than regular"
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums focus:outline-none focus:border-[#B69A65]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Stock Quantity
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Low-Stock Alert Threshold
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.lowStockThreshold}
                    onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm tabular-nums focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Availability Status
                  </label>
                  <select
                    value={form.availabilityStatus}
                    onChange={(e) =>
                      setForm({ ...form, availabilityStatus: e.target.value as AvailabilityStatus })
                    }
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  >
                    <option value="active">Active (Visible on Storefront)</option>
                    <option value="draft">Draft (Hidden)</option>
                    <option value="archived">Archived (Hidden)</option>
                  </select>
                </div>
              </div>

              {/* Flags */}
              <div className="flex flex-wrap gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-[#263B32] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                    className="w-4 h-4 accent-[#263B32]"
                  />
                  Featured on homepage
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-[#263B32] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isBestseller}
                    onChange={(e) => setForm({ ...form, isBestseller: e.target.checked })}
                    className="w-4 h-4 accent-[#263B32]"
                  />
                  Mark as Bestseller
                </label>
              </div>

              {/* Descriptions */}
              <div className="grid grid-cols-1 gap-4 pt-4 border-t border-[#E8DDCC]">
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Short Description
                  </label>
                  <input
                    type="text"
                    value={form.shortDescription}
                    onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                    className="w-full h-11 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Full Description
                  </label>
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full p-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
              </div>

              {/* Media Upload & Reordering */}
              <div className="space-y-4 pt-4 border-t border-[#E8DDCC]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-base font-medium text-[#263B32]">
                      Images &amp; Product Video
                    </h3>
                    <p className="text-xs text-[#57534E]">
                      Max {maxImageMb} MB per image · Max {maxVideoMb} MB per MP4/WebM video
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      onChange={handleImageFileUpload}
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="min-h-[40px] px-3.5 rounded-lg border border-[#B69A65] text-xs font-semibold text-[#263B32] hover:bg-[#FCF9F3] inline-flex items-center gap-1.5"
                    >
                      <ImagePlus className="w-4 h-4" />
                      Upload Images
                    </button>
                  </div>
                </div>

                {uploadProgress !== null && (
                  <div className="space-y-1">
                    <p className="text-xs text-[#57534E] tabular-nums">
                      {uploadingLabel} {uploadProgress}%
                    </p>
                    <div className="w-full h-1.5 rounded-full bg-[#E8DDCC] overflow-hidden">
                      <div
                        className="h-full bg-[#263B32] transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    placeholder="Or paste an image URL (/uploads/... or https://...)"
                    className="flex-1 h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs focus:outline-none focus:border-[#B69A65]"
                  />
                  <button
                    type="button"
                    onClick={addImageUrl}
                    className="h-10 px-3.5 rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32] hover:bg-[#F6F3ED]"
                  >
                    Add URL
                  </button>
                </div>

                {form.images.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {form.images.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="border border-[#E8DDCC] rounded-xl overflow-hidden bg-[#FCF9F3]"
                      >
                        <div className="aspect-square bg-[#F6F3ED] relative">
                          <SafeImage src={url} alt={`Product ${idx + 1}`} className="w-full h-full object-cover" />
                          {idx === 0 && (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#263B32]/85 text-[10px] font-semibold text-white">
                              Primary
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between px-1.5 py-1 border-t border-[#E8DDCC]">
                          <div className="flex gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveImage(idx, -1)}
                              aria-label="Move image earlier"
                              className="w-7 h-7 flex items-center justify-center rounded text-[#263B32] hover:bg-[#E8DDCC]/60 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === form.images.length - 1}
                              onClick={() => moveImage(idx, 1)}
                              aria-label="Move image later"
                              className="w-7 h-7 flex items-center justify-center rounded text-[#263B32] hover:bg-[#E8DDCC]/60 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                images: prev.images.filter((_, i) => i !== idx),
                              }))
                            }
                            aria-label="Remove image"
                            className="w-7 h-7 flex items-center justify-center rounded text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Video */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#263B32]">
                      Product Video URL (optional)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={form.videoUrl}
                        onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
                        placeholder="/uploads/videos/..."
                        className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
                      />
                      <input
                        ref={videoInputRef}
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        className="hidden"
                        onChange={handleVideoFileUpload}
                      />
                      <button
                        type="button"
                        onClick={() => videoInputRef.current?.click()}
                        className="h-10 px-3 rounded-lg border border-[#B69A65] text-xs font-semibold text-[#263B32] inline-flex items-center gap-1 shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#263B32]">
                      Video Thumbnail URL (optional)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={form.videoThumbnailUrl}
                        onChange={(e) => setForm({ ...form, videoThumbnailUrl: e.target.value })}
                        placeholder="/uploads/images/..."
                        className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
                      />
                      <input
                        ref={thumbInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={handleThumbUpload}
                      />
                      <button
                        type="button"
                        onClick={() => thumbInputRef.current?.click()}
                        className="h-10 px-3 rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32] shrink-0"
                      >
                        Upload
                      </button>
                    </div>
                  </div>
                </div>
                {form.videoUrl && (
                  <div className="flex items-start gap-4">
                    <video
                      src={form.videoUrl}
                      poster={form.videoThumbnailUrl || undefined}
                      controls
                      className="w-40 rounded-lg border border-[#E8DDCC] bg-black"
                    />
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-[#263B32]">
                        Aspect Ratio
                      </label>
                      <select
                        value={form.videoAspectRatio}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            videoAspectRatio: e.target.value as ProductVideoAspectRatio,
                          })
                        }
                        className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
                      >
                        <option value="9:16">9:16 Vertical</option>
                        <option value="4:5">4:5 Portrait</option>
                        <option value="3:4">3:4 Editorial</option>
                        <option value="1:1">1:1 Square</option>
                        <option value="16:9">16:9 Landscape</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, videoUrl: '', videoThumbnailUrl: '' })}
                        className="block text-xs text-rose-700 underline"
                      >
                        Remove video
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Options & Variants */}
              <div className="space-y-4 pt-4 border-t border-[#E8DDCC]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      Sizes (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={form.sizesText}
                      onChange={(e) => setForm({ ...form, sizesText: e.target.value })}
                      placeholder="16 in, 18 in, 20 in"
                      className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      Colors / Finishes (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={form.colorsText}
                      onChange={(e) => setForm({ ...form, colorsText: e.target.value })}
                      placeholder="Natural Green, 925 Silver"
                      className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#263B32]">
                      Detailed Variants (optional)
                    </span>
                    <button
                      type="button"
                      onClick={addVariant}
                      className="text-xs font-semibold text-[#725B2C] hover:text-[#263B32] inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Variant
                    </button>
                  </div>
                  {form.variants.map((v, idx) => (
                    <div
                      key={v.id}
                      className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center"
                    >
                      <input
                        type="text"
                        placeholder="Label"
                        value={v.label}
                        onChange={(e) => updateVariant(idx, { label: e.target.value })}
                        className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Size"
                        value={v.size || ''}
                        onChange={(e) => updateVariant(idx, { size: e.target.value })}
                        className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs"
                      />
                      <input
                        type="number"
                        placeholder="Price override"
                        value={v.price ?? ''}
                        onChange={(e) =>
                          updateVariant(idx, {
                            price: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs tabular-nums"
                      />
                      <input
                        type="number"
                        min="0"
                        placeholder="Stock"
                        value={v.stock}
                        onChange={(e) => updateVariant(idx, { stock: Number(e.target.value) || 0 })}
                        className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => removeVariant(idx)}
                        className="h-9 px-2.5 rounded-lg text-xs text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* SEO & Provenance */}
              <div className="space-y-4 pt-4 border-t border-[#E8DDCC]">
                <h3 className="font-serif text-base font-medium text-[#263B32]">
                  Provenance &amp; SEO Metadata
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      Origin
                    </label>
                    <input
                      type="text"
                      value={form.origin}
                      onChange={(e) => setForm({ ...form, origin: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      Mohs Hardness
                    </label>
                    <input
                      type="text"
                      value={form.mohsHardness}
                      onChange={(e) => setForm({ ...form, mohsHardness: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      SEO Title
                    </label>
                    <input
                      type="text"
                      value={form.seoTitle}
                      onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#263B32] mb-1">
                      SEO Meta Description
                    </label>
                    <input
                      type="text"
                      value={form.seoDescription}
                      onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#263B32] mb-1">
                    Care Instructions
                  </label>
                  <input
                    type="text"
                    value={form.materialAndCare}
                    onChange={(e) => setForm({ ...form, materialAndCare: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-[#E8DDCC]">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg border border-[#E8DDCC] text-sm font-medium text-[#263B32] hover:bg-[#F6F3ED]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadProgress !== null}
                  className="min-h-[44px] px-6 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold hover:bg-[#10251D] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        description={`Delete "${deleteTarget?.name}" from the storefront catalogue? Historical orders referencing this piece will keep their original line-item snapshot.`}
        confirmLabel="Delete Product"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
