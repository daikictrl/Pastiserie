import { useState, useMemo, useRef, useEffect, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Pencil,
  Trash2,
  Star,
  Eye,
  EyeOff,
  Search,
  Check,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Database, CakeTierRow, CakeModelRow } from '../../lib/database.types';
import { ImageUploadField } from './ImageUploadField';
import { AdminDialog } from './AdminDialog';

const SUGGESTION_PAGE_SIZE = 1000;

interface ModelRefRow {
  tier_id: number;
  ref_code: string;
  sort_order: number;
}

async function fetchUnfilteredTierAndPrefixModels(
  tierId: number,
  prefixWithDash: string
): Promise<ModelRefRow[]> {
  const sqlEscapedPrefix = prefixWithDash
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_');
  const postgrestEscapedPrefix = sqlEscapedPrefix
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
  const orFilter = `tier_id.eq.${tierId},ref_code.ilike."${postgrestEscapedPrefix}%"`;

  const rows: ModelRefRow[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('cake_models')
      .select('tier_id, ref_code, sort_order')
      .or(orFilter)
      .order('id', { ascending: true })
      .range(from, from + SUGGESTION_PAGE_SIZE - 1);

    if (error) throw error;
    const batch = (data || []) as ModelRefRow[];
    rows.push(...batch);
    if (batch.length < SUGGESTION_PAGE_SIZE) break;
    from += SUGGESTION_PAGE_SIZE;
  }

  return rows;
}

interface CakeModelsPanelProps {
  tiers: CakeTierRow[];
  models: CakeModelRow[];
  selectedTierId: number | 'all';
  search: string;
  totalModelsCount: number;
  filteredModelsTotalCount: number;
  modelCountsByTier: Record<number, number>;
  loadingModels: boolean;
  modelsError?: string;
  retryingModels: boolean;
  hasMoreModels: boolean;
  loadingMoreModels: boolean;
  onSelectTier: (tierId: number | 'all') => void;
  onSearchChange: (search: string) => void;
  onRetryModels: () => Promise<void>;
  onLoadMoreModels: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (
    type: 'success' | 'error',
    message: string,
    options?: { politeness?: 'polite' | 'assertive' }
  ) => void;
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
  selectedTierId,
  search,
  totalModelsCount,
  filteredModelsTotalCount,
  modelCountsByTier,
  loadingModels,
  modelsError,
  retryingModels,
  hasMoreModels,
  loadingMoreModels,
  onSelectTier,
  onSearchChange,
  onRetryModels,
  onLoadMoreModels,
  onRefresh,
  onNotify,
}: CakeModelsPanelProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [modalOpen, setModalOpen] = useState(false);
  const [editorSessionId, setEditorSessionId] = useState(0);
  const editorSessionRef = useRef(0);
  const suggestionReqIdRef = useRef(0);
  const refCodeEditedRef = useRef(false);
  const sortOrderEditedRef = useRef(false);
  const [editing, setEditing] = useState<CakeModelRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [suggestingRef, setSuggestingRef] = useState(false);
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

  useEffect(() => {
    return () => {
      editorSessionRef.current += 1;
      suggestionReqIdRef.current += 1;
    };
  }, []);

  const tierMap = useMemo(() => {
    const map = new Map<number, CakeTierRow>();
    tiers.forEach((tier) => map.set(tier.id, tier));
    return map;
  }, [tiers]);

  const tierDisplayLabels = useMemo(() => {
    const priceCounts = new Map<string, number>();
    for (const tier of tiers) {
      const key = tier.price_formatted.trim().toLowerCase();
      priceCounts.set(key, (priceCounts.get(key) ?? 0) + 1);
    }

    const baseLabels = new Map<number, string>();
    const baseLabelCounts = new Map<string, number>();

    for (const tier of tiers) {
      const priceKey = tier.price_formatted.trim().toLowerCase();
      let label = tier.price_formatted;
      if ((priceCounts.get(priceKey) ?? 0) > 1) {
        const rawTitle = (isFr ? tier.title_fr : tier.title_en).trim();
        const shortTitle = rawTitle.replace(/\s*\([^)]*fcfa[^)]*\)\s*$/i, '').trim();
        if (shortTitle) {
          label = `${tier.price_formatted} · ${shortTitle}`;
        }
      }
      baseLabels.set(tier.id, label);
      const normLabel = label.trim().toLowerCase();
      baseLabelCounts.set(normLabel, (baseLabelCounts.get(normLabel) ?? 0) + 1);
    }

    const resolved = new Map<number, string>();
    for (const tier of tiers) {
      const baseLabel = baseLabels.get(tier.id) ?? tier.price_formatted;
      const normLabel = baseLabel.trim().toLowerCase();
      resolved.set(
        tier.id,
        (baseLabelCounts.get(normLabel) ?? 0) > 1
          ? `${baseLabel} (${tier.slug})`
          : baseLabel
      );
    }

    return resolved;
  }, [tiers, isFr]);

  const getTierDisplayLabel = (tier: CakeTierRow) =>
    tierDisplayLabels.get(tier.id) ?? tier.price_formatted;

  const remainingModelsCount = Math.max(filteredModelsTotalCount - models.length, 0);

  const loadSuggestedRef = async (tierId: number, sessionId: number) => {
    const reqId = ++suggestionReqIdRef.current;
    const tier = tierMap.get(tierId);
    const prefix = tier ? tier.slug.toUpperCase() : 'CAKE';
    const prefixWithDash = `${prefix}-`;

    setSuggestingRef(true);
    try {
      const unfilteredRows = await fetchUnfilteredTierAndPrefixModels(tierId, prefixWithDash);
      if (reqId !== suggestionReqIdRef.current || sessionId !== editorSessionRef.current) {
        return;
      }

      const existingRefs = new Set<string>();
      let maxTierNumber = 0;
      let maxTierSortOrder = 0;
      let tierRowCount = 0;

      for (const row of unfilteredRows) {
        const normalized = row.ref_code.trim().toUpperCase();
        if (normalized) {
          existingRefs.add(normalized);
        }

        if (row.tier_id === tierId) {
          tierRowCount += 1;
          if (row.sort_order > maxTierSortOrder) {
            maxTierSortOrder = row.sort_order;
          }
          if (normalized.startsWith(prefixWithDash)) {
            const suffix = normalized.slice(prefixWithDash.length);
            if (/^\d+$/.test(suffix)) {
              const parsed = Number.parseInt(suffix, 10);
              if (
                Number.isSafeInteger(parsed) &&
                parsed < Number.MAX_SAFE_INTEGER &&
                parsed > maxTierNumber
              ) {
                maxTierNumber = parsed;
              }
            }
          }
        }
      }

      let nextNumber = maxTierNumber + 1;
      let refCode = `${prefix}-${String(nextNumber).padStart(2, '0')}`;
      while (existingRefs.has(refCode)) {
        nextNumber += 1;
        refCode = `${prefix}-${String(nextNumber).padStart(2, '0')}`;
      }

      const nextSortOrder = String(Math.max(maxTierSortOrder, tierRowCount) + 1);
      setForm((prev) => ({
        ...prev,
        ref_code: refCodeEditedRef.current ? prev.ref_code : refCode,
        sort_order: sortOrderEditedRef.current ? prev.sort_order : nextSortOrder,
      }));
    } catch (err) {
      if (reqId === suggestionReqIdRef.current && sessionId === editorSessionRef.current) {
        const message =
          err instanceof Error
            ? err.message
            : typeof err === 'object' &&
                err !== null &&
                'message' in err &&
                typeof (err as { message: unknown }).message === 'string'
              ? (err as { message: string }).message
              : t('admin.loadError');
        onNotify('error', message);
      }
    } finally {
      if (reqId === suggestionReqIdRef.current) {
        setSuggestingRef(false);
      }
    }
  };

  const closeModal = () => {
    editorSessionRef.current += 1;
    suggestionReqIdRef.current += 1;
    setSuggestingRef(false);
    setUploadingPhoto(false);
    setModalOpen(false);
  };

  const openCreate = () => {
    if (selectedTierId === 'all' || !tierMap.has(selectedTierId)) return;
    const nextSession = editorSessionRef.current + 1;
    editorSessionRef.current = nextSession;
    suggestionReqIdRef.current += 1;
    refCodeEditedRef.current = false;
    sortOrderEditedRef.current = false;
    setEditorSessionId(nextSession);
    setEditing(null);
    setSuggestingRef(false);
    setUploadingPhoto(false);
    setForm({
      tier_id: String(selectedTierId),
      ref_code: '',
      title: '',
      image_url: '',
      is_featured: false,
      is_active: true,
      sort_order: '1',
    });
    setModalOpen(true);
    void loadSuggestedRef(selectedTierId, nextSession);
  };

  const openEdit = (model: CakeModelRow) => {
    const nextSession = editorSessionRef.current + 1;
    editorSessionRef.current = nextSession;
    suggestionReqIdRef.current += 1;
    refCodeEditedRef.current = true;
    sortOrderEditedRef.current = true;
    setEditorSessionId(nextSession);
    setEditing(model);
    setSuggestingRef(false);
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
      onNotify('error', t('admin.models.validationError'), { politeness: 'polite' });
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
          {!modelsError && (
            <p className="text-xs text-[#7A6D60] mt-0.5">
              {t('admin.models.subtitle', { count: filteredModelsTotalCount })}
            </p>
          )}
        </div>
        {selectedTierId !== 'all' && tierMap.has(selectedTierId) && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 text-[#E8C688]" />
            <span>{t('admin.models.addButton')}</span>
          </button>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between bg-white p-4 rounded-2xl border border-[#E8DDCE]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onSelectTier('all')}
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
                onClick={() => onSelectTier(tier.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  selectedTierId === tier.id
                    ? 'bg-[#B38743] text-white'
                    : 'bg-[#FAF7F2] text-[#6B5E52] hover:text-[#261E18]'
                }`}
              >
                {getTierDisplayLabel(tier)} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-[#8C7D70] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('admin.models.searchPlaceholder')}
            className="w-full bg-[#FAF7F2] rounded-xl pl-9 pr-3 py-2 text-xs border border-[#E6DDD2] focus:outline-none focus:border-[#B38743]"
          />
        </div>
      </div>

      {/* Cards Grid */}
      {loadingModels ? (
        <div className="bg-white rounded-2xl border border-[#E8DDCE] py-14 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#B38743]" />
        </div>
      ) : modelsError ? (
        <div
          role="alert"
          className="bg-rose-50 rounded-2xl border border-rose-200 px-6 py-10 flex flex-col items-center justify-center text-center gap-3"
        >
          <AlertCircle className="w-6 h-6 text-rose-600" aria-hidden="true" />
          <p className="text-xs text-rose-800 max-w-md break-words">
            {t('admin.datasetLoadError', {
              dataset: t('admin.tabs.models'),
              error: modelsError,
            })}
          </p>
          <button
            type="button"
            disabled={retryingModels}
            onClick={() => void onRetryModels()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-rose-200 hover:border-rose-400 disabled:opacity-60 text-xs font-semibold text-rose-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retryingModels ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t('admin.retry')}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
          {models.map((model) => {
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
                  <div className="text-[11px] font-semibold text-[#B38743] leading-snug break-words">
                    {tier ? getTierDisplayLabel(tier) : t('admin.models.unassigned')}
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
      )}

      {!loadingModels && !modelsError && hasMoreModels && (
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

      {!loadingModels && !modelsError && models.length === 0 && (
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
                        refCodeEditedRef.current = false;
                        sortOrderEditedRef.current = false;
                        setForm((prev) => ({ ...prev, tier_id: nextTierId, ref_code: '' }));
                        void loadSuggestedRef(Number(nextTierId), editorSessionRef.current);
                      } else {
                        setForm((prev) => ({ ...prev, tier_id: nextTierId }));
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
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={form.ref_code}
                      onChange={(e) => {
                        refCodeEditedRef.current = true;
                        setForm((prev) => ({ ...prev, ref_code: e.target.value }));
                      }}
                      placeholder="15K-37"
                      className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                    />
                    {suggestingRef && !form.ref_code && (
                      <Loader2 className="w-4 h-4 animate-spin text-[#B38743] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    )}
                  </div>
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
                    onChange={(e) => {
                      sortOrderEditedRef.current = true;
                      setForm((prev) => ({ ...prev, sort_order: e.target.value }));
                    }}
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
                  disabled={saving || uploadingPhoto || (suggestingRef && !form.ref_code.trim())}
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
