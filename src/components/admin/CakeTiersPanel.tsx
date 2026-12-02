import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Pencil,
  Trash2,
  Check,
  Loader2,
  Sparkles,
  ChevronDown,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { translateCakeTier, generateDescription } from '../../lib/translate';
import type { CakeTierRow } from '../../lib/database.types';
import { AdminDialog } from './AdminDialog';

function getErrorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

function slugifyTier(text: string): string {
  return text
    .replace(/\s*\([^)]*fcfa[^)]*\)\s*/gi, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '');
}

async function buildUniqueTierSlug(baseText: string, price: number): Promise<string> {
  const priceFallback =
    price >= 1000 ? `${Math.round(price / 1000)}k` : `tier-${price || Date.now()}`;
  const rawBase = slugifyTier(baseText) || priceFallback;
  const base = rawBase === 'all' ? 'tier-all' : rawBase;
  const sqlEscapedBase = base
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_');
  const postgrestEscapedBase = sqlEscapedBase
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');

  const { data, error } = await supabase
    .from('cake_tiers')
    .select('slug')
    .or(`slug.ilike."${postgrestEscapedBase}",slug.ilike."${postgrestEscapedBase}-%"`);

  if (error) throw error;

  const existing = new Set(
    ((data || []) as Pick<CakeTierRow, 'slug'>[]).map((row) => row.slug.toLowerCase())
  );
  if (!existing.has(base)) return base;
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

interface CakeTiersPanelProps {
  tiers: CakeTierRow[];
  modelCounts: Record<number, number>;
  onRefresh: () => Promise<void>;
  onNotify: (
    type: 'success' | 'error',
    message: string,
    options?: { politeness?: 'polite' | 'assertive' }
  ) => void;
}

interface TierFormState {
  price: string;
  price_formatted: string;
  title: string;
  description: string;
  otherTitle: string;
  otherDescription: string;
  sort_order: string;
  is_active: boolean;
}

const emptyForm: TierFormState = {
  price: '10000',
  price_formatted: '10 000 FCFA',
  title: '',
  description: '',
  otherTitle: '',
  otherDescription: '',
  sort_order: '0',
  is_active: true,
};

export function CakeTiersPanel({
  tiers,
  modelCounts,
  onRefresh,
  onNotify,
}: CakeTiersPanelProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CakeTierRow | null>(null);
  const [form, setForm] = useState<TierFormState>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<{ price?: string; title?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showOtherLang, setShowOtherLang] = useState(false);
  const [otherLangEdited, setOtherLangEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CakeTierRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const editorSessionRef = useRef(0);
  const descriptionRevRef = useRef(0);
  const genRequestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      editorSessionRef.current += 1;
      genRequestIdRef.current += 1;
    };
  }, []);

  const closeModal = () => {
    editorSessionRef.current += 1;
    genRequestIdRef.current += 1;
    setGeneratingDesc(false);
    setSubmitError(null);
    setModalOpen(false);
  };

  const openCreate = () => {
    editorSessionRef.current += 1;
    descriptionRevRef.current += 1;
    genRequestIdRef.current += 1;
    setGeneratingDesc(false);
    setEditing(null);
    setFieldErrors({});
    setSubmitError(null);
    setShowOtherLang(false);
    setOtherLangEdited(false);
    setForm({
      ...emptyForm,
      sort_order: String(tiers.length + 1),
    });
    setModalOpen(true);
  };

  const openEdit = (tier: CakeTierRow) => {
    editorSessionRef.current += 1;
    descriptionRevRef.current += 1;
    genRequestIdRef.current += 1;
    setGeneratingDesc(false);
    setEditing(tier);
    setFieldErrors({});
    setSubmitError(null);
    setShowOtherLang(false);
    setOtherLangEdited(false);
    setForm({
      price: String(tier.price),
      price_formatted: tier.price_formatted,
      title: isFr ? tier.title_fr : tier.title_en,
      description: isFr ? tier.description_fr : tier.description_en,
      otherTitle: isFr ? tier.title_en : tier.title_fr,
      otherDescription: isFr ? tier.description_en : tier.description_fr,
      sort_order: String(tier.sort_order),
      is_active: tier.is_active,
    });
    setModalOpen(true);
  };

  const handleGenerateDescription = async () => {
    const titleTrimmed = form.title.trim();
    if (!titleTrimmed) {
      onNotify('error', t('admin.common.enterTitleFirst'), { politeness: 'polite' });
      return;
    }

    const sessionId = editorSessionRef.current;
    const descriptionRev = descriptionRevRef.current;
    const requestId = ++genRequestIdRef.current;

    setGeneratingDesc(true);
    try {
      const existingExamples = tiers
        .filter((item) => item.id !== editing?.id)
        .map((item) => (isFr ? item.description_fr : item.description_en))
        .filter(Boolean)
        .slice(0, 4);

      const generated = await generateDescription({
        entityType: 'cake_tier',
        title: titleTrimmed,
        currentDescription: form.description.trim(),
        priceFormatted: form.price_formatted.trim(),
        sourceLang: isFr ? 'fr' : 'en',
        existingExamples,
      });

      if (
        requestId !== genRequestIdRef.current ||
        sessionId !== editorSessionRef.current ||
        descriptionRev !== descriptionRevRef.current
      ) {
        return;
      }

      descriptionRevRef.current += 1;
      setForm((prev) => ({ ...prev, description: generated }));
      onNotify('success', t('admin.common.aiDescriptionGenerated'));
    } catch (err) {
      if (
        requestId === genRequestIdRef.current &&
        sessionId === editorSessionRef.current
      ) {
        onNotify('error', err instanceof Error ? err.message : t('admin.tiers.toastSaveError'));
      }
    } finally {
      if (requestId === genRequestIdRef.current) {
        setGeneratingDesc(false);
      }
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const titleTrimmed = form.title.trim();
    const parsedPrice = Number(form.price);

    const nextErrors: { price?: string; title?: string } = {};
    if (form.price.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      nextErrors.price = t('admin.tiers.priceInvalid');
    }
    if (!titleTrimmed) {
      nextErrors.title = t('admin.tiers.titleRequired');
    }
    if (nextErrors.price || nextErrors.title) {
      setFieldErrors(nextErrors);
      setSubmitError(null);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSaving(true);
    try {
      const descTrimmed = form.description.trim();

      let title_fr = isFr ? titleTrimmed : form.otherTitle.trim();
      let title_en = isFr ? form.otherTitle.trim() : titleTrimmed;
      let description_fr = isFr ? descTrimmed : form.otherDescription.trim();
      let description_en = isFr ? form.otherDescription.trim() : descTrimmed;

      const primaryChanged =
        !editing ||
        titleTrimmed !== (isFr ? editing.title_fr : editing.title_en) ||
        descTrimmed !== (isFr ? editing.description_fr : editing.description_en);

      const hasManualOtherLang = Boolean(form.otherTitle.trim() || form.otherDescription.trim());
      const useManualOtherLang = editing ? otherLangEdited : otherLangEdited && hasManualOtherLang;
      const shouldAutoTranslate = !useManualOtherLang && primaryChanged;

      if (shouldAutoTranslate) {
        setTranslating(true);
        const translated = await translateCakeTier({
          title: titleTrimmed,
          description: descTrimmed,
          priceFormatted: form.price_formatted.trim(),
          sourceLang: isFr ? 'fr' : 'en',
        });
        title_fr = translated.fr.title;
        title_en = translated.en.title;
        description_fr = translated.fr.description;
        description_en = translated.en.description;
        setTranslating(false);
      } else if (editing && !useManualOtherLang) {
        title_fr = editing.title_fr;
        title_en = editing.title_en;
        description_fr = editing.description_fr;
        description_en = editing.description_en;
      }

      const basePayload = {
        price: parsedPrice,
        price_formatted: form.price_formatted.trim(),
        title_fr: title_fr || titleTrimmed,
        title_en: title_en || titleTrimmed,
        description_fr,
        description_en,
        sort_order: Number(form.sort_order) || 0,
        is_active: form.is_active,
      };

      if (editing) {
        const { error } = await supabase
          .from('cake_tiers')
          .update({ ...basePayload, slug: editing.slug })
          .eq('id', editing.id);
        if (error) throw error;
      } else {
        const slugSource = title_fr || titleTrimmed;
        let slug = await buildUniqueTierSlug(slugSource, parsedPrice);
        let { error } = await supabase.from('cake_tiers').insert({ ...basePayload, slug });
        if (error && getErrorCode(error) === '23505') {
          // Concurrent create used the same candidate slug; recompute once from live DB
          slug = await buildUniqueTierSlug(slugSource, parsedPrice);
          const retryRes = await supabase.from('cake_tiers').insert({ ...basePayload, slug });
          error = retryRes.error;
        }
        if (error) throw error;
      }

      onNotify('success', editing ? t('admin.tiers.toastUpdated') : t('admin.tiers.toastCreated'));
      closeModal();
      await onRefresh();
    } catch (err) {
      const message = getErrorMessage(err, t('admin.tiers.toastSaveError'));
      setSubmitError(message);
      onNotify('error', message);
      try {
        await onRefresh();
      } catch {
        // Keep the original save error notification
      }
    } finally {
      setTranslating(false);
      setSaving(false);
    }
  };

  const toggleActive = async (tier: CakeTierRow) => {
    const { error } = await supabase
      .from('cake_tiers')
      .update({ is_active: !tier.is_active })
      .eq('id', tier.id);
    if (error) {
      onNotify('error', error.message);
      return;
    }
    onNotify('success', !tier.is_active ? t('admin.tiers.toastEnabled') : t('admin.tiers.toastHidden'));
    await onRefresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('cake_tiers').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      onNotify('success', t('admin.tiers.toastDeleted'));
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', getErrorMessage(err, t('admin.tiers.toastDeleteError')));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-playfair text-2xl font-bold text-[#261E18]">{t('admin.tiers.title')}</h2>
          <p className="text-xs text-[#7A6D60] mt-0.5">{t('admin.tiers.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#E8C688]" />
          <span>{t('admin.tiers.addButton')}</span>
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8DDCE] overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#EFE7DE] text-[11px] uppercase tracking-wider text-[#7A6D60]">
                <th className="py-3.5 px-4 font-semibold">{t('admin.common.order')}</th>
                <th className="py-3.5 px-4 font-semibold">{t('admin.tiers.colTier')}</th>
                <th className="py-3.5 px-4 font-semibold">{t('admin.tiers.colPrice')}</th>
                <th className="py-3.5 px-4 font-semibold">{t('admin.tiers.colModels')}</th>
                <th className="py-3.5 px-4 font-semibold">{t('admin.common.status')}</th>
                <th className="py-3.5 px-4 font-semibold text-right">{t('admin.common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2EBE2] text-sm">
              {tiers.map((tier) => (
                <tr key={tier.id} className="hover:bg-[#FDFBF8] transition-colors">
                  <td className="py-3.5 px-4 text-xs text-[#8C7D70] font-mono">
                    #{tier.sort_order}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-[#261E18]">
                      {isFr ? tier.title_fr : tier.title_en}
                    </div>
                    <div className="text-xs text-[#8C7D70]">
                      Slug: <span className="font-mono">{tier.slug}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="inline-block bg-[#F6EDE2] text-[#8E672B] text-xs font-semibold px-2.5 py-1 rounded-full">
                      {tier.price_formatted}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-xs font-medium text-[#4A3E34]">
                    {t('admin.tiers.designsCount', { count: modelCounts[tier.id] || 0 })}
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() => void toggleActive(tier)}
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                        tier.is_active
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-stone-100 text-stone-500 border border-stone-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          tier.is_active ? 'bg-emerald-500' : 'bg-stone-400'
                        }`}
                      />
                      {tier.is_active ? t('admin.common.active') : t('admin.common.hidden')}
                    </button>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(tier)}
                        className="p-2 rounded-lg text-[#6B5E52] hover:text-[#261E18] hover:bg-[#F5EFE6] transition-colors cursor-pointer"
                        title={t('admin.common.edit')}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(tier)}
                        className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title={t('admin.common.delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {tiers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-[#8C7D70]">
                    {t('admin.tiers.empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit Modal (Single-Language + Auto-Translate) */}
      <AdminDialog
        open={modalOpen}
        onClose={closeModal}
        title={editing ? t('admin.tiers.editModal') : t('admin.tiers.newModal')}
        closeDisabled={saving}
      >
        <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="rounded-2xl bg-[#FAF7F2] border border-[#E8DDCE] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#6B5E52]">
                <Sparkles className="w-4 h-4 text-[#B38743] shrink-0 mt-0.5" />
                <span>{t('admin.common.aiAutoTranslateHint')}</span>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.tiers.priceFcfa')} *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.price}
                    onChange={(e) => {
                      setForm({ ...form, price: e.target.value });
                      if (fieldErrors.price) setFieldErrors((prev) => ({ ...prev, price: undefined }));
                      if (submitError) setSubmitError(null);
                    }}
                    aria-invalid={Boolean(fieldErrors.price)}
                    className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:outline-none ${
                      fieldErrors.price
                        ? 'border-rose-500 focus:border-rose-500'
                        : 'border-[#DDD0C2] focus:border-[#B38743]'
                    }`}
                  />
                  {fieldErrors.price && (
                    <p role="alert" className="text-xs text-rose-600 mt-1">
                      {fieldErrors.price}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.tiers.displayPrice')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.price_formatted}
                    onChange={(e) => setForm({ ...form, price_formatted: e.target.value })}
                    placeholder="30 000 FCFA"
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
                  onChange={(e) => {
                    setForm({ ...form, title: e.target.value });
                    if (fieldErrors.title) setFieldErrors((prev) => ({ ...prev, title: undefined }));
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder={isFr ? 'ex. Gamme Royale (30 000 FCFA)' : 'e.g. Royal Tier (30 000 FCFA)'}
                  aria-invalid={Boolean(fieldErrors.title)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:outline-none ${
                    fieldErrors.title
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-[#DDD0C2] focus:border-[#B38743]'
                  }`}
                />
                {fieldErrors.title && (
                  <p role="alert" className="text-xs text-rose-600 mt-1">
                    {fieldErrors.title}
                  </p>
                )}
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
                  onChange={(e) => {
                    descriptionRevRef.current += 1;
                    setForm((prev) => ({ ...prev, description: e.target.value }));
                  }}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                />
              </div>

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
                        {isFr ? t('admin.tiers.titleEn') : t('admin.tiers.titleFr')}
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
                        {isFr ? t('admin.tiers.descEn') : t('admin.tiers.descFr')}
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
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="sm:w-40">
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

                <label className="inline-flex items-center gap-2.5 text-xs font-medium text-[#261E18] cursor-pointer pb-2">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded border-[#DDD0C2] accent-[#B38743] w-4 h-4"
                  />
                  <span>{t('admin.common.visibleOnStorefront')}</span>
                </label>
              </div>

              <div className="pt-4 border-t border-[#EFE7DE] flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={closeModal}
                  className="px-4 py-2.5 rounded-xl border border-[#DDD0C2] text-xs font-medium text-[#4A3E34] hover:bg-[#FAF7F2] cursor-pointer"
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
                        : t('admin.tiers.createBtn')}
                  </span>
                </button>
              </div>
            </form>
      </AdminDialog>

      {/* Delete Confirmation */}
      <AdminDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('admin.tiers.deleteTitle')}
        role="alertdialog"
        maxWidthClass="max-w-md"
        showHeader={false}
        closeDisabled={deleting}
      >
        {deleteTarget && (
          <>
            <p className="text-xs text-[#6B5E52] leading-relaxed">
              {t('admin.tiers.deleteWarn', {
                name: isFr ? deleteTarget.title_fr : deleteTarget.title_en,
                count: modelCounts[deleteTarget.id] || 0,
              })}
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
                <span>{t('admin.tiers.deleteBtn')}</span>
              </button>
            </div>
          </>
        )}
      </AdminDialog>
    </div>
  );
}
