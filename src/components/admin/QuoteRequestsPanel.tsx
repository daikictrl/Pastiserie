import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Save, Calendar, Users, Wallet, Sparkles, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { QuoteRequestRow } from '../../lib/database.types';

interface QuoteRequestsPanelProps {
  quotes: QuoteRequestRow[];
  totalQuotesCount: number;
  hasMoreQuotes: boolean;
  loadingMoreQuotes: boolean;
  onLoadMoreQuotes: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const STATUS_OPTIONS: QuoteRequestRow['status'][] = [
  'new',
  'contacted',
  'confirmed',
  'completed',
  'cancelled',
];

const STATUS_STYLES: Record<QuoteRequestRow['status'], string> = {
  new: 'bg-amber-50 text-amber-800 border-amber-200',
  contacted: 'bg-sky-50 text-sky-800 border-sky-200',
  confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  completed: 'bg-stone-100 text-stone-700 border-stone-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function QuoteRequestsPanel({
  quotes,
  totalQuotesCount,
  hasMoreQuotes,
  loadingMoreQuotes,
  onLoadMoreQuotes,
  onRefresh,
  onNotify,
}: QuoteRequestsPanelProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';

  const [statusFilter, setStatusFilter] = useState<'all' | QuoteRequestRow['status']>('all');
  const [notesDraft, setNotesDraft] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuoteRequestRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = statusFilter === 'all' ? quotes : quotes.filter((q) => q.status === statusFilter);

  const updateStatus = async (quote: QuoteRequestRow, nextStatus: QuoteRequestRow['status']) => {
    const { error } = await supabase
      .from('quote_requests')
      .update({ status: nextStatus })
      .eq('id', quote.id);

    if (error) {
      onNotify('error', error.message);
      return;
    }
    onNotify('success', t('admin.quotes.toastStatusUpdated', { status: t(`admin.quotes.status.${nextStatus}`) }));
    await onRefresh();
  };

  const saveNotes = async (quote: QuoteRequestRow) => {
    const value = notesDraft[quote.id] ?? quote.admin_notes;
    setSavingId(quote.id);
    try {
      const { error } = await supabase
        .from('quote_requests')
        .update({ admin_notes: value })
        .eq('id', quote.id);
      if (error) throw error;
      setNotesDraft((prev) => {
        if (prev[quote.id] !== value) return prev;
        const next = { ...prev };
        delete next[quote.id];
        return next;
      });
      onNotify('success', t('admin.quotes.toastNotesSaved'));
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.quotes.toastNotesError'));
    } finally {
      setSavingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('quote_requests').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      onNotify('success', t('admin.quotes.toastDeleted'));
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : t('admin.quotes.toastDeleteError'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-playfair text-2xl font-bold text-[#261E18]">{t('admin.quotes.title')}</h2>
        <p className="text-xs text-[#7A6D60] mt-0.5">{t('admin.quotes.subtitle')}</p>
      </div>

      {/* Status Filter Bar */}
      <div className="flex items-center gap-2 flex-wrap bg-white p-3.5 rounded-2xl border border-[#E8DDCE]">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
            statusFilter === 'all' ? 'bg-[#261E18] text-white' : 'bg-[#FAF7F2] text-[#6B5E52]'
          }`}
        >
          {t('admin.common.all')} ({totalQuotesCount})
        </button>
        {STATUS_OPTIONS.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
              statusFilter === status ? 'bg-[#B38743] text-white' : 'bg-[#FAF7F2] text-[#6B5E52]'
            }`}
          >
            {t(`admin.quotes.status.${status}`)} ({quotes.filter((q) => q.status === status).length})
          </button>
        ))}
      </div>

      {/* Quote Cards */}
      <div className="space-y-4">
        {filtered.map((q) => {
          const noteValue = notesDraft[q.id] !== undefined ? notesDraft[q.id] : q.admin_notes;
          return (
            <div
              key={q.id}
              className="bg-white rounded-2xl border border-[#E8DDCE] p-5 space-y-4 shadow-2xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="font-playfair text-lg font-bold text-[#261E18]">
                      {q.customer_name}
                    </h3>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${STATUS_STYLES[q.status]}`}
                    >
                      {t(`admin.quotes.status.${q.status}`)}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#B38743] mt-0.5">{q.occasion}</p>
                  <p className="text-[11px] text-[#8C7D70] mt-0.5">
                    {t('admin.quotes.submittedAt', {
                      date: new Date(q.created_at).toLocaleString(locale),
                    })}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={q.status}
                    onChange={(e) => void updateStatus(q, e.target.value as QuoteRequestRow['status'])}
                    className="rounded-xl px-3 py-1.5 text-xs font-medium border border-[#DDD0C2] bg-[#FAF7F2] focus:outline-none focus:border-[#B38743] cursor-pointer"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {t(`admin.quotes.status.${st}`)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(q)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title={t('admin.quotes.deleteTooltip')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-[#FAF7F2] rounded-xl p-3.5 border border-[#EFE7DE]">
                <div className="flex items-center gap-2 text-[#4A3E34]">
                  <Calendar className="w-3.5 h-3.5 text-[#B38743] shrink-0" />
                  <span>{q.event_date || t('admin.quotes.noDate')}</span>
                </div>
                <div className="flex items-center gap-2 text-[#4A3E34]">
                  <Users className="w-3.5 h-3.5 text-[#B38743] shrink-0" />
                  <span>{q.guest_count || t('admin.quotes.noGuests')}</span>
                </div>
                <div className="flex items-center gap-2 text-[#4A3E34]">
                  <Wallet className="w-3.5 h-3.5 text-[#B38743] shrink-0" />
                  <span>{q.budget_estimate || t('admin.quotes.notSpecified')}</span>
                </div>
                <div className="flex items-center gap-2 text-[#4A3E34]">
                  <Sparkles className="w-3.5 h-3.5 text-[#B38743] shrink-0" />
                  <span className="truncate">{q.flavor_or_theme || t('admin.quotes.notSpecified')}</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={noteValue}
                  onChange={(e) => setNotesDraft((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder={t('admin.quotes.notesPlaceholder')}
                  className="flex-1 rounded-xl px-3.5 py-2 text-xs border border-[#DDD0C2] focus:outline-none focus:border-[#B38743]"
                />
                <button
                  type="button"
                  disabled={savingId === q.id}
                  onClick={() => void saveNotes(q)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#261E18] hover:bg-[#3D3228] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
                >
                  {savingId === q.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5 text-[#E8C688]" />
                  )}
                  <span>{t('admin.quotes.saveNote')}</span>
                </button>
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="bg-white rounded-2xl border border-[#E8DDCE] py-14 text-center text-xs text-[#8C7D70]">
            {t('admin.quotes.empty')}
          </div>
        )}

        {hasMoreQuotes && (
          <div className="text-center pt-2">
            <button
              type="button"
              disabled={loadingMoreQuotes}
              onClick={() => void onLoadMoreQuotes()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-[#DFCBB5] text-xs font-semibold text-[#261E18] hover:bg-[#FAF7F2] disabled:opacity-60 shadow-2xs cursor-pointer"
            >
              {loadingMoreQuotes && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B38743]" />}
              <span>{t('admin.quotes.loadMore', { count: Math.max(totalQuotesCount - quotes.length, 0) })}</span>
            </button>
          </div>
        )}
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8DDCE] shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-playfair text-xl font-bold text-[#261E18]">{t('admin.quotes.deleteTitle')}</h3>
            <p className="text-xs text-[#6B5E52]">
              {t('admin.quotes.deleteWarn', { name: deleteTarget.customer_name })}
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
