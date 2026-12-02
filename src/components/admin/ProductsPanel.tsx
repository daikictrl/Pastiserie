import { useState, useMemo, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash2, Search, X, Check, Loader2, Sparkles, ChevronDown } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { translateProduct, generateDescription } from '../../lib/translate';
import type { ProductRow } from '../../lib/database.types';
import { ImageUploadField } from './ImageUploadField';

interface ProductsPanelProps {
  products: ProductRow[];
  onRefresh: () => Promise<void>;
  onNotify: (
    type: 'success' | 'error',
    message: string,
    options?: { politeness?: 'polite' | 'assertive' }
  ) => void;
}

interface ProductFormState {
  category: 'sweet_pastry' | 'savory_catering';
  title: string;
  description: string;
  badge: string;
  otherTitle: string;
  otherDescription: string;
  otherBadge: string;
  price_formatted: string;
  image_url: string;
  sort_order: string;
  is_active: boolean;
}

const emptyProduct: ProductFormState = {
  category: 'sweet_pastry',
  title: '',
  description: '',
  badge: '',
  otherTitle: '',
  otherDescription: '',
  otherBadge: '',
  price_formatted: 'Sur commande',
  image_url: '',
  sort_order: '1',
  is_active: true,
};

export function ProductsPanel({ products, onRefresh, onNotify }: ProductsPanelProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [categoryFilter, setCategoryFilter] = useState<'all' | 'sweet_pastry' | 'savory_catering'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [form, setForm] = useState<ProductFormState>(emptyProduct);
  const [showOtherLang, setShowOtherLang] = useState(false);
  const [otherLangEdited, setOtherLangEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.title_fr.toLowerCase().includes(q) ||
        p.title_en.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, search]);

  const openCreate = () => {
    if (categoryFilter === 'all') return;
    setEditing(null);
    setShowOtherLang(false);
    setOtherLangEdited(false);
    setForm({
      ...emptyProduct,
      category: categoryFilter,
      sort_order: String(products.filter((p) => p.category === categoryFilter).length + 1),
    });
    setModalOpen(true);
  };

  const openEdit = (item: ProductRow) => {
    setEditing(item);
    setShowOtherLang(false);
    setOtherLangEdited(false);
    setForm({
      category: item.category,
      title: isFr ? item.title_fr : item.title_en,
      description: isFr ? item.description_fr : item.description_en,
      badge: (isFr ? item.badge_fr : item.badge_en) || '',
      otherTitle: isFr ? item.title_en : item.title_fr,
      otherDescription: isFr ? item.description_en : item.description_fr,
      otherBadge: (isFr ? item.badge_en : item.badge_fr) || '',
      price_formatted: item.price_formatted,
      image_url: item.image_url,
      sort_order: String(item.sort_order),
      is_active: item.is_active,
    });
    setModalOpen(true);
  };

  const slugify = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const buildUniqueSlug = async (baseText: string): Promise<string> => {
    const base = slugify(baseText) || `item-${Date.now()}`;
    const sqlEscapedBase = base
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_');
    const postgrestEscapedBase = sqlEscapedBase
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');

    const { data, error } = await supabase
      .from('products')
      .select('slug')
      .or(`slug.ilike."${postgrestEscapedBase}",slug.ilike."${postgrestEscapedBase}-%"`);

    if (error) throw error;

    const existing = new Set(
      ((data || []) as Pick<ProductRow, 'slug'>[]).map((p) => p.slug.toLowerCase())
    );
    if (!existing.has(base)) return base;
    let suffix = 2;
    while (existing.has(`${base}-${suffix}`)) {
      suffix += 1;
    }
    return `${base}-${suffix}`;
  };

  const handleGenerateDescription = async () => {
    const titleTrimmed = form.title.trim();
    if (!titleTrimmed) {
      onNotify('error', t('admin.common.enterTitleFirst'), { politeness: 'polite' });
      return;
    }

    setGeneratingDesc(true);
    try {
      const existingExamples = products
        .filter((item) => item.category === form.category && item.id !== editing?.id)
        .map((item) => (isFr ? item.description_fr : item.description_en))
        .filter(Boolean)
        .slice(0, 4);

      const generated = await generateDescription({
        entityType: 'product',
        title: titleTrimmed,
        currentDescription: form.description.trim(),
        priceFormatted: form.price_formatted.trim(),
        category: form.category,
        sourceLang: isFr ? 'fr' : 'en',
        existingExamples,
      });

      setForm((prev) => ({ ...prev, description: generated }));
      onNotify('success', t('admin.common.aiDescriptionGenerated'));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.products.toastSaveError'));
    } finally {
      setGeneratingDesc(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.image_url.trim()) {
      onNotify('error', t('admin.products.imageRequired'), { politeness: 'polite' });
      return;
    }

    setSaving(true);
    try {
      const titleTrimmed = form.title.trim();
      const descTrimmed = form.description.trim();
      const badgeTrimmed = form.badge.trim();

      let title_fr = isFr ? titleTrimmed : form.otherTitle.trim();
      let title_en = isFr ? form.otherTitle.trim() : titleTrimmed;
      let description_fr = isFr ? descTrimmed : form.otherDescription.trim();
      let description_en = isFr ? form.otherDescription.trim() : descTrimmed;
      let badge_fr: string | null = (isFr ? badgeTrimmed : form.otherBadge.trim()) || null;
      let badge_en: string | null = (isFr ? form.otherBadge.trim() : badgeTrimmed) || null;

      const primaryChanged =
        !editing ||
        titleTrimmed !== (isFr ? editing.title_fr : editing.title_en) ||
        descTrimmed !== (isFr ? editing.description_fr : editing.description_en) ||
        badgeTrimmed !== ((isFr ? editing.badge_fr : editing.badge_en) || '');

      const shouldAutoTranslate = !otherLangEdited && primaryChanged;

      if (shouldAutoTranslate) {
        setTranslating(true);
        const translated = await translateProduct({
          title: titleTrimmed,
          description: descTrimmed,
          badge: badgeTrimmed || null,
          category: form.category,
          sourceLang: isFr ? 'fr' : 'en',
        });
        title_fr = translated.fr.title;
        title_en = translated.en.title;
        description_fr = translated.fr.description;
        description_en = translated.en.description;
        badge_fr = translated.fr.badge;
        badge_en = translated.en.badge;
        setTranslating(false);
      } else if (editing && !otherLangEdited) {
        title_fr = editing.title_fr;
        title_en = editing.title_en;
        description_fr = editing.description_fr;
        description_en = editing.description_en;
        badge_fr = editing.badge_fr;
        badge_en = editing.badge_en;
      }

      const computedSlug = editing ? editing.slug : await buildUniqueSlug(title_fr || titleTrimmed);

      const payload = {
        slug: computedSlug,
        category: form.category,
        title_fr: title_fr || titleTrimmed,
        title_en: title_en || titleTrimmed,
        description_fr,
        description_en,
        price_formatted: form.price_formatted.trim(),
        badge_fr,
        badge_en,
        image_url: form.image_url.trim(),
        sort_order: Number(form.sort_order) || 0,
        is_active: form.is_active,
      };

      const { error } = editing
        ? await supabase.from('products').update(payload).eq('id', editing.id)
        : await supabase.from('products').insert(payload);

      if (error) throw error;

      onNotify('success', editing ? t('admin.products.toastUpdated') : t('admin.products.toastCreated'));
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'object' &&
              err !== null &&
              'message' in err &&
              typeof (err as { message: unknown }).message === 'string'
            ? (err as { message: string }).message
            : t('admin.products.toastSaveError');
      onNotify('error', message);
      try {
        await onRefresh();
      } catch {
        // Keep the original save error notification; refresh errors are handled by AdminDashboard.
      }
    } finally {
      setTranslating(false);
      setSaving(false);
    }
  };

  const toggleActive = async (item: ProductRow) => {
    const { error } = await supabase
      .from('products')
      .update({ is_active: !item.is_active })
      .eq('id', item.id);
    if (error) {
      onNotify('error', error.message);
      return;
    }
    onNotify('success', !item.is_active ? t('admin.products.toastEnabled') : t('admin.products.toastHidden'));
    await onRefresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('products').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      onNotify('success', t('admin.products.toastDeleted'));
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.products.toastDeleteError'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-playfair text-2xl font-bold text-[#261E18]">{t('admin.products.title')}</h2>
          <p className="text-xs text-[#7A6D60] mt-0.5">{t('admin.products.subtitle')}</p>
        </div>
        {categoryFilter !== 'all' && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 text-[#E8C688]" />
            <span>{t('admin.products.addButton')}</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between bg-white p-4 rounded-2xl border border-[#E8DDCE]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
              categoryFilter === 'all' ? 'bg-[#261E18] text-white' : 'bg-[#FAF7F2] text-[#6B5E52]'
            }`}
          >
            {t('admin.common.all')} ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('sweet_pastry')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
              categoryFilter === 'sweet_pastry' ? 'bg-[#B38743] text-white' : 'bg-[#FAF7F2] text-[#6B5E52]'
            }`}
          >
            {t('admin.products.sweetPastries')} ({products.filter((p) => p.category === 'sweet_pastry').length})
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('savory_catering')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
              categoryFilter === 'savory_catering' ? 'bg-emerald-700 text-white' : 'bg-[#FAF7F2] text-[#6B5E52]'
            }`}
          >
            {t('admin.products.savoryCatering')} ({products.filter((p) => p.category === 'savory_catering').length})
          </button>
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-[#8C7D70] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.products.searchPlaceholder')}
            className="w-full bg-[#FAF7F2] rounded-xl pl-9 pr-3 py-2 text-xs border border-[#E6DDD2] focus:outline-none focus:border-[#B38743]"
          />
        </div>
      </div>

      {/* Product cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const displayTitle = isFr ? item.title_fr : item.title_en;
          const displayDesc = isFr ? item.description_fr : item.description_en;
          const displayBadge = isFr ? item.badge_fr : item.badge_en;
          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                item.is_active ? 'border-[#E8DDCE]' : 'border-dashed border-stone-300 opacity-65'
              }`}
            >
              <div className="flex gap-3.5">
                <img
                  src={item.image_url}
                  alt={displayTitle}
                  className="w-20 h-20 rounded-xl object-cover shrink-0 bg-[#FAF7F2] border border-[#EFE7DE]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        item.category === 'sweet_pastry'
                          ? 'bg-[#F6EDE2] text-[#8E672B]'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {item.category === 'sweet_pastry'
                        ? t('admin.products.sweetTag')
                        : t('admin.products.savoryTag')}
                    </span>
                    {displayBadge && (
                      <span className="text-[10px] bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full">
                        {displayBadge}
                      </span>
                    )}
                  </div>
                  <h3 className="font-playfair font-bold text-base text-[#261E18] truncate">
                    {displayTitle}
                  </h3>
                  <p className="text-xs text-[#7A6D60] line-clamp-2 mt-0.5">{displayDesc}</p>
                  <p className="text-xs font-semibold text-[#B38743] mt-1">{item.price_formatted}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#F2EBE2]">
                <button
                  type="button"
                  onClick={() => void toggleActive(item)}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer ${
                    item.is_active
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-stone-100 text-stone-500 border border-stone-200'
                  }`}
                >
                  {item.is_active ? t('admin.common.active') : t('admin.common.hidden')}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="p-2 rounded-lg text-[#6B5E52] hover:text-[#261E18] hover:bg-[#FAF7F2] cursor-pointer"
                    title={t('admin.common.edit')}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title={t('admin.common.delete')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create/Edit Modal (Single-Language + Auto-Translate) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl border border-[#E8DDCE] shadow-2xl w-full max-w-xl my-auto overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#EFE7DE] flex items-center justify-between">
              <h3 className="font-playfair text-xl font-bold text-[#261E18]">
                {editing ? t('admin.products.editModal') : t('admin.products.newModal')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#EAE0D3] text-[#4A3E34]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="rounded-2xl bg-[#FAF7F2] border border-[#E8DDCE] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#6B5E52]">
                <Sparkles className="w-4 h-4 text-[#B38743] shrink-0 mt-0.5" />
                <span>{t('admin.common.aiAutoTranslateHint')}</span>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.products.category')} *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as 'sweet_pastry' | 'savory_catering' })
                    }
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] bg-white focus:outline-none focus:border-[#B38743]"
                  >
                    <option value="sweet_pastry">{t('admin.products.sweetTag')}</option>
                    <option value="savory_catering">{t('admin.products.savoryTag')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.products.priceLabel')}
                  </label>
                  <input
                    type="text"
                    value={form.price_formatted}
                    onChange={(e) => setForm({ ...form, price_formatted: e.target.value })}
                    placeholder={t('admin.products.pricePlaceholder')}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.common.sortOrder')}
                  </label>
                  <input
                    type="number"
                    value={form.sort_order}
                    onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                  {t('admin.common.title')} *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase">
                    {t('admin.common.description')}
                  </label>
                  <button
                    type="button"
                    disabled={generatingDesc || saving}
                    onClick={() => void handleGenerateDescription()}
                    title={!form.title.trim() ? t('admin.common.enterTitleFirst') : t('admin.common.aiWrite')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F6EDE2] hover:bg-[#EFE0CE] disabled:opacity-50 text-[#7A5B2F] text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    {generatingDesc ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>{t('admin.common.aiWriting')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3 h-3 text-[#B38743]" />
                        <span>{t('admin.common.aiWrite')}</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                  {t('admin.common.badge')}
                </label>
                <input
                  type="text"
                  value={form.badge}
                  onChange={(e) => setForm({ ...form, badge: e.target.value })}
                  placeholder={t('admin.products.badgePlaceholder')}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                />
              </div>

              {editing && (
                <div className="rounded-2xl border border-[#EFE7DE] bg-[#FDFBF8] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowOtherLang((prev) => !prev)}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-[#6B5E52] hover:text-[#261E18] cursor-pointer"
                  >
                    <span>
                      {t('admin.common.reviewOtherLang', { lang: isFr ? 'EN' : 'FR' })}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${showOtherLang ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {showOtherLang && (
                    <div className="px-4 pb-4 pt-1 space-y-3 border-t border-[#EFE7DE]">
                      <p className="text-[11px] text-[#8C7D70]">{t('admin.common.otherLangHint')}</p>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A3E34] uppercase mb-1">
                          {isFr ? t('admin.products.titleEn') : t('admin.products.titleFr')}
                        </label>
                        <input
                          type="text"
                          value={form.otherTitle}
                          onChange={(e) => {
                            setOtherLangEdited(true);
                            setForm({ ...form, otherTitle: e.target.value });
                          }}
                          className="w-full bg-white rounded-xl px-3 py-2 text-xs border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A3E34] uppercase mb-1">
                          {isFr ? t('admin.products.descEn') : t('admin.products.descFr')}
                        </label>
                        <textarea
                          rows={2}
                          value={form.otherDescription}
                          onChange={(e) => {
                            setOtherLangEdited(true);
                            setForm({ ...form, otherDescription: e.target.value });
                          }}
                          className="w-full bg-white rounded-xl px-3 py-2 text-xs border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A3E34] uppercase mb-1">
                          {isFr ? t('admin.products.badgeEn') : t('admin.products.badgeFr')}
                        </label>
                        <input
                          type="text"
                          value={form.otherBadge}
                          onChange={(e) => {
                            setOtherLangEdited(true);
                            setForm({ ...form, otherBadge: e.target.value });
                          }}
                          className="w-full bg-white rounded-xl px-3 py-2 text-xs border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <ImageUploadField
                label={t('admin.products.productImage')}
                value={form.image_url}
                folder="products"
                onChange={(url) => setForm((prev) => ({ ...prev, image_url: url }))}
                required
              />

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#261E18] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="rounded accent-[#B38743] w-4 h-4"
                />
                <span>{t('admin.common.visibleOnStorefront')}</span>
              </label>

              <div className="pt-4 border-t border-[#EFE7DE] flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#DDD0C2] text-xs font-medium text-[#4A3E34] cursor-pointer"
                >
                  {t('admin.common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#261E18] hover:bg-[#3D3228] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>
                    {translating
                      ? t('admin.common.translatingSaving')
                      : editing
                        ? t('admin.common.saveChanges')
                        : t('admin.products.createBtn')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8DDCE] shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-playfair text-xl font-bold text-[#261E18]">{t('admin.products.deleteTitle')}</h3>
            <p className="text-xs text-[#6B5E52]">
              {t('admin.products.deleteWarn', { name: isFr ? deleteTarget.title_fr : deleteTarget.title_en })}
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#DDD0C2] text-xs font-medium text-[#4A3E34] cursor-pointer"
              >
                {t('admin.common.cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t('admin.products.deleteBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
