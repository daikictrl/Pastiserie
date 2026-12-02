import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Layers,
  Images,
  UtensilsCrossed,
  MessageSquareQuote,
  Inbox,
  LogOut,
  ExternalLink,
  RefreshCw,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Globe,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type {
  CakeTierRow,
  CakeModelRow,
  ProductRow,
  TestimonialRow,
  QuoteRequestRow,
} from '../../lib/database.types';
import { CakeTiersPanel } from '../../components/admin/CakeTiersPanel';
import { CakeModelsPanel } from '../../components/admin/CakeModelsPanel';
import { ProductsPanel } from '../../components/admin/ProductsPanel';
import { TestimonialsPanel } from '../../components/admin/TestimonialsPanel';
import { QuoteRequestsPanel } from '../../components/admin/QuoteRequestsPanel';

type AdminTab = 'overview' | 'tiers' | 'models' | 'products' | 'testimonials' | 'quotes';
type DatasetKey = 'tiers' | 'models' | 'products' | 'testimonials' | 'quotes';

const DATASET_KEYS: DatasetKey[] = ['tiers', 'models', 'products', 'testimonials', 'quotes'];

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const MODELS_PAGE_SIZE = 24;
const QUOTES_PAGE_SIZE = 20;

interface ModelsQueryKey {
  tierId: number | 'all';
  search: string;
}

function buildFilteredModelsQuery(tierId: number | 'all', search: string, withCount: boolean) {
  let query = supabase
    .from('cake_models')
    .select('*', withCount ? { count: 'exact' } : undefined);
  if (tierId !== 'all') {
    query = query.eq('tier_id', tierId);
  }
  const q = search.trim();
  if (q) {
    const sqlEscaped = q
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_');
    const escaped = sqlEscaped
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');
    const pattern = `"%${escaped}%"`;
    query = query.or(
      `ref_code.ilike.${pattern},title.ilike.${pattern},image_url.ilike.${pattern}`
    );
  }
  return query
    .order('is_featured', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });
}

interface AdminDashboardProps {
  adminEmail: string;
}

export default function AdminDashboard({ adminEmail }: AdminDashboardProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [tiers, setTiers] = useState<CakeTierRow[]>([]);
  const [models, setModels] = useState<CakeModelRow[]>([]);
  const [modelsTotalCount, setModelsTotalCount] = useState(0);
  const [filteredModelsTotalCount, setFilteredModelsTotalCount] = useState(0);
  const [modelCountsByTier, setModelCountsByTier] = useState<Record<number, number>>({});
  const [modelTierFilter, setModelTierFilter] = useState<number | 'all'>('all');
  const [modelSearch, setModelSearch] = useState('');
  const [loadedModelsQuery, setLoadedModelsQuery] = useState<ModelsQueryKey | null>(null);
  const [loadingModelsFilter, setLoadingModelsFilter] = useState(false);
  const [modelsHasMore, setModelsHasMore] = useState(false);
  const [loadingMoreModels, setLoadingMoreModels] = useState(false);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialRow[]>([]);
  const [quotes, setQuotes] = useState<QuoteRequestRow[]>([]);
  const [quotesTotalCount, setQuotesTotalCount] = useState(0);
  const [newQuotesCount, setNewQuotesCount] = useState(0);
  const [quotesHasMore, setQuotesHasMore] = useState(false);
  const [loadingMoreQuotes, setLoadingMoreQuotes] = useState(false);
  const [datasetErrors, setDatasetErrors] = useState<Partial<Record<DatasetKey, string>>>({});
  const [retryingDatasets, setRetryingDatasets] = useState<Partial<Record<DatasetKey, boolean>>>({});

  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
    politeness: 'polite' | 'assertive';
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modelSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadRequestIdRef = useRef(0);
  const datasetRequestIdsRef = useRef<Record<DatasetKey, number>>({
    tiers: 0,
    models: 0,
    products: 0,
    testimonials: 0,
    quotes: 0,
  });
  const tiersRef = useRef<CakeTierRow[]>([]);
  const modelTierFilterRef = useRef<number | 'all'>('all');
  const modelSearchRef = useRef('');
  const modelsOffsetRef = useRef(0);
  const quotesOffsetRef = useRef(0);
  const loadingMoreModelsRef = useRef(false);
  const loadingMoreQuotesRef = useRef(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);
  const mobileCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileNavOpenRef = useRef(false);

  const toggleLanguage = () => {
    void i18n.changeLanguage(isFr ? 'en' : 'fr');
  };

  const notify = useCallback(
    (
      type: 'success' | 'error',
      message: string,
      options?: { politeness?: 'polite' | 'assertive' }
    ) => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
      const politeness = options?.politeness ?? (type === 'error' ? 'assertive' : 'polite');
      setToast({ type, message, politeness });
      toastTimerRef.current = setTimeout(() => {
        toastTimerRef.current = null;
        setToast(null);
      }, type === 'error' ? 5000 : 3500);
    },
    []
  );

  useEffect(() => {
    return () => {
      loadRequestIdRef.current += 1;
      for (const key of DATASET_KEYS) {
        datasetRequestIdsRef.current[key] += 1;
      }
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
      if (modelSearchTimerRef.current !== null) {
        clearTimeout(modelSearchTimerRef.current);
      }
    };
  }, []);

  const refreshTierModelCounts = useCallback(async (targetTiers: CakeTierRow[], modelsReqId: number) => {
    if (targetTiers.length === 0) {
      if (modelsReqId === datasetRequestIdsRef.current.models) {
        setModelCountsByTier({});
      }
      return;
    }

    const settled = await Promise.allSettled(
      targetTiers.map(async (tier) => {
        const res = await supabase
          .from('cake_models')
          .select('id', { count: 'exact', head: true })
          .eq('tier_id', tier.id);
        if (res.error) throw res.error;
        return [tier.id, res.count ?? 0] as const;
      })
    );

    if (modelsReqId !== datasetRequestIdsRef.current.models) return;

    setModelCountsByTier((prev) => {
      const next: Record<number, number> = {};
      for (const tier of targetTiers) {
        if (prev[tier.id] !== undefined) next[tier.id] = prev[tier.id];
      }
      for (const result of settled) {
        if (result.status === 'fulfilled') {
          const [tierId, count] = result.value;
          next[tierId] = count;
        }
      }
      return next;
    });
  }, []);

  const loadDataset = useCallback(
    async (
      dataset: DatasetKey,
      options?: { expectedRequestId?: number; showModelsLoading?: boolean }
    ): Promise<boolean> => {
      if (dataset === 'models' && modelSearchTimerRef.current !== null) {
        clearTimeout(modelSearchTimerRef.current);
        modelSearchTimerRef.current = null;
      }

      const requestId =
        options?.expectedRequestId !== undefined
          ? options.expectedRequestId
          : ++datasetRequestIdsRef.current[dataset];

      if (requestId !== datasetRequestIdsRef.current[dataset]) {
        return true;
      }

      if (dataset === 'models' && options?.showModelsLoading) {
        setLoadingModelsFilter(true);
      }

      const setDatasetError = (message: string | null) => {
        setDatasetErrors((prev) => {
          if (message === null) {
            if (!(dataset in prev)) return prev;
            const next = { ...prev };
            delete next[dataset];
            return next;
          }
          return { ...prev, [dataset]: message };
        });
      };

      try {
        if (dataset === 'tiers') {
          const tiersRes = await supabase
            .from('cake_tiers')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('id', { ascending: true });

          if (requestId !== datasetRequestIdsRef.current.tiers) return true;
          if (tiersRes.error) throw tiersRes.error;

          const loadedTiers = (tiersRes.data || []) as CakeTierRow[];
          tiersRef.current = loadedTiers;
          setTiers(loadedTiers);
          setDatasetError(null);
          await refreshTierModelCounts(loadedTiers, datasetRequestIdsRef.current.models);
          return true;
        }

        if (dataset === 'models') {
          loadingMoreModelsRef.current = false;
          setLoadingMoreModels(false);
          const activeTier = modelTierFilterRef.current;
          const activeSearch = modelSearchRef.current;
          const [modelsRes, modelsCountRes] = await Promise.all([
            buildFilteredModelsQuery(activeTier, activeSearch, true).range(0, MODELS_PAGE_SIZE - 1),
            supabase.from('cake_models').select('id', { count: 'exact', head: true }),
          ]);

          if (requestId !== datasetRequestIdsRef.current.models) return true;
          if (modelsRes.error) throw modelsRes.error;
          if (modelsCountRes.error) throw modelsCountRes.error;

          const loadedModels = (modelsRes.data || []) as CakeModelRow[];
          const totalModels = modelsCountRes.count ?? loadedModels.length;
          const filteredTotal = modelsRes.count ?? loadedModels.length;
          modelsOffsetRef.current = loadedModels.length;
          setModels(loadedModels);
          setLoadedModelsQuery({ tierId: activeTier, search: activeSearch.trim() });
          setModelsTotalCount(totalModels);
          setFilteredModelsTotalCount(filteredTotal);
          setModelsHasMore(loadedModels.length === MODELS_PAGE_SIZE && loadedModels.length < filteredTotal);
          setDatasetError(null);
          if (tiersRef.current.length > 0) {
            await refreshTierModelCounts(tiersRef.current, requestId);
          }
          return true;
        }

        if (dataset === 'products') {
          const productsRes = await supabase
            .from('products')
            .select('*')
            .order('category', { ascending: true })
            .order('sort_order', { ascending: true })
            .order('id', { ascending: true });

          if (requestId !== datasetRequestIdsRef.current.products) return true;
          if (productsRes.error) throw productsRes.error;

          setProducts((productsRes.data || []) as ProductRow[]);
          setDatasetError(null);
          return true;
        }

        if (dataset === 'testimonials') {
          const testimonialsRes = await supabase
            .from('testimonials')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('id', { ascending: true });

          if (requestId !== datasetRequestIdsRef.current.testimonials) return true;
          if (testimonialsRes.error) throw testimonialsRes.error;

          setTestimonials((testimonialsRes.data || []) as TestimonialRow[]);
          setDatasetError(null);
          return true;
        }

        // dataset === 'quotes'
        loadingMoreQuotesRef.current = false;
        setLoadingMoreQuotes(false);
        const [quotesRes, quotesCountRes, newQuotesCountRes] = await Promise.all([
          supabase
            .from('quote_requests')
            .select('*')
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(0, QUOTES_PAGE_SIZE - 1),
          supabase.from('quote_requests').select('id', { count: 'exact', head: true }),
          supabase.from('quote_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
        ]);

        if (requestId !== datasetRequestIdsRef.current.quotes) return true;
        if (quotesRes.error) throw quotesRes.error;
        if (quotesCountRes.error) throw quotesCountRes.error;
        if (newQuotesCountRes.error) throw newQuotesCountRes.error;

        const loadedQuotes = (quotesRes.data || []) as QuoteRequestRow[];
        const totalQuotes = quotesCountRes.count ?? loadedQuotes.length;
        quotesOffsetRef.current = loadedQuotes.length;
        setQuotes(loadedQuotes);
        setQuotesTotalCount(totalQuotes);
        setNewQuotesCount(newQuotesCountRes.count ?? 0);
        setQuotesHasMore(loadedQuotes.length === QUOTES_PAGE_SIZE && loadedQuotes.length < totalQuotes);
        setDatasetError(null);
        return true;
      } catch (err) {
        if (requestId === datasetRequestIdsRef.current[dataset]) {
          const message =
            err instanceof Error
              ? err.message
              : typeof err === 'object' &&
                  err !== null &&
                  'message' in err &&
                  typeof (err as { message: unknown }).message === 'string'
                ? (err as { message: string }).message
                : t('admin.loadError');
          setDatasetError(message);
        }
        return false;
      } finally {
        if (requestId === datasetRequestIdsRef.current[dataset]) {
          setRetryingDatasets((prev) => (prev[dataset] ? { ...prev, [dataset]: false } : prev));
          if (dataset === 'models') {
            setLoadingModelsFilter(false);
          }
        }
      }
    },
    [refreshTierModelCounts, t]
  );

  const retryDataset = useCallback(
    async (dataset: DatasetKey) => {
      const requestId = ++datasetRequestIdsRef.current[dataset];
      setRetryingDatasets((prev) => ({ ...prev, [dataset]: true }));
      try {
        await loadDataset(
          dataset,
          dataset === 'models'
            ? { expectedRequestId: requestId, showModelsLoading: true }
            : { expectedRequestId: requestId }
        );
      } finally {
        if (requestId === datasetRequestIdsRef.current[dataset]) {
          setRetryingDatasets((prev) => (prev[dataset] ? { ...prev, [dataset]: false } : prev));
        }
      }
    },
    [loadDataset]
  );

  const loadAll = useCallback(
    async (isManualRefresh = false) => {
      const requestId = ++loadRequestIdRef.current;
      if (isManualRefresh) setRefreshing(true);
      try {
        await Promise.all(DATASET_KEYS.map((key) => loadDataset(key)));
      } finally {
        if (requestId === loadRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [loadDataset]
  );

  const handleModelTierFilterChange = useCallback(
    (nextTierId: number | 'all') => {
      if (modelSearchTimerRef.current !== null) {
        clearTimeout(modelSearchTimerRef.current);
        modelSearchTimerRef.current = null;
      }
      modelTierFilterRef.current = nextTierId;
      setModelTierFilter(nextTierId);
      void loadDataset('models', { showModelsLoading: true });
    },
    [loadDataset]
  );

  const handleModelSearchChange = useCallback(
    (nextSearch: string) => {
      modelSearchRef.current = nextSearch;
      setModelSearch(nextSearch);
      if (modelSearchTimerRef.current !== null) {
        clearTimeout(modelSearchTimerRef.current);
      }
      const requestId = ++datasetRequestIdsRef.current.models;
      loadingMoreModelsRef.current = false;
      setLoadingMoreModels(false);
      setLoadingModelsFilter(true);
      modelSearchTimerRef.current = setTimeout(() => {
        modelSearchTimerRef.current = null;
        void loadDataset('models', { expectedRequestId: requestId });
      }, 250);
    },
    [loadDataset]
  );

  const loadMoreModels = useCallback(async () => {
    if (loadingMoreModelsRef.current || !modelsHasMore) return;
    const requestId = datasetRequestIdsRef.current.models;
    loadingMoreModelsRef.current = true;
    setLoadingMoreModels(true);
    try {
      const from = modelsOffsetRef.current;
      const to = from + MODELS_PAGE_SIZE - 1;
      const { data, error } = await buildFilteredModelsQuery(
        modelTierFilterRef.current,
        modelSearchRef.current,
        false
      ).range(from, to);

      if (requestId !== datasetRequestIdsRef.current.models) return;
      if (error) throw error;

      const nextRows = (data || []) as CakeModelRow[];
      modelsOffsetRef.current = from + nextRows.length;
      setModels((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...nextRows.filter((m) => !seen.has(m.id))];
      });
      setModelsHasMore(
        nextRows.length === MODELS_PAGE_SIZE && modelsOffsetRef.current < filteredModelsTotalCount
      );
    } catch (err) {
      if (requestId === datasetRequestIdsRef.current.models) {
        notify('error', err instanceof Error ? err.message : t('admin.loadError'));
      }
    } finally {
      if (requestId === datasetRequestIdsRef.current.models) {
        loadingMoreModelsRef.current = false;
        setLoadingMoreModels(false);
      }
    }
  }, [filteredModelsTotalCount, modelsHasMore, notify, t]);

  const loadMoreQuotes = useCallback(async () => {
    if (loadingMoreQuotesRef.current || !quotesHasMore) return;
    const requestId = datasetRequestIdsRef.current.quotes;
    loadingMoreQuotesRef.current = true;
    setLoadingMoreQuotes(true);
    try {
      const from = quotesOffsetRef.current;
      const to = from + QUOTES_PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from('quote_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);

      if (requestId !== datasetRequestIdsRef.current.quotes) return;
      if (error) throw error;

      const nextRows = (data || []) as QuoteRequestRow[];
      quotesOffsetRef.current = from + nextRows.length;
      setQuotes((prev) => {
        const seen = new Set(prev.map((q) => q.id));
        return [...prev, ...nextRows.filter((q) => !seen.has(q.id))];
      });
      setQuotesHasMore(nextRows.length === QUOTES_PAGE_SIZE && quotesOffsetRef.current < quotesTotalCount);
    } catch (err) {
      if (requestId === datasetRequestIdsRef.current.quotes) {
        notify('error', err instanceof Error ? err.message : t('admin.loadError'));
      }
    } finally {
      if (requestId === datasetRequestIdsRef.current.quotes) {
        loadingMoreQuotesRef.current = false;
        setLoadingMoreQuotes(false);
      }
    }
  }, [quotesHasMore, quotesTotalCount, notify, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!mobileNavOpen) {
      if (wasMobileNavOpenRef.current) {
        wasMobileNavOpenRef.current = false;
        menuButtonRef.current?.focus();
      }
      return;
    }

    wasMobileNavOpenRef.current = true;
    (mobileCloseButtonRef.current ?? mobileDrawerRef.current)?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileNavOpen(false);
        return;
      }

      if (e.key !== 'Tab') return;
      const drawer = mobileDrawerRef.current;
      if (!drawer) return;

      const focusable = Array.from<HTMLElement>(
        drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter(
        (el) =>
          el.getClientRects().length > 0 &&
          window.getComputedStyle(el).visibility !== 'hidden'
      );

      if (focusable.length === 0) {
        e.preventDefault();
        drawer.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || active === first || !drawer.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !drawer.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMobileNavOpen(false);
    };

    document.addEventListener('keydown', handleKeyDown);
    mediaQuery.addEventListener('change', handleMediaChange);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      mediaQuery.removeEventListener('change', handleMediaChange);
    };
  }, [mobileNavOpen]);

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { id: 'overview', label: t('admin.tabs.overview'), icon: LayoutDashboard },
    { id: 'tiers', label: t('admin.tabs.tiers'), icon: Layers, badge: tiers.length },
    { id: 'models', label: t('admin.tabs.models'), icon: Images, badge: modelsTotalCount },
    { id: 'products', label: t('admin.tabs.products'), icon: UtensilsCrossed, badge: products.length },
    { id: 'testimonials', label: t('admin.tabs.testimonials'), icon: MessageSquareQuote, badge: testimonials.length },
    { id: 'quotes', label: t('admin.tabs.quotes'), icon: Inbox, badge: newQuotesCount || undefined },
  ];

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="p-5 border-b border-[#3A2F27] flex items-center gap-3">
        <img
          src="/Logo.jpeg"
          alt="Sweetmeats"
          className="w-10 h-10 rounded-full object-cover border border-[#524438]"
        />
        <div>
          <div className="font-playfair text-lg font-bold text-white leading-none">SWEETMEATS</div>
          <div className="text-[10px] uppercase tracking-widest text-[#E8C688] mt-1">
            {t('admin.consoleTag')}
          </div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const IconComp = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-[#B38743] text-white shadow-sm'
                  : 'text-[#D8CCC1] hover:bg-[#352A22] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <IconComp className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                    active
                      ? 'bg-white/20 text-white'
                      : item.id === 'quotes'
                        ? 'bg-amber-400 text-[#261E18]'
                        : 'bg-[#3A2F27] text-[#D8CCC1]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#3A2F27] space-y-2">
        <div className="px-2 py-1 text-[11px] text-[#A8988B] truncate" title={adminEmail}>
          {t('admin.signedInAs')}{' '}
          <span className="text-white font-medium block truncate">{adminEmail}</span>
        </div>
        <Link
          to="/"
          target="_blank"
          rel="noreferrer"
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#352A22] hover:bg-[#46382E] text-[#F3E8DF] text-xs font-medium transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5 text-[#E8C688]" />
          <span>{t('admin.viewLiveSite')}</span>
        </Link>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#493B31] hover:bg-rose-950/50 hover:border-rose-800 text-[#D8CCC1] hover:text-rose-200 text-xs font-medium transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t('admin.signOut')}</span>
        </button>
      </div>
    </div>
  );

  const modelsMatchCurrentFilter =
    loadedModelsQuery !== null &&
    loadedModelsQuery.tierId === modelTierFilter &&
    loadedModelsQuery.search === modelSearch.trim();
  const modelsPanelError = !modelsMatchCurrentFilter ? datasetErrors.models : undefined;

  const visibleFailedDatasets = DATASET_KEYS.filter((key) => {
    if (!datasetErrors[key]) return false;
    if (activeTab === 'overview') return true;
    if (activeTab === 'models') {
      if (key === 'tiers') return true;
      if (key === 'models') return !modelsPanelError;
      return false;
    }
    return activeTab === key;
  });

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#2D241E] font-poppins flex">
      {/* Desktop Sidebar */}
      <aside
        inert={mobileNavOpen}
        className="hidden lg:block w-64 bg-[#261E18] shrink-0 sticky top-0 h-screen"
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          ref={mobileDrawerRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('admin.mobileNavLabel')}
          tabIndex={-1}
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="w-64 bg-[#261E18] h-full shadow-2xl relative z-10">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <button
            ref={mobileCloseButtonRef}
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label={t('admin.closeMenu')}
            className="fixed top-4 right-4 z-20 w-9 h-9 rounded-full bg-white text-[#261E18] flex items-center justify-center shadow-lg"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div inert={mobileNavOpen} className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-[#EFE7DE] px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-white border border-[#E6DDD2] text-[#261E18]"
              aria-label={t('admin.openMenu')}
              aria-expanded={mobileNavOpen}
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="text-xs font-semibold uppercase tracking-widest text-[#B38743]">
              {navItems.find((n) => n.id === activeTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E6DDD2] text-[#4A3E34] text-xs font-medium hover:border-[#B38743] hover:text-[#B38743] transition-all shadow-2xs cursor-pointer"
              aria-label="Toggle Language"
              title="Changer de langue / Change language"
            >
              <Globe className="w-3.5 h-3.5 text-[#B38743]" />
              <span className="uppercase font-semibold">{isFr ? 'FR' : 'EN'}</span>
            </button>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadAll(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E6DDD2] hover:border-[#B38743] text-xs font-medium text-[#4A3E34] transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#B38743] ${refreshing ? 'animate-spin' : ''}`} />
              <span>{t('admin.sync')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#7A6D60]">
              <Loader2 className="w-8 h-8 animate-spin text-[#B38743]" />
              <p className="text-xs">{t('admin.loadingDb')}</p>
            </div>
          ) : (
            <>
              {visibleFailedDatasets.length > 0 && (
                <div role="alert" className="mb-6 space-y-2">
                  {visibleFailedDatasets.map((key) => {
                    const isRetrying = Boolean(retryingDatasets[key]);
                    return (
                      <div
                        key={key}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                          <span className="break-words">
                            {t('admin.datasetLoadError', {
                              dataset: t(`admin.tabs.${key}`),
                              error: datasetErrors[key],
                            })}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={isRetrying}
                          onClick={() => void retryDataset(key)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-200 hover:border-rose-400 disabled:opacity-60 text-rose-800 font-semibold shrink-0 self-start sm:self-auto cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} aria-hidden="true" />
                          <span>{t('admin.retry')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeTab === 'overview' && (
                <div className="space-y-8">
                  <div>
                    <h1 className="font-playfair text-3xl font-bold text-[#261E18]">
                      {t('admin.overview.welcome')}
                    </h1>
                    <p className="text-xs sm:text-sm text-[#7A6D60] mt-1">
                      {t('admin.overview.subtitle')}
                    </p>
                  </div>

                  {/* KPI Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                    <button
                      type="button"
                      onClick={() => setActiveTab('tiers')}
                      className="text-left bg-white rounded-2xl p-5 border border-[#E8DDCE] hover:border-[#B38743] transition-all shadow-2xs cursor-pointer"
                    >
                      <Layers className="w-5 h-5 text-[#B38743] mb-3" />
                      <div className="font-playfair text-2xl font-bold text-[#261E18]">{tiers.length}</div>
                      <div className="text-xs text-[#7A6D60] mt-0.5">{t('admin.overview.cakeTiers')}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('models')}
                      className="text-left bg-white rounded-2xl p-5 border border-[#E8DDCE] hover:border-[#B38743] transition-all shadow-2xs cursor-pointer"
                    >
                      <Images className="w-5 h-5 text-[#B38743] mb-3" />
                      <div className="font-playfair text-2xl font-bold text-[#261E18]">{modelsTotalCount}</div>
                      <div className="text-xs text-[#7A6D60] mt-0.5">{t('admin.overview.cakeDesigns')}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('products')}
                      className="text-left bg-white rounded-2xl p-5 border border-[#E8DDCE] hover:border-[#B38743] transition-all shadow-2xs cursor-pointer"
                    >
                      <UtensilsCrossed className="w-5 h-5 text-emerald-700 mb-3" />
                      <div className="font-playfair text-2xl font-bold text-[#261E18]">{products.length}</div>
                      <div className="text-xs text-[#7A6D60] mt-0.5">{t('admin.overview.pastriesSavory')}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('testimonials')}
                      className="text-left bg-white rounded-2xl p-5 border border-[#E8DDCE] hover:border-[#B38743] transition-all shadow-2xs cursor-pointer"
                    >
                      <MessageSquareQuote className="w-5 h-5 text-[#B38743] mb-3" />
                      <div className="font-playfair text-2xl font-bold text-[#261E18]">{testimonials.length}</div>
                      <div className="text-xs text-[#7A6D60] mt-0.5">{t('admin.overview.testimonials')}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('quotes')}
                      className="text-left bg-white rounded-2xl p-5 border border-[#E8DDCE] hover:border-[#B38743] transition-all shadow-2xs cursor-pointer col-span-2 lg:col-span-1"
                    >
                      <Inbox className="w-5 h-5 text-amber-600 mb-3" />
                      <div className="font-playfair text-2xl font-bold text-[#261E18]">
                        {newQuotesCount}
                        <span className="text-xs font-poppins font-normal text-[#8C7D70] ml-1">
                          / {quotesTotalCount}
                        </span>
                      </div>
                      <div className="text-xs text-[#7A6D60] mt-0.5">{t('admin.overview.newQuotes')}</div>
                    </button>
                  </div>

                  {/* Breakdown + Recent Quotes */}
                  <div className="grid lg:grid-cols-2 gap-6">
                    <div className="bg-white rounded-2xl border border-[#E8DDCE] p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-playfair text-lg font-bold text-[#261E18]">
                          {t('admin.overview.designsPerTier')}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('models')}
                          className="text-xs font-semibold text-[#B38743] hover:underline cursor-pointer"
                        >
                          {t('admin.overview.manageGallery')}
                        </button>
                      </div>
                      <div className="space-y-3">
                        {tiers.map((tier) => {
                          const count = modelCountsByTier[tier.id] || 0;
                          const pct = modelsTotalCount > 0 ? Math.round((count / modelsTotalCount) * 100) : 0;
                          return (
                            <div key={tier.id} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-medium text-[#261E18]">
                                  {tier.price_formatted} — {isFr ? tier.title_fr : tier.title_en}
                                </span>
                                <span className="text-[#7A6D60] font-semibold">{count}</span>
                              </div>
                              <div className="h-2 rounded-full bg-[#F2EBE2] overflow-hidden">
                                <div
                                  className="h-full bg-[#B38743] rounded-full"
                                  style={{ width: `${Math.max(pct, 3)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-[#E8DDCE] p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-playfair text-lg font-bold text-[#261E18]">
                          {t('admin.overview.recentQuotes')}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('quotes')}
                          className="text-xs font-semibold text-[#B38743] hover:underline cursor-pointer"
                        >
                          {t('admin.overview.openInbox')}
                        </button>
                      </div>
                      {quotes.length === 0 ? (
                        <p className="text-xs text-[#8C7D70] py-8 text-center">
                          {t('admin.overview.noQuotes')}
                        </p>
                      ) : (
                        <div className="divide-y divide-[#F2EBE2]">
                          {quotes.slice(0, 5).map((q) => (
                            <div key={q.id} className="py-3 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#261E18] truncate">
                                  {q.customer_name} — {q.occasion}
                                </div>
                                <div className="text-[11px] text-[#8C7D70] truncate">
                                  {q.budget_estimate || t('admin.overview.budgetNA')} • {q.event_date || t('admin.overview.dateNA')}
                                </div>
                              </div>
                              <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-[#FAF7F2] border border-[#E6DDD2] text-[#7A5B2F] shrink-0">
                                {t(`admin.quotes.status.${q.status}`)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'tiers' && (
                <CakeTiersPanel
                  tiers={tiers}
                  modelCounts={modelCountsByTier}
                  onRefresh={() => loadAll()}
                  onNotify={notify}
                />
              )}

              {activeTab === 'models' && (
                <CakeModelsPanel
                  tiers={tiers}
                  models={modelsMatchCurrentFilter ? models : []}
                  selectedTierId={modelTierFilter}
                  search={modelSearch}
                  totalModelsCount={modelsTotalCount}
                  filteredModelsTotalCount={modelsMatchCurrentFilter ? filteredModelsTotalCount : 0}
                  modelCountsByTier={modelCountsByTier}
                  loadingModels={loadingModelsFilter}
                  modelsError={modelsPanelError}
                  retryingModels={Boolean(retryingDatasets.models)}
                  hasMoreModels={modelsMatchCurrentFilter && modelsHasMore}
                  loadingMoreModels={loadingMoreModels}
                  onSelectTier={handleModelTierFilterChange}
                  onSearchChange={handleModelSearchChange}
                  onRetryModels={() => retryDataset('models')}
                  onLoadMoreModels={loadMoreModels}
                  onRefresh={() => loadAll()}
                  onNotify={notify}
                />
              )}

              {activeTab === 'products' && (
                <ProductsPanel
                  products={products}
                  onRefresh={() => loadAll()}
                  onNotify={notify}
                />
              )}

              {activeTab === 'testimonials' && (
                <TestimonialsPanel
                  testimonials={testimonials}
                  onRefresh={() => loadAll()}
                  onNotify={notify}
                />
              )}

              {activeTab === 'quotes' && (
                <QuoteRequestsPanel
                  quotes={quotes}
                  totalQuotesCount={quotesTotalCount}
                  hasMoreQuotes={quotesHasMore}
                  loadingMoreQuotes={loadingMoreQuotes}
                  onLoadMoreQuotes={loadMoreQuotes}
                  onRefresh={() => loadAll()}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Toast Feedback */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            data-admin-toast="true"
            className="fixed bottom-5 right-5 z-[60] pointer-events-none flex flex-col items-end gap-2 font-poppins"
          >
            <div role="status" aria-live="polite" aria-atomic="true">
              {toast && toast.politeness === 'polite' && (
                <div
                  className={`pointer-events-auto max-w-md flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-medium ${
                    toast.type === 'success'
                      ? 'bg-[#261E18] text-white border-[#3D3228]'
                      : 'bg-rose-600 text-white border-rose-700'
                  }`}
                >
                  {toast.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                  )}
                  <span>{toast.message}</span>
                </div>
              )}
            </div>
            <div role="alert" aria-live="assertive" aria-atomic="true">
              {toast && toast.politeness === 'assertive' && (
                <div className="pointer-events-auto max-w-md flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-medium bg-rose-600 text-white border-rose-700">
                  <AlertCircle className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                  <span>{toast.message}</span>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
