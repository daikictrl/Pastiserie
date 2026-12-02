import { useState, useMemo, useRef, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash2, Star, Eye, EyeOff, Search, Check, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Database, CakeTierRow, CakeModelRow } from '../../lib/database.types';
import { ImageUploadField } from './ImageUploadField';
import { AdminDialog } from './AdminDialog';

interface CakeModelsPanelProps {
  tiers: CakeTierRow[];
  models: CakeModelRow[];
  totalModelsCount: number;
  modelCountsByTier: Record<number, number>;
  hasMoreModels: boolean;
  loadingMoreModels: boolean;
  onLoadMoreModels: () => Promise<void>;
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
  totalModelsCount,
  modelCountsByTier,
  hasMoreModels,
  loadingMoreModels,
  onLoadMoreModels,
  onRefresh,
  onNotify,
}: CakeModelsPanelProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [selectedTierId, setSelectedTierId] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editorSessionId, setEditorSessionId] = useState(0);
  const editorSessionRef = useRef(0);
  const [editing, setEditing] = useState<CakeModelRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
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

  const remainingModelsCount = Math.max(totalModelsCount - models.length, 0);
  const subtitleCount = search.trim()
    ? filteredModels.length
    : selectedTierId === 'all'
      ? totalModelsCount
      : (modelCountsByTier[selectedTierId] ?? 0);

  const suggestNextRef = (tierId: number) => {
    const tier = tierMap.get(tierId);
    const tierModels = models.filter((m) => m.tier_id === tierId);
    const prefix = tier ? tier.slug.toUpperCase() : 'CAKE';
    const prefixWithDash = `${prefix}-`;
    const existingRefs = new Set(models.map((m) => m.ref_code.trim().toUpperCase()));

    let nextNumber =
      tierModels.reduce((max, model) => {
        const normalized = model.ref_code.trim().toUpperCase();
        if (!normalized.startsWith(prefixWithDash)) return max;
        const suffix = normalized.slice(prefixWithDash.length);
        if (!/^\d+$/.test(suffix)) return max;
        const parsed = Number.parseInt(suffix, 10);
        return Number.isSafeInteger(parsed) && parsed < Number.MAX_SAFE_INTEGER && parsed > max
          ? parsed
          : max;
      }, 0) + 1;

    let refCode = `${prefix}-${String(nextNumber).padStart(2, '0')}`;
    while (existingRefs.has(refCode)) {
      nextNumber += 1;
      refCode = `${prefix}-${String(nextNumber).padStart(2, '0')}`;
    }

    return {
      ref_code: refCode,
      sort_order: String(Math.max(modelCountsByTier[tierId] ?? 0, tierModels.length) + 1),
    };
  };

  const closeModal = () => {
    editorSessionRef.current += 1;
    setUploadingPhoto(false);
    setModalOpen(false);
  };

  const openCreate = () => {
    const nextSession = editorSessionRef.current + 1;
    editorSessionRef.current = nextSession;
    setEditorSessionId(nextSession);
    const defaultTierId = selectedTierId !== 'all' ? selectedTierId : tiers[0]?.id;
    const suggestion = defaultTierId ? suggestNextRef(defaultTierId) : { ref_code: 'CAKE-01', sort_order: '1' };
    setEditing(null);
    setUploadingPhoto(false);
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
    const nextSession = editorSessionRef.current + 1;
    editorSessionRef.current = nextSession;
    setEditorSessionId(nextSession);
    setEditing(model);
    setUploadingPhoto(false);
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
    if (uploadingPhoto) return;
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

      if (editing) {
        const changes: Database['public']['Tables']['cake_models']['Update'] = {};
        if (payload.tier_id !== editing.tier_id) changes.tier_id = payload.tier_id;
        if (payload.ref_code !== editing.ref_code) changes.ref_code = payload.ref_code;
        if (payload.title !== (editing.title || null)) changes.title = payload.title;
        if (payload.image_url !== editing.image_url) changes.image_url = payload.image_url;
        if (payload.is_featured !== editing.is_featured) changes.is_featured = payload.is_featured;
        if (payload.is_active !== editing.is_active) changes.is_active = payload.is_active;
        if (payload.sort_order !== editing.sort_order) changes.sort_order = payload.sort_order;

        if (Object.keys(changes).length === 0) {
          closeModal();
          return;
        }

        const { data, error } = await supabase
          .from('cake_models')
          .update(changes)
          .eq('id', editing.id)
          .eq('updated_at', editing.updated_at)
          .select('id');

        if (error) throw error;
        if (!data || data.length === 0) {
          onNotify('error', t('admin.models.toastConflict'));
          await onRefresh();
          return;
        }
      } else {
        const { error } = await supabase.from('cake_models').insert(payload);
        if (error) throw error;
      }

      onNotify('success', editing ? t('admin.models.toastUpdated') : t('admin.models.toastCreated'));
      closeModal();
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
            {t('admin.models.subtitle', { count: subtitleCount })}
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
            onClick={() => setSelectedTierId('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              selectedTierId === 'all'
                ? 'bg-[#261E18] text-white'
                : 'bg-[#FAF7F2] text-[#6B5E52] hover:text-[#261E18]'
            }`}
          >
            {t('admin.common.all')} ({totalModelsCount})
          </button>
          {tiers.map((tier) => {
            const count = modelCountsByTier[tier.id] ?? 0;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => setSelectedTierId(tier.id)}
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
        {filteredModels.map((model) => {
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

      {hasMoreModels && (
        <div className="text-center pt-2">
          <button
            type="button"
            disabled={loadingMoreModels}
            onClick={() => void onLoadMoreModels()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-[#DFCBB5] text-xs font-semibold text-[#261E18] hover:bg-[#FAF7F2] disabled:opacity-60 shadow-2xs cursor-pointer"
          >
            {loadingMoreModels && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B38743]" />}
            <span>{t('admin.models.loadMore', { count: remainingModelsCount })}</span>
          </button>
        </div>
      )}

      {filteredModels.length === 0 && (
        <div className="bg-white rounded-2xl border border-[#E8DDCE] py-14 text-center text-xs text-[#8C7D70]">
          {t('admin.models.empty')}
        </div>
      )}

      {/* Create / Edit Modal */}
      <AdminDialog
        open={modalOpen}
        onClose={closeModal}
        title={editing ? t('admin.models.editModal', { ref: editing.ref_code }) : t('admin.models.newModal')}
        closeDisabled={saving}
      >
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
                onChange={(url) => {
                  if (editorSessionId !== editorSessionRef.current) return;
                  setForm((prev) => ({ ...prev, image_url: url }));
                }}
                onUploadingChange={(uploading) => {
                  if (editorSessionId !== editorSessionRef.current) return;
                  setUploadingPhoto(uploading);
                }}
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
                  onClick={closeModal}
                  className="px-4 py-2.5 rounded-xl border border-[#DDD0C2] text-xs font-medium text-[#4A3E34] cursor-pointer"
                >
                  {t('admin.common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingPhoto}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#261E18] hover:bg-[#3D3228] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{editing ? t('admin.common.saveChanges') : t('admin.models.addBtn')}</span>
                </button>
              </div>
            </form>
      </AdminDialog>

      {/* Delete Confirmation */}
      <AdminDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('admin.models.deleteTitle')}
        role="alertdialog"
        maxWidthClass="max-w-md"
        showHeader={false}
        closeDisabled={deleting}
      >
        {deleteTarget && (
          <>
            <p className="text-xs text-[#6B5E52]">
              {t('admin.models.deleteWarn', { ref: deleteTarget.ref_code })}
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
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
          </>
        )}
      </AdminDialog>
    </div>
  );
}
