import { useState, useMemo, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash2, Star, Eye, EyeOff, Search, X, Check, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { CakeTierRow, CakeModelRow } from '../../lib/database.types';
import { ImageUploadField } from './ImageUploadField';

interface CakeModelsPanelProps {
  tiers: CakeTierRow[];
  models: CakeModelRow[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

interface ModelFormState {
  tier_id: string;
  ref_code: string;
  title: string;
  image_url: string;
  is_featured: boolean;
  is_active: boolean;
  sort_order: string;
}

export function CakeModelsPanel({
  tiers,
  models,
  onRefresh,
  onNotify,
}: CakeModelsPanelProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [selectedTierId, setSelectedTierId] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(24);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CakeModelRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CakeModelRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState<ModelFormState>({
    tier_id: tiers[0] ? String(tiers[0].id) : '',
    ref_code: '',
    title: '',
    image_url: '',
    is_featured: false,
    is_active: true,
    sort_order: '1',
  });

  const tierMap = useMemo(() => {
    const map = new Map<number, CakeTierRow>();
    tiers.forEach((tier) => map.set(tier.id, tier));
    return map;
  }, [tiers]);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => {
      if (selectedTierId !== 'all' && m.tier_id !== selectedTierId) return false;
      if (!q) return true;
      return (
        m.ref_code.toLowerCase().includes(q) ||
        (m.title && m.title.toLowerCase().includes(q)) ||
        m.image_url.toLowerCase().includes(q)
      );
    });
  }, [models, selectedTierId, search]);

  const visibleModels = filteredModels.slice(0, pageSize);

  const suggestNextRef = (tierId: number) => {
    const tier = tierMap.get(tierId);
    const tierModels = models.filter((m) => m.tier_id === tierId);
    const prefix = tier ? tier.slug.toUpperCase() : 'CAKE';
    return {
      ref_code: `${prefix}-${String(tierModels.length + 1).padStart(2, '0')}`,
      sort_order: String(tierModels.length + 1),
    };
  };

  const openCreate = () => {
    const defaultTierId = selectedTierId !== 'all' ? selectedTierId : tiers[0]?.id;
    const suggestion = defaultTierId ? suggestNextRef(defaultTierId) : { ref_code: 'CAKE-01', sort_order: '1' };
    setEditing(null);
    setForm({
      tier_id: defaultTierId ? String(defaultTierId) : '',
      ref_code: suggestion.ref_code,
      title: '',
      image_url: '',
      is_featured: false,
      is_active: true,
      sort_order: suggestion.sort_order,
    });
    setModalOpen(true);
  };

  const openEdit = (model: CakeModelRow) => {
    setEditing(model);
    setForm({
      tier_id: String(model.tier_id),
      ref_code: model.ref_code,
      title: model.title || '',
      image_url: model.image_url,
      is_featured: model.is_featured,
      is_active: model.is_active,
      sort_order: String(model.sort_order),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.tier_id || !form.image_url.trim()) {
      onNotify('error', t('admin.models.validationError'));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tier_id: Number(form.tier_id),
        ref_code: form.ref_code.trim().toUpperCase(),
        title: form.title.trim() || null,
        image_url: form.image_url.trim(),
        is_featured: form.is_featured,
        is_active: form.is_active,
        sort_order: Number(form.sort_order) || 0,
      };

      const { error } = editing
        ? await supabase.from('cake_models').update(payload).eq('id', editing.id)
        : await supabase.from('cake_models').insert(payload);

      if (error) throw error;
      onNotify('success', editing ? t('admin.models.toastUpdated') : t('admin.models.toastCreated'));
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.models.toastSaveError'));
    } finally {
      setSaving(false);
    }
  };

  const toggleFeatured = async (model: CakeModelRow) => {
    const { error } = await supabase
      .from('cake_models')
      .update({ is_featured: !model.is_featured })
      .eq('id', model.id);
    if (error) {
      onNotify('error', error.message);
      return;
    }
    onNotify('success', !model.is_featured ? t('admin.models.toastFeaturedOn') : t('admin.models.toastFeaturedOff'));
    await onRefresh();
  };

  const toggleActive = async (model: CakeModelRow) => {
    const { error } = await supabase
      .from('cake_models')
      .update({ is_active: !model.is_active })
      .eq('id', model.id);
    if (error) {
      onNotify('error', error.message);
      return;
    }
    onNotify('success', !model.is_active ? t('admin.models.toastVisible') : t('admin.models.toastHidden'));
    await onRefresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('cake_models').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      onNotify('success', t('admin.models.toastDeleted', { ref: deleteTarget.ref_code }));
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.models.toastDeleteError'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-playfair text-2xl font-bold text-[#261E18]">{t('admin.models.title')}</h2>
          <p className="text-xs text-[#7A6D60] mt-0.5">
            {t('admin.models.subtitle', { count: filteredModels.length })}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={tiers.length === 0}
          className="inline-flex items-center gap-2 bg-[#261E18] hover:bg-[#3D3228] disabled:opacity-50 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#E8C688]" />
          <span>{t('admin.models.addButton')}</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between bg-white p-4 rounded-2xl border border-[#E8DDCE]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setSelectedTierId('all');
              setPageSize(24);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              selectedTierId === 'all'
                ? 'bg-[#261E18] text-white'
                : 'bg-[#FAF7F2] text-[#6B5E52] hover:text-[#261E18]'
            }`}
          >
            {t('admin.common.all')} ({models.length})
          </button>
          {tiers.map((tier) => {
            const count = models.filter((m) => m.tier_id === tier.id).length;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  setSelectedTierId(tier.id);
                  setPageSize(24);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  selectedTierId === tier.id
                    ? 'bg-[#B38743] text-white'
                    : 'bg-[#FAF7F2] text-[#6B5E52] hover:text-[#261E18]'
                }`}
              >
                {tier.price_formatted} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-[#8C7D70] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.models.searchPlaceholder')}
            className="w-full bg-[#FAF7F2] rounded-xl pl-9 pr-3 py-2 text-xs border border-[#E6DDD2] focus:outline-none focus:border-[#B38743]"
          />
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
        {visibleModels.map((model) => {
          const tier = tierMap.get(model.tier_id);
          return (
            <div
              key={model.id}
              className={`bg-white rounded-2xl overflow-hidden border transition-all flex flex-col ${
                model.is_active ? 'border-[#E8DDCE]' : 'border-dashed border-stone-300 opacity-65'
              }`}
            >
              <div className="aspect-square bg-[#F5ECE1] relative overflow-hidden">
                <img
                  src={model.image_url}
                  alt={model.title || model.ref_code}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2 left-2 bg-black/65 text-white text-[10px] font-semibold px-2 py-0.5 rounded-md">
                  #{model.ref_code}
                </span>
                <button
                  type="button"
                  onClick={() => void toggleFeatured(model)}
                  title={model.is_featured ? t('admin.models.featuredTooltip') : t('admin.models.markFeaturedTooltip')}
                  className={`absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer ${
                    model.is_featured
                      ? 'bg-[#B38743] text-white shadow-sm'
                      : 'bg-black/45 text-white/80 hover:bg-black/70'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${model.is_featured ? 'fill-current' : ''}`} />
                </button>
              </div>

              <div className="p-2.5 flex flex-col justify-between flex-grow gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-[#B38743] truncate">
                    {tier?.price_formatted || t('admin.models.unassigned')}
                  </div>
                  {model.title && (
                    <div className="text-[11px] text-[#4A3E34] truncate">{model.title}</div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#F2EBE2]">
                  <button
                    type="button"
                    onClick={() => void toggleActive(model)}
                    className="p-1.5 rounded-lg text-[#6B5E52] hover:bg-[#FAF7F2] cursor-pointer"
                    title={model.is_active ? t('admin.models.hideTooltip') : t('admin.models.showTooltip')}
                  >
                    {model.is_active ? <Eye className="w-3.5 h-3.5 text-emerald-600" /> : <EyeOff className="w-3.5 h-3.5 text-stone-400" />}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(model)}
                      className="p-1.5 rounded-lg text-[#6B5E52] hover:text-[#261E18] hover:bg-[#FAF7F2] cursor-pointer"
                      title={t('admin.common.edit')}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(model)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title={t('admin.common.delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredModels.length > pageSize && (
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setPageSize((prev) => prev + 24)}
            className="px-5 py-2.5 rounded-full bg-white border border-[#DFCBB5] text-xs font-semibold text-[#261E18] hover:bg-[#FAF7F2] shadow-2xs cursor-pointer"
          >
            {t('admin.models.loadMore', { count: filteredModels.length - pageSize })}
          </button>
        </div>
      )}

      {filteredModels.length === 0 && (
        <div className="bg-white rounded-2xl border border-[#E8DDCE] py-14 text-center text-xs text-[#8C7D70]">
          {t('admin.models.empty')}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl border border-[#E8DDCE] shadow-2xl w-full max-w-xl my-auto overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#EFE7DE] flex items-center justify-between">
              <h3 className="font-playfair text-xl font-bold text-[#261E18]">
                {editing ? t('admin.models.editModal', { ref: editing.ref_code }) : t('admin.models.newModal')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#EAE0D3] text-[#4A3E34]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.models.budgetTier')} *
                  </label>
                  <select
                    required
                    value={form.tier_id}
                    onChange={(e) => {
                      const nextTierId = e.target.value;
                      if (!editing && nextTierId) {
                        const s = suggestNextRef(Number(nextTierId));
                        setForm({ ...form, tier_id: nextTierId, ref_code: s.ref_code, sort_order: s.sort_order });
                      } else {
                        setForm({ ...form, tier_id: nextTierId });
                      }
                    }}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] bg-white"
                  >
                    {tiers.map((tier) => (
                      <option key={tier.id} value={tier.id}>
                        {tier.price_formatted} — {isFr ? tier.title_fr : tier.title_en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.models.refCode')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.ref_code}
                    onChange={(e) => setForm({ ...form, ref_code: e.target.value })}
                    placeholder="15K-37"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.models.customLabel')}
                  </label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder={t('admin.models.customLabelPlaceholder')}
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

              <ImageUploadField
                label={t('admin.models.cakePhoto')}
                value={form.image_url}
                folder="cakes"
                onChange={(url) => setForm({ ...form, image_url: url })}
                required
              />

              <div className="flex flex-wrap gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#261E18] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm({ ...form, is_featured: e.target.checked })}
                    className="rounded accent-[#B38743] w-4 h-4"
                  />
                  <span>{t('admin.models.featuredCheckbox')}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#261E18] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded accent-[#B38743] w-4 h-4"
                  />
                  <span>{t('admin.common.visibleOnStorefront')}</span>
                </label>
              </div>

              <div className="pt-4 border-t border-[#EFE7DE] flex justify-end gap-2.5">
                <button
                  type="button"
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
                  <span>{editing ? t('admin.common.saveChanges') : t('admin.models.addBtn')}</span>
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
            <h3 className="font-playfair text-xl font-bold text-[#261E18]">{t('admin.models.deleteTitle')}</h3>
            <p className="text-xs text-[#6B5E52]">
              {t('admin.models.deleteWarn', { ref: deleteTarget.ref_code })}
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
                <span>{t('admin.models.deleteBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
