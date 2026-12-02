import { useState, useEffect, useCallback, useMemo } from 'react';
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
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialRow[]>([]);
  const [quotes, setQuotes] = useState<QuoteRequestRow[]>([]);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const toggleLanguage = () => {
    void i18n.changeLanguage(isFr ? 'en' : 'fr');
  };

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 3500);
  }, []);

  const loadAll = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    try {
      const [tiersRes, modelsRes, productsRes, testimonialsRes, quotesRes] = await Promise.all([
        supabase.from('cake_tiers').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
        supabase
          .from('cake_models')
          .select('*')
          .order('is_featured', { ascending: false })
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase
          .from('products')
          .select('*')
          .order('category', { ascending: true })
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase
          .from('testimonials')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase.from('quote_requests').select('*').order('created_at', { ascending: false }),
      ]);

      if (tiersRes.error) throw tiersRes.error;
      if (modelsRes.error) throw modelsRes.error;
      if (productsRes.error) throw productsRes.error;
      if (testimonialsRes.error) throw testimonialsRes.error;
      if (quotesRes.error) throw quotesRes.error;

      setTiers((tiersRes.data || []) as CakeTierRow[]);
      setModels((modelsRes.data || []) as CakeModelRow[]);
      setProducts((productsRes.data || []) as ProductRow[]);
      setTestimonials((testimonialsRes.data || []) as TestimonialRow[]);
      setQuotes((quotesRes.data || []) as QuoteRequestRow[]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : t('admin.loadError'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [notify, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const modelCountsByTier = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const m of models) {
      counts[m.tier_id] = (counts[m.tier_id] || 0) + 1;
    }
    return counts;
  }, [models]);

  const newQuotesCount = useMemo(
    () => quotes.filter((q) => q.status === 'new').length,
    [quotes]
  );

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { id: 'overview', label: t('admin.tabs.overview'), icon: LayoutDashboard },
    { id: 'tiers', label: t('admin.tabs.tiers'), icon: Layers, badge: tiers.length },
    { id: 'models', label: t('admin.tabs.models'), icon: Images, badge: models.length },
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

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#2D241E] font-poppins flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-[#261E18] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#261E18] h-full shadow-2xl relative z-10">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="fixed top-4 right-4 z-20 w-9 h-9 rounded-full bg-white text-[#261E18] flex items-center justify-center shadow-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-[#EFE7DE] px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-white border border-[#E6DDD2] text-[#261E18]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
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
                      <div className="font-playfair text-2xl font-bold text-[#261E18]">{models.length}</div>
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
                          / {quotes.length}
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
                          const pct = models.length > 0 ? Math.round((count / models.length) * 100) : 0;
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
                  models={models}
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
                  onRefresh={() => loadAll()}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-medium ${
            toast.type === 'success'
              ? 'bg-[#261E18] text-white border-[#3D3228]'
              : 'bg-rose-600 text-white border-rose-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-white shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
