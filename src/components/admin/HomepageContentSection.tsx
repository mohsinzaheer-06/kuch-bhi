import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { adminFetch } from './adminApi';
import type { GemstoneShowcaseCard, Product, StoreContent } from '../../types';

interface HomepageContentSectionProps {
  storeContent: StoreContent;
  products: Product[];
  onChanged: (message: string) => Promise<void>;
}

export function HomepageContentSection({
  storeContent,
  products,
  onChanged,
}: HomepageContentSectionProps) {
  const [announcements, setAnnouncements] = useState<string[]>([...storeContent.announcements]);
  const [hero, setHero] = useState({ ...storeContent.hero });
  const [promo, setPromo] = useState({ ...storeContent.promotionalBanner });
  const [featuredIds, setFeaturedIds] = useState<string[]>([...storeContent.featuredProductIds]);
  const [gemCards, setGemCards] = useState<GemstoneShowcaseCard[]>(
    storeContent.gemstoneCards.map((c) => ({ ...c }))
  );
  const [shippingSummary, setShippingSummary] = useState(storeContent.shippingPolicySummary);
  const [returnSummary, setReturnSummary] = useState(storeContent.returnPolicySummary);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggleFeatured = (id: string) => {
    setFeaturedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const updateGemCard = (idx: number, patch: Partial<GemstoneShowcaseCard>) => {
    setGemCards((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const res = await adminFetch('/api/admin/content', {
      method: 'PUT',
      body: JSON.stringify({
        announcements: announcements.map((a) => a.trim()).filter(Boolean),
        hero,
        promotionalBanner: promo,
        featuredProductIds: featuredIds,
        gemstoneCards: gemCards,
        shippingPolicySummary: shippingSummary,
        returnPolicySummary: returnSummary,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not save homepage content.');
      return;
    }
    await onChanged('Saved homepage & storefront content');
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Announcement Bar */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-medium text-[#263B32]">Announcement Bar</h2>
            <p className="text-xs text-[#57534E]">Messages rotated at the top of the storefront header</p>
          </div>
          <button
            type="button"
            onClick={() => setAnnouncements((prev) => [...prev, ''])}
            className="min-h-[36px] px-3 rounded-lg border border-[#E8DDCC] text-xs font-semibold text-[#263B32] inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Line
          </button>
        </div>
        <div className="space-y-2.5">
          {announcements.map((line, idx) => (
            <div key={idx} className="flex gap-2">
              <input
                type="text"
                value={line}
                onChange={(e) =>
                  setAnnouncements((prev) => prev.map((a, i) => (i === idx ? e.target.value : a)))
                }
                className="flex-1 h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
              />
              <button
                type="button"
                disabled={announcements.length <= 1}
                onClick={() => setAnnouncements((prev) => prev.filter((_, i) => i !== idx))}
                aria-label="Remove announcement"
                className="w-10 h-10 rounded-lg text-rose-700 hover:bg-rose-50 flex items-center justify-center disabled:opacity-30"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Hero Section */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-serif text-lg font-medium text-[#263B32]">Homepage Hero Campaign</h2>
          <p className="text-xs text-[#57534E]">Updates the full-screen video banner headline, copy, CTA, and media paths</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">Eyebrow Label</label>
            <input
              type="text"
              value={hero.eyebrow}
              onChange={(e) => setHero({ ...hero, eyebrow: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">Headline</label>
            <input
              type="text"
              value={hero.headline}
              onChange={(e) => setHero({ ...hero, headline: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#263B32] mb-1">Description</label>
            <input
              type="text"
              value={hero.description}
              onChange={(e) => setHero({ ...hero, description: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">CTA Button Label</label>
            <input
              type="text"
              value={hero.ctaLabel}
              onChange={(e) => setHero({ ...hero, ctaLabel: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">CTA Link</label>
            <input
              type="text"
              value={hero.ctaLink}
              onChange={(e) => setHero({ ...hero, ctaLink: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">Desktop Video URL</label>
            <input
              type="text"
              value={hero.desktopVideoUrl}
              onChange={(e) => setHero({ ...hero, desktopVideoUrl: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">Mobile Video URL</label>
            <input
              type="text"
              value={hero.mobileVideoUrl}
              onChange={(e) => setHero({ ...hero, mobileVideoUrl: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#263B32] mb-1">Poster Fallback Image URL</label>
            <input
              type="text"
              value={hero.posterImageUrl}
              onChange={(e) => setHero({ ...hero, posterImageUrl: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-xs font-mono"
            />
          </div>
        </div>
      </section>

      {/* Promotional Banner */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-medium text-[#263B32]">Promotional Banner</h2>
            <p className="text-xs text-[#57534E]">Optional mid-page seasonal campaign banner on the homepage</p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#263B32] cursor-pointer">
            <input
              type="checkbox"
              checked={promo.enabled}
              onChange={(e) => setPromo({ ...promo, enabled: e.target.checked })}
              className="w-4 h-4 accent-[#263B32]"
            />
            Enabled
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="text"
            placeholder="Eyebrow label"
            value={promo.label}
            onChange={(e) => setPromo({ ...promo, label: e.target.value })}
            className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
          />
          <input
            type="text"
            placeholder="Headline"
            value={promo.headline}
            onChange={(e) => setPromo({ ...promo, headline: e.target.value })}
            className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
          />
          <input
            type="text"
            placeholder="Description"
            value={promo.description}
            onChange={(e) => setPromo({ ...promo, description: e.target.value })}
            className="sm:col-span-2 h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
          />
          <input
            type="text"
            placeholder="CTA Label"
            value={promo.ctaLabel}
            onChange={(e) => setPromo({ ...promo, ctaLabel: e.target.value })}
            className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
          />
          <input
            type="text"
            placeholder="CTA Link (/shop)"
            value={promo.ctaLink}
            onChange={(e) => setPromo({ ...promo, ctaLink: e.target.value })}
            className="h-10 px-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
          />
        </div>
      </section>

      {/* Featured Products Selection */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-3">
        <div>
          <h2 className="font-serif text-lg font-medium text-[#263B32]">Featured Homepage Products</h2>
          <p className="text-xs text-[#57534E]">
            Selected pieces prioritized in the homepage featured showcase ({featuredIds.length} selected)
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
          {products.map((p) => (
            <label
              key={p.id}
              className="flex items-center gap-2.5 p-2.5 rounded-lg border border-[#E8DDCC]/80 hover:bg-[#FCF9F3] cursor-pointer text-xs"
            >
              <input
                type="checkbox"
                checked={featuredIds.includes(p.id)}
                onChange={() => toggleFeatured(p.id)}
                className="w-4 h-4 accent-[#263B32] shrink-0"
              />
              <span className="truncate font-medium text-[#252525]">{p.name}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Gemstone Showcase Cards */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
        <h2 className="font-serif text-lg font-medium text-[#263B32]">Gemstone Guide Cards</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {gemCards.map((card, idx) => (
            <div key={card.id} className="p-4 rounded-xl border border-[#E8DDCC] bg-[#FCF9F3] space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={card.name}
                  onChange={(e) => updateGemCard(idx, { name: e.target.value })}
                  placeholder="Gemstone name"
                  className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-white text-xs font-semibold"
                />
                <input
                  type="text"
                  value={card.hardness}
                  onChange={(e) => updateGemCard(idx, { hardness: e.target.value })}
                  placeholder="Hardness"
                  className="h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-white text-xs"
                />
              </div>
              <input
                type="text"
                value={card.origin}
                onChange={(e) => updateGemCard(idx, { origin: e.target.value })}
                placeholder="Origin"
                className="w-full h-9 px-2.5 rounded-lg border border-[#E8DDCC] bg-white text-xs"
              />
              <textarea
                rows={2}
                value={card.description}
                onChange={(e) => updateGemCard(idx, { description: e.target.value })}
                className="w-full p-2.5 rounded-lg border border-[#E8DDCC] bg-white text-xs"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Policy Summaries */}
      <section className="bg-white border border-[#E8DDCC] rounded-xl p-5 space-y-4">
        <h2 className="font-serif text-lg font-medium text-[#263B32]">Shipping &amp; Return Summaries</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">
              Shipping Policy Summary
            </label>
            <textarea
              rows={2}
              value={shippingSummary}
              onChange={(e) => setShippingSummary(e.target.value)}
              className="w-full p-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#263B32] mb-1">
              Return Policy Summary
            </label>
            <textarea
              rows={2}
              value={returnSummary}
              onChange={(e) => setReturnSummary(e.target.value)}
              className="w-full p-3 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-sm"
            />
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="min-h-[46px] px-7 rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold hover:bg-[#10251D] disabled:opacity-60"
        >
          {saving ? 'Saving Content...' : 'Save Homepage Content'}
        </button>
      </div>
    </form>
  );
}
