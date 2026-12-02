import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash2, Star, X, Check, Loader2, Sparkles, ChevronDown } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { translateTestimonial } from '../../lib/translate';
import type { TestimonialRow } from '../../lib/database.types';
import { ImageUploadField } from './ImageUploadField';

interface TestimonialsPanelProps {
  testimonials: TestimonialRow[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

interface TestimonialFormState {
  name: string;
  designation: string;
  quote: string;
  otherQuote: string;
  image_url: string;
  rating: string;
  sort_order: string;
  is_active: boolean;
}

const emptyTestimonial: TestimonialFormState = {
  name: '',
  designation: 'Yaoundé',
  quote: '',
  otherQuote: '',
  image_url: '',
  rating: '5',
  sort_order: '1',
  is_active: true,
};

export function TestimonialsPanel({
  testimonials,
  onRefresh,
  onNotify,
}: TestimonialsPanelProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TestimonialRow | null>(null);
  const [form, setForm] = useState<TestimonialFormState>(emptyTestimonial);
  const [showOtherLang, setShowOtherLang] = useState(false);
  const [otherLangEdited, setOtherLangEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TestimonialRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setShowOtherLang(false);
    setOtherLangEdited(false);
    setForm({
      ...emptyTestimonial,
      sort_order: String(testimonials.length + 1),
    });
    setModalOpen(true);
  };

  const openEdit = (item: TestimonialRow) => {
    setEditing(item);
    setShowOtherLang(false);
    setOtherLangEdited(false);
    setForm({
      name: item.name,
      designation: item.designation,
      quote: isFr ? item.quote_fr : item.quote_en,
      otherQuote: isFr ? item.quote_en : item.quote_fr,
      image_url: item.image_url,
      rating: String(item.rating),
      sort_order: String(item.sort_order),
      is_active: item.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const quoteTrimmed = form.quote.trim();

      let quote_fr = isFr ? quoteTrimmed : form.otherQuote.trim();
      let quote_en = isFr ? form.otherQuote.trim() : quoteTrimmed;

      const primaryChanged =
        !editing || quoteTrimmed !== (isFr ? editing.quote_fr : editing.quote_en);

      const shouldAutoTranslate = !otherLangEdited && primaryChanged;

      if (shouldAutoTranslate) {
        setTranslating(true);
        const translated = await translateTestimonial({
          quote: quoteTrimmed,
          sourceLang: isFr ? 'fr' : 'en',
        });
        quote_fr = translated.fr.quote;
        quote_en = translated.en.quote;
        setTranslating(false);
      } else if (editing && !otherLangEdited) {
        quote_fr = editing.quote_fr;
        quote_en = editing.quote_en;
      }

      const payload = {
        name: form.name.trim(),
        designation: form.designation.trim(),
        quote_fr: quote_fr || quoteTrimmed,
        quote_en: quote_en || quoteTrimmed,
        image_url: form.image_url.trim(),
        rating: Math.min(5, Math.max(1, Number(form.rating) || 5)),
        sort_order: Number(form.sort_order) || 0,
        is_active: form.is_active,
      };

      const { error } = editing
        ? await supabase.from('testimonials').update(payload).eq('id', editing.id)
        : await supabase.from('testimonials').insert(payload);

      if (error) throw error;
      onNotify('success', editing ? t('admin.testimonials.toastUpdated') : t('admin.testimonials.toastCreated'));
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.testimonials.toastSaveError'));
    } finally {
      setTranslating(false);
      setSaving(false);
    }
  };

  const toggleActive = async (item: TestimonialRow) => {
    const { error } = await supabase
      .from('testimonials')
      .update({ is_active: !item.is_active })
      .eq('id', item.id);
    if (error) {
      onNotify('error', error.message);
      return;
    }
    onNotify('success', !item.is_active ? t('admin.testimonials.toastPublished') : t('admin.testimonials.toastHidden'));
    await onRefresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('testimonials').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      onNotify('success', t('admin.testimonials.toastDeleted'));
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.testimonials.toastDeleteError'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-playfair text-2xl font-bold text-[#261E18]">{t('admin.testimonials.title')}</h2>
          <p className="text-xs text-[#7A6D60] mt-0.5">{t('admin.testimonials.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#E8C688]" />
          <span>{t('admin.testimonials.addButton')}</span>
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {testimonials.map((item) => (
          <div
            key={item.id}
            className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
              item.is_active ? 'border-[#E8DDCE]' : 'border-dashed border-stone-300 opacity-65'
            }`}
          >
            <div className="flex gap-4">
              <img
                src={item.image_url}
                alt={item.name}
                onError={(e) => {
                  e.currentTarget.src = `https://placehold.co/120x120/FAF7F2/B38743?text=${encodeURIComponent(item.name.charAt(0))}`;
                }}
                className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-[#E8DDCE] bg-[#FAF7F2]"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-playfair font-bold text-base text-[#261E18]">{item.name}</h3>
                    <p className="text-[11px] text-[#B38743] font-medium">{item.designation}</p>
                  </div>
                  <div className="flex items-center gap-0.5 text-[#B38743]">
                    {Array.from({ length: item.rating }).map((_, idx) => (
                      <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-[#6B5E52] italic leading-relaxed line-clamp-3">
                  &ldquo;{isFr ? item.quote_fr : item.quote_en}&rdquo;
                </p>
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
                {item.is_active ? t('admin.common.published') : t('admin.common.hidden')}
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
        ))}
      </div>

      {/* Create/Edit Modal (Single-Language + Auto-Translate) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl border border-[#E8DDCE] shadow-2xl w-full max-w-xl my-auto overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#EFE7DE] flex items-center justify-between">
              <h3 className="font-playfair text-xl font-bold text-[#261E18]">
                {editing ? t('admin.testimonials.editModal') : t('admin.testimonials.newModal')}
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

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.testimonials.customerName')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.testimonials.eventCity')}
                  </label>
                  <input
                    type="text"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    placeholder="Gâteau d'Anniversaire — Yaoundé"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                  {t('admin.common.quote')} *
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.quote}
                  onChange={(e) => setForm({ ...form, quote: e.target.value })}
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
                    <div className="px-4 pb-4 pt-1 space-y-2 border-t border-[#EFE7DE]">
                      <p className="text-[11px] text-[#8C7D70]">{t('admin.common.otherLangHint')}</p>
                      <label className="block text-[11px] font-semibold text-[#4A3E34] uppercase">
                        {isFr ? t('admin.testimonials.quoteEn') : t('admin.testimonials.quoteFr')}
                      </label>
                      <textarea
                        rows={3}
                        value={form.otherQuote}
                        onChange={(e) => {
                          setOtherLangEdited(true);
                          setForm({ ...form, otherQuote: e.target.value });
                        }}
                        className="w-full bg-white rounded-xl px-3 py-2 text-xs border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4A3E34] uppercase mb-1">
                    {t('admin.testimonials.rating')}
                  </label>
                  <select
                    value={form.rating}
                    onChange={(e) => setForm({ ...form, rating: e.target.value })}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm border border-[#DDD0C2] bg-white focus:outline-none focus:border-[#B38743]"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {t('admin.testimonials.stars', { count: n })}
                      </option>
                    ))}
                  </select>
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
                label={t('admin.testimonials.photo')}
                value={form.image_url}
                folder="testimonials"
                onChange={(url) => setForm((prev) => ({ ...prev, image_url: url }))}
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
                        : t('admin.testimonials.addBtn')}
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
            <h3 className="font-playfair text-xl font-bold text-[#261E18]">{t('admin.testimonials.deleteTitle')}</h3>
            <p className="text-xs text-[#6B5E52]">
              {t('admin.testimonials.deleteWarn', { name: deleteTarget.name })}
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
                <span>{t('admin.common.delete')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
