import { useState, useMemo, useRef, useEffect, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import CountUp from 'react-countup';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'motion/react';
import { AnimatedTestimonials } from '../components/ui/testimonial';
import {
  useStorefrontData,
  submitQuoteRequest,
  type StorefrontCakeTier,
  type StorefrontCakeModel,
  type StorefrontProduct,
} from '../hooks/useStorefrontData';

const WHATSAPP_PHONE = '23799306723';

export default function Storefront() {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const { tiers, sweetPastries, savoryCatering, testimonials } = useStorefrontData();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedTierFilter, setSelectedTierFilter] = useState<string>('all');

  // Gallery Modal state
  const [activeModalTier, setActiveModalTier] = useState<StorefrontCakeTier | null>(null);

  // Lightbox Preview state
  const [activeLightbox, setActiveLightbox] = useState<{
    tier: StorefrontCakeTier;
    models: StorefrontCakeModel[];
    index: number;
  } | null>(null);

  // Custom Quote Form state
  const [quoteName, setQuoteName] = useState('');
  const [quoteOccasion, setQuoteOccasion] = useState('');
  const [quoteDate, setQuoteDate] = useState('');
  const [quoteGuests, setQuoteGuests] = useState('');
  const [quoteBudget, setQuoteBudget] = useState('15 000 - 25 000 FCFA');
  const [quoteFlavor, setQuoteFlavor] = useState('');
  const [quoteStatus, setQuoteStatus] = useState<'idle' | 'saved' | 'whatsapp_only'>('idle');
  const quoteSubmitIdRef = useRef(0);
  const quoteStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      quoteSubmitIdRef.current += 1;
      if (quoteStatusTimerRef.current !== null) {
        clearTimeout(quoteStatusTimerRef.current);
      }
    };
  }, []);

  const totalModelsCount = useMemo(
    () => tiers.reduce((sum, tier) => sum + tier.models.length, 0),
    [tiers]
  );

  const heroSignatureTier = useMemo(
    () => tiers.find((tier) => tier.slug === '15k') || tiers[0] || null,
    [tiers]
  );

  const testimonialsData = useMemo(() => {
    return testimonials.map((item) => ({
      quote: isFr ? item.quoteFr : item.quoteEn,
      name: item.name,
      designation: item.designation,
      src: item.imageUrl,
    }));
  }, [testimonials, isFr]);

  const toggleLanguage = () => {
    const nextLang = isFr ? 'en' : 'fr';
    i18n.changeLanguage(nextLang);
  };

  const getTierTitle = (tier: StorefrontCakeTier) => (isFr ? tier.titleFr : tier.titleEn);
  const getTierDesc = (tier: StorefrontCakeTier) => (isFr ? tier.descriptionFr : tier.descriptionEn);

  const duplicateTierPriceLabels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tier of tiers) {
      const key = tier.priceFormatted.trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const duplicates = new Set<string>();
    counts.forEach((count, key) => {
      if (count > 1) duplicates.add(key);
    });
    return duplicates;
  }, [tiers]);

  const getTierFilterLabel = (tier: StorefrontCakeTier) => {
    const key = tier.priceFormatted.trim().toLowerCase();
    if (!duplicateTierPriceLabels.has(key)) return tier.priceFormatted;
    const rawTitle = (isFr ? tier.titleFr : tier.titleEn).trim();
    const shortTitle = rawTitle.replace(/\s*\([^)]*fcfa[^)]*\)\s*$/i, '').trim();
    return shortTitle ? `${tier.priceFormatted} · ${shortTitle}` : tier.priceFormatted;
  };

  const getProductTitle = (item: StorefrontProduct) => (isFr ? item.titleFr : item.titleEn);
  const getProductDesc = (item: StorefrontProduct) => (isFr ? item.descriptionFr : item.descriptionEn);
  const getProductBadge = (item: StorefrontProduct) => (isFr ? item.badgeFr : item.badgeEn);

  const getCakeOrderLink = (tier: StorefrontCakeTier, model: StorefrontCakeModel) => {
    const msg = [
      `Bonjour Sweetmeats ! 👋`,
      `Je viens de votre site web et je souhaite commander ce gâteau :`,
      `• Gamme : ${tier.priceFormatted}`,
      `• Modèle : Réf #${model.refCode}`,
      `Pouvez-vous me confirmer les disponibilités et modalités de commande ? Merci !`,
    ].join('\n');
    return `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(msg)}`;
  };

  const getProductOrderLink = (item: StorefrontProduct) => {
    const title = getProductTitle(item);
    const msg = [
      `Bonjour Sweetmeats ! 👋`,
      `Je viens de votre site web et je souhaite commander :`,
      `• Article : ${title}`,
      item.priceFormatted ? `• Format / Prix : ${item.priceFormatted}` : '',
      `Pouvez-vous me communiquer les détails de commande et délais de livraison ? Merci !`,
    ]
      .filter(Boolean)
      .join('\n');
    return `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(msg)}`;
  };

  const handleCustomQuoteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const msg = [
      `Bonjour Sweetmeats ! 👋`,
      `Je souhaite demander un devis personnalisé :`,
      `• Nom : ${quoteName.trim() || 'Non renseigné'}`,
      `• Événement : ${quoteOccasion.trim() || 'Non renseigné'}`,
      quoteDate ? `• Date prévue : ${quoteDate}` : '',
      quoteGuests ? `• Nombre d'invités / parts : ${quoteGuests}` : '',
      quoteBudget ? `• Budget approximatif : ${quoteBudget}` : '',
      quoteFlavor ? `• Thème ou Saveurs : ${quoteFlavor}` : '',
      `Pouvez-vous me recontacter avec une proposition ? Merci !`,
    ]
      .filter(Boolean)
      .join('\n');

    // Open WhatsApp immediately so database latency or failure never blocks customer contact
    window.open(
      `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );

    const submitId = ++quoteSubmitIdRef.current;
    if (quoteStatusTimerRef.current !== null) {
      clearTimeout(quoteStatusTimerRef.current);
      quoteStatusTimerRef.current = null;
    }

    let saved = false;
    try {
      // Persist inquiry in Supabase so it appears in /admin
      saved = await submitQuoteRequest({
        customerName: quoteName,
        occasion: quoteOccasion,
        eventDate: quoteDate || undefined,
        guestCount: quoteGuests || undefined,
        budgetEstimate: quoteBudget || undefined,
        flavorOrTheme: quoteFlavor || undefined,
      });
    } catch {
      saved = false;
    }

    if (submitId !== quoteSubmitIdRef.current) return;

    setQuoteStatus(saved ? 'saved' : 'whatsapp_only');
    quoteStatusTimerRef.current = setTimeout(() => {
      quoteStatusTimerRef.current = null;
      setQuoteStatus('idle');
    }, 5000);
  };

  const displayedTiers = useMemo(() => {
    if (selectedTierFilter === 'all') return tiers;
    return tiers.filter((tier) => tier.slug === selectedTierFilter);
  }, [tiers, selectedTierFilter]);

  const handleLightboxNav = (direction: 'prev' | 'next') => {
    if (!activeLightbox) return;
    const count = activeLightbox.models.length;
    if (count <= 1) return;
    let nextIndex = direction === 'next' ? activeLightbox.index + 1 : activeLightbox.index - 1;
    if (nextIndex < 0) nextIndex = count - 1;
    if (nextIndex >= count) nextIndex = 0;

    setActiveLightbox({
      ...activeLightbox,
      index: nextIndex,
    });
  };

  return (
    <div className="bg-[#FAF7F2] text-[#2D241E] font-poppins antialiased selection:bg-[#E2B1B1] selection:text-white relative min-h-screen">
      {/* Sticky Header with Scrolling Announcement Banner & Navigation */}
      <header className="sticky top-0 z-40 shadow-xs">
        <div className="bg-[#261E18] text-[#F3E8DF] py-2 border-b border-[#3D322A] overflow-hidden select-none">
          <div className="animate-marquee flex items-center whitespace-nowrap gap-8 text-xs font-light tracking-wide">
            <div className="flex items-center gap-8 shrink-0">
              <span className="flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span className="font-medium text-white">{t('Delivery Available')}</span>
              </span>
              <span className="text-[#B38743]">•</span>
              <span className="text-[#E8D5C4]">{t('Budget Friendly Desc')}</span>
              <span className="text-[#B38743]">•</span>
              <span className="text-stone-300">🎂 Gâteaux d&apos;anniversaire &amp; cérémonies sur commande</span>
              <span className="text-[#B38743]">•</span>
              <a
                href="https://www.tiktok.com/@imelda.gaelle.maa"
                target="_blank"
                rel="noreferrer"
                className="text-white hover:text-[#EE1D52] transition-colors flex items-center gap-1.5"
              >
                <span>🎵 TikTok : @Sweetmeats</span>
              </a>
              <span className="text-[#B38743]">•</span>
              <span className="text-amber-200">✨ Service traiteur apéritif salé &amp; sucré</span>
              <span className="text-[#B38743]">•</span>
              <span className="text-stone-300">💬 Commandes rapides au +237 99 30 67 23</span>
              <span className="text-[#B38743]">•</span>
            </div>

            <div className="flex items-center gap-8 shrink-0" aria-hidden="true">
              <span className="flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span className="font-medium text-white">{t('Delivery Available')}</span>
              </span>
              <span className="text-[#B38743]">•</span>
              <span className="text-[#E8D5C4]">{t('Budget Friendly Desc')}</span>
              <span className="text-[#B38743]">•</span>
              <span className="text-stone-300">🎂 Gâteaux d&apos;anniversaire &amp; cérémonies sur commande</span>
              <span className="text-[#B38743]">•</span>
              <a
                href="https://www.tiktok.com/@imelda.gaelle.maa"
                target="_blank"
                rel="noreferrer"
                className="text-white hover:text-[#EE1D52] transition-colors flex items-center gap-1.5"
              >
                <span>🎵 TikTok : @Sweetmeats</span>
              </a>
              <span className="text-[#B38743]">•</span>
              <span className="text-amber-200">✨ Service traiteur apéritif salé &amp; sucré</span>
              <span className="text-[#B38743]">•</span>
              <span className="text-stone-300">💬 Commandes rapides au +237 99 30 67 23</span>
              <span className="text-[#B38743]">•</span>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="backdrop-blur-md bg-[#FAF7F2]/95 border-b border-[#EFE7DE] transition-all">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-20">
              <a href="#" className="flex items-center gap-3 group">
                <img
                  src="/Logo.jpeg"
                  alt="Sweetmeats Logo"
                  className="h-11 w-11 object-cover rounded-full border border-[#D9C8B5] shadow-xs group-hover:scale-105 transition-transform"
                />
                <div>
                  <span className="font-playfair text-xl sm:text-2xl font-bold tracking-tight text-[#261E18] block leading-none">
                    SWEETMEATS
                  </span>
                  <span className="text-[10px] uppercase tracking-widest text-[#B38743] font-medium block mt-1">
                    Pâtisserie Fine &amp; Traiteur
                  </span>
                </div>
              </a>

              <div className="hidden lg:flex items-center space-x-7">
                <a href="#cakes" className="text-sm font-medium text-[#6B5E52] hover:text-[#B38743] transition-colors">
                  {t('Cakes')}
                </a>
                <a href="#pastries" className="text-sm font-medium text-[#6B5E52] hover:text-[#B38743] transition-colors">
                  {t('Pastries')}
                </a>
                <a href="#savory" className="text-sm font-medium text-[#6B5E52] hover:text-[#B38743] transition-colors">
                  {t('Savory')}
                </a>
                <a href="#custom" className="text-sm font-medium text-[#6B5E52] hover:text-[#B38743] transition-colors">
                  {t('CustomOrders')}
                </a>
                <a href="#about" className="text-sm font-medium text-[#6B5E52] hover:text-[#B38743] transition-colors">
                  {t('About')}
                </a>
              </div>

              <div className="flex items-center gap-2 sm:gap-4">
                <button
                  onClick={toggleLanguage}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E6DDD2] text-[#4A3E34] text-xs font-medium hover:border-[#B38743] hover:text-[#B38743] transition-all shadow-xs"
                  aria-label="Toggle Language"
                  title="Changer de langue / Change language"
                >
                  <Icon icon="solar:global-linear" className="text-base text-[#B38743]" />
                  <span className="uppercase font-semibold">{isFr ? 'FR' : 'EN'}</span>
                </button>

                <a
                  href="https://www.tiktok.com/@imelda.gaelle.maa"
                  target="_blank"
                  rel="noreferrer"
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-black hover:text-white border border-[#E6DDD2] text-[#261E18] text-xs font-medium transition-all shadow-xs group"
                  title="TikTok: @Sweetmeats"
                >
                  <Icon icon="ic:baseline-tiktok" className="text-base text-[#EE1D52] group-hover:text-white transition-colors" />
                  <span>TikTok</span>
                </a>

                <a
                  href={`https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent('Bonjour Sweetmeats, je viens de votre site et je souhaite passer une commande !')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden sm:inline-flex items-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white text-xs sm:text-sm font-medium px-5 py-2.5 rounded-full transition-all shadow-md hover:shadow-lg active:scale-95"
                >
                  <Icon icon="solar:chat-round-dots-linear" className="text-base text-emerald-400" />
                  <span>WhatsApp</span>
                </a>

                <button
                  onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                  className="lg:hidden inline-flex items-center justify-center w-10 h-10 text-[#261E18] hover:bg-white rounded-full border border-[#E6DDD2] transition-colors"
                  aria-label="Toggle Menu"
                >
                  <Icon icon={isMobileMenuOpen ? 'solar:close-circle-linear' : 'solar:hamburger-menu-linear'} className="text-2xl" />
                </button>
              </div>
            </div>
          </div>
        </nav>
      </header>

      {/* Mobile Drawer Menu */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-50 bg-[#FAF7F2] flex flex-col justify-between p-6 overflow-y-auto lg:hidden"
          >
            <div className="flex items-center justify-between pb-5 border-b border-[#E6DDD2]">
              <div className="flex items-center gap-3">
                <img
                  src="/Logo.jpeg"
                  alt="Sweetmeats Logo"
                  className="h-10 w-10 object-cover rounded-full border border-[#D9C8B5]"
                />
                <div>
                  <span className="font-playfair text-xl font-bold tracking-tight text-[#261E18] block leading-none">
                    SWEETMEATS
                  </span>
                  <span className="text-[10px] uppercase tracking-widest text-[#B38743] font-medium block mt-1">
                    Pâtisserie Fine &amp; Traiteur
                  </span>
                </div>
              </div>
              <button
                onClick={() => setIsMobileMenuOpen(false)}
                className="w-10 h-10 rounded-full bg-white text-[#261E18] border border-[#E6DDD2] flex items-center justify-center shadow-xs"
                aria-label="Fermer le menu"
              >
                <Icon icon="solar:close-circle-linear" className="text-2xl" />
              </button>
            </div>

            <div className="flex flex-col space-y-4 py-8 text-center my-auto">
              <a href="#cakes" onClick={() => setIsMobileMenuOpen(false)} className="text-xl font-medium text-[#261E18] py-2 hover:text-[#B38743] transition-colors">
                {t('Cakes')}
              </a>
              <a href="#pastries" onClick={() => setIsMobileMenuOpen(false)} className="text-xl font-medium text-[#261E18] py-2 hover:text-[#B38743] transition-colors">
                {t('Pastries')}
              </a>
              <a href="#savory" onClick={() => setIsMobileMenuOpen(false)} className="text-xl font-medium text-[#261E18] py-2 hover:text-[#B38743] transition-colors">
                {t('Savory')}
              </a>
              <a href="#custom" onClick={() => setIsMobileMenuOpen(false)} className="text-xl font-medium text-[#261E18] py-2 hover:text-[#B38743] transition-colors">
                {t('CustomOrders')}
              </a>
              <a href="#about" onClick={() => setIsMobileMenuOpen(false)} className="text-xl font-medium text-[#261E18] py-2 hover:text-[#B38743] transition-colors">
                {t('About')}
              </a>
            </div>

            <div className="pt-6 border-t border-[#E6DDD2] flex flex-col gap-3">
              <a
                href={`https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent('Bonjour Sweetmeats, je souhaite passer une commande !')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white py-3.5 rounded-full text-sm font-medium shadow-md"
              >
                <Icon icon="solar:chat-round-dots-linear" className="text-emerald-400 text-lg" />
                <span>Commander sur WhatsApp</span>
              </a>

              <a
                href="https://www.tiktok.com/@imelda.gaelle.maa"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 bg-black hover:bg-stone-900 text-white py-3 rounded-full text-sm font-medium border border-stone-800"
              >
                <Icon icon="ic:baseline-tiktok" className="text-lg text-[#EE1D52]" />
                <span>TikTok: @Sweetmeats</span>
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hero Section */}
      <section className="relative pt-12 pb-20 lg:pt-20 lg:pb-32 overflow-hidden bg-gradient-to-b from-[#FAF7F2] via-[#F5EFE6] to-[#FAF7F2]">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[#E8D4BA]/25 rounded-full blur-3xl pointer-events-none"></div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-8 items-center">
            <div className="lg:col-span-7 max-w-2xl text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EFE4D6] border border-[#DFCBB5] text-[#7A5B2F] text-xs font-medium mb-6">
                <Icon icon="solar:cupcake-linear" className="text-sm" />
                <span>Pâtisserie Fine &amp; Traiteur Salé</span>
              </div>

              <h1 className="font-playfair text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#261E18] leading-[1.15] mb-6">
                {t('Delicious Cakes')}{' '}
                <span className="text-[#B38743] italic font-normal block sm:inline">
                  {t('Made With Love')}
                </span>
              </h1>

              <p className="text-base sm:text-lg text-[#6B5E52] mb-8 font-light leading-relaxed">
                {t('Hero Description')}
              </p>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4">
                <a
                  href="#cakes"
                  className="inline-flex items-center gap-2 bg-[#B38743] hover:bg-[#9B7336] text-white text-sm font-medium px-7 py-4 rounded-full transition-all shadow-md hover:shadow-lg active:scale-95"
                >
                  <Icon icon="solar:gift-linear" className="text-lg" />
                  <span>{t('Explore Menu')}</span>
                </a>
                <a
                  href="#savory"
                  className="inline-flex items-center gap-2 bg-white hover:bg-[#F3EAE0] text-[#261E18] border border-[#DDD0C2] text-sm font-medium px-6 py-4 rounded-full transition-all shadow-xs"
                >
                  <Icon icon="solar:chef-hat-heart-linear" className="text-lg text-[#B38743]" />
                  <span>{t('Savory')}</span>
                </a>
              </div>

              <div className="mt-10 pt-8 border-t border-[#E8DDCE] grid grid-cols-3 gap-4 text-center lg:text-left">
                <div>
                  <p className="font-playfair text-2xl font-bold text-[#261E18]">
                    <CountUp end={totalModelsCount} duration={1.5} enableScrollSpy scrollSpyOnce />+
                  </p>
                  <p className="text-xs text-[#7A6D60] uppercase tracking-wider font-medium mt-1">
                    Modèles Disponibles
                  </p>
                </div>
                <div>
                  <p className="font-playfair text-2xl font-bold text-[#B38743]">
                    {tiers.length} Gammes
                  </p>
                  <p className="text-xs text-[#7A6D60] uppercase tracking-wider font-medium mt-1">
                    Dès {tiers[0]?.priceFormatted || '10 000 FCFA'}
                  </p>
                </div>
                <div>
                  <p className="font-playfair text-2xl font-bold text-[#261E18]">100%</p>
                  <p className="text-xs text-[#7A6D60] uppercase tracking-wider font-medium mt-1">
                    Fait Maison &amp; Frais
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative">
              <div className="relative mx-auto max-w-sm sm:max-w-md">
                <div className="aspect-[4/5] rounded-3xl overflow-hidden shadow-2xl border-4 border-white bg-[#EFE8DF] relative group">
                  <img
                    src="/hero_image.jpeg"
                    alt="Signature Celebration Cake"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex flex-col justify-end p-6 text-white">
                    <span className="inline-block bg-[#B38743] text-white text-xs font-semibold px-3 py-1 rounded-full w-fit mb-2">
                      Gamme Signature
                    </span>
                    <h3 className="font-playfair text-2xl font-medium">
                      {heroSignatureTier?.priceFormatted || '15 000 FCFA'}
                    </h3>
                    <p className="text-xs text-stone-200 mt-1">Drip Cake &amp; décors personnalisés</p>
                  </div>
                </div>

                <div className="absolute -top-6 -left-6 bg-white p-3.5 rounded-2xl shadow-xl border border-[#EBE1D5] flex items-center gap-3 animate-pulse">
                  <img
                    src={sweetPastries[0]?.imageUrl || '/Bouquet de cupcake.jpeg'}
                    alt="Cupcake floral"
                    className="w-12 h-12 rounded-xl object-cover"
                  />
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-[#B38743] block">
                      Spécialité
                    </span>
                    <span className="text-xs font-medium text-[#261E18] block">
                      Bouquet de Cupcakes
                    </span>
                  </div>
                </div>

                <div className="absolute -bottom-6 -right-6 bg-white p-3.5 rounded-2xl shadow-xl border border-[#EBE1D5] flex items-center gap-3">
                  <img
                    src={savoryCatering[0]?.imageUrl || '/Mini Burger, Sandwich, Babouts, quiche.jpeg'}
                    alt="Plateau cocktail"
                    className="w-12 h-12 rounded-xl object-cover"
                  />
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-emerald-600 block">
                      Traiteur Cocktail
                    </span>
                    <span className="text-xs font-medium text-[#261E18] block">
                      Mini Burgers &amp; Salés
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Value Pillars */}
      <section className="py-16 bg-white border-y border-[#EFE7DE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-3 gap-8">
            <div className="flex items-start gap-4 p-4 rounded-2xl">
              <div className="w-12 h-12 rounded-2xl bg-[#F6EDE2] text-[#B38743] flex items-center justify-center shrink-0">
                <Icon icon="solar:oven-linear" className="text-2xl" />
              </div>
              <div>
                <h3 className="font-playfair text-lg font-bold text-[#261E18] mb-1">
                  {t('Freshly Baked')}
                </h3>
                <p className="text-xs sm:text-sm text-[#7A6D60] leading-relaxed">
                  {t('Freshly Baked Desc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 p-4 rounded-2xl">
              <div className="w-12 h-12 rounded-2xl bg-[#EAF2ED] text-emerald-700 flex items-center justify-center shrink-0">
                <Icon icon="solar:tag-price-linear" className="text-2xl" />
              </div>
              <div>
                <h3 className="font-playfair text-lg font-bold text-[#261E18] mb-1">
                  {t('Budget Friendly')}
                </h3>
                <p className="text-xs sm:text-sm text-[#7A6D60] leading-relaxed">
                  {t('Budget Friendly Desc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 p-4 rounded-2xl">
              <div className="w-12 h-12 rounded-2xl bg-[#FBEFEF] text-[#C26565] flex items-center justify-center shrink-0">
                <Icon icon="solar:magic-stick-3-linear" className="text-2xl" />
              </div>
              <div>
                <h3 className="font-playfair text-lg font-bold text-[#261E18] mb-1">
                  {t('Customizable')}
                </h3>
                <p className="text-xs sm:text-sm text-[#7A6D60] leading-relaxed">
                  {t('Customizable Desc')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CAKES CATALOG BY BUDGET */}
      <section id="cakes" className="py-24 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="text-xs font-semibold text-[#B38743] tracking-widest uppercase mb-2 block">
              {t('Cakes Section Tag')}
            </span>
            <h2 className="font-playfair text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#261E18] mb-4">
              {t('Cakes Section Title')}
            </h2>
            <p className="text-sm sm:text-base text-[#6B5E52] font-light">
              {t('Cakes Section Desc')}
            </p>
          </div>

          {/* Budget Filter Tabs */}
          <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap mb-16">
            <button
              onClick={() => setSelectedTierFilter('all')}
              className={`px-4 sm:px-5 py-2.5 rounded-full text-xs sm:text-sm font-medium transition-all ${
                selectedTierFilter === 'all'
                  ? 'bg-[#261E18] text-white shadow-md'
                  : 'bg-white text-[#6B5E52] border border-[#E0D5C7] hover:border-[#B38743] hover:text-[#B38743]'
              }`}
            >
              {t('allBudgets')}
            </button>
            {tiers.map((tier) => (
              <button
                key={tier.id}
                onClick={() => setSelectedTierFilter(tier.slug)}
                className={`px-4 sm:px-5 py-2.5 rounded-full text-xs sm:text-sm font-medium transition-all flex items-center gap-2 ${
                  selectedTierFilter === tier.slug
                    ? 'bg-[#B38743] text-white shadow-md'
                    : 'bg-white text-[#6B5E52] border border-[#E0D5C7] hover:border-[#B38743] hover:text-[#B38743]'
                }`}
              >
                <span>{getTierFilterLabel(tier)}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                    selectedTierFilter === tier.slug ? 'bg-white/20 text-white' : 'bg-[#F2ECE3] text-[#7A6D60]'
                  }`}
                >
                  {tier.models.length}
                </span>
              </button>
            ))}
          </div>

          {/* Tiers List */}
          <div className="space-y-20">
            {displayedTiers.map((tier) => {
              const featuredModels = tier.models.slice(0, 8);

              return (
                <div key={tier.id} className="bg-[#FAF7F2] rounded-3xl p-6 sm:p-8 border border-[#EBE1D5] shadow-xs">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 mb-8 border-b border-[#EBE1D5]">
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <span className="bg-[#B38743] text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                          {tier.priceFormatted}
                        </span>
                        <span className="text-xs text-[#7A6D60] font-medium">
                          {tier.models.length} modèles disponibles
                        </span>
                      </div>
                      <h3 className="font-playfair text-2xl sm:text-3xl font-bold text-[#261E18]">
                        {getTierTitle(tier)}
                      </h3>
                      <p className="text-sm text-[#7A6D60] max-w-xl mt-1">
                        {getTierDesc(tier)}
                      </p>
                    </div>

                    {tier.models.length > 0 && (
                      <button
                        onClick={() => setActiveModalTier(tier)}
                        className="self-start md:self-auto inline-flex items-center gap-2 bg-white hover:bg-[#F5ECE1] text-[#261E18] border border-[#DFCBB5] text-xs sm:text-sm font-medium px-5 py-2.5 rounded-full transition-all shadow-xs shrink-0"
                      >
                        <Icon icon="solar:gallery-wide-linear" className="text-lg text-[#B38743]" />
                        <span>{t('viewAllInTier', { count: tier.models.length })}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                    {featuredModels.map((model, idx) => (
                      <div
                        key={model.id}
                        className="group bg-white rounded-2xl overflow-hidden border border-[#EFE8DF] shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col"
                      >
                        <div
                          onClick={() =>
                            setActiveLightbox({
                              tier,
                              models: tier.models,
                              index: idx,
                            })
                          }
                          className="aspect-square bg-[#F5ECE1] relative overflow-hidden cursor-pointer"
                        >
                          <img
                            src={model.imageUrl}
                            alt={model.title || `Gâteau ${tier.priceFormatted} - ${model.refCode}`}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <span className="bg-white/90 backdrop-blur-xs text-[#261E18] text-xs font-medium px-3 py-1.5 rounded-full shadow-md flex items-center gap-1.5">
                              <Icon icon="solar:magnifer-zoom-in-linear" className="text-sm" />
                              Agrandir
                            </span>
                          </div>
                          <span className="absolute top-2.5 left-2.5 bg-black/60 backdrop-blur-xs text-white text-[10px] font-semibold px-2 py-0.5 rounded-md">
                            #{model.refCode}
                          </span>
                        </div>

                        <div className="p-3.5 flex flex-col justify-between flex-grow">
                          <div className="flex items-center justify-between mb-3 gap-2">
                            <span className="font-playfair font-bold text-sm sm:text-base text-[#261E18]">
                              {tier.priceFormatted}
                            </span>
                            <span className="text-[10px] text-[#8C7D70] font-medium uppercase tracking-wider truncate">
                              {model.title || 'Fait sur mesure'}
                            </span>
                          </div>

                          <a
                            href={getCakeOrderLink(tier, model)}
                            target="_blank"
                            rel="noreferrer"
                            className="w-full inline-flex items-center justify-center gap-1.5 bg-[#FAF7F2] hover:bg-[#261E18] text-[#261E18] hover:text-white border border-[#E6DDD2] hover:border-[#261E18] py-2 rounded-xl text-xs font-medium transition-all"
                          >
                            <Icon icon="solar:chat-round-dots-linear" className="text-sm text-emerald-500" />
                            <span>{t('orderThisModel')}</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>

                  {tier.models.length > 0 && (
                    <div className="mt-8 text-center pt-6 border-t border-[#EFE7DE]">
                      <button
                        onClick={() => setActiveModalTier(tier)}
                        className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#B38743] hover:text-[#8E672B] transition-colors"
                      >
                        <span>{t('viewAllInTier', { count: tier.models.length })}</span>
                        <Icon icon="solar:arrow-right-linear" className="text-base" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SWEET PASTRIES & MIGNARDISES */}
      <section id="pastries" className="py-24 bg-white border-t border-[#EFE7DE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-semibold text-[#B38743] tracking-widest uppercase mb-2 block">
              {t('sweetSectionTag')}
            </span>
            <h2 className="font-playfair text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#261E18] mb-4">
              {t('sweetSectionTitle')}
            </h2>
            <p className="text-sm sm:text-base text-[#6B5E52] font-light">
              {t('sweetSectionDesc')}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {sweetPastries.map((item) => {
              const badge = getProductBadge(item);
              return (
                <div
                  key={item.id}
                  className="group bg-[#FAF7F2] rounded-3xl p-4 border border-[#EFE8DF] shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-white mb-4 relative">
                      <img
                        src={item.imageUrl}
                        alt={getProductTitle(item)}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                      />
                      {badge && (
                        <span className="absolute top-3 right-3 bg-[#261E18]/80 backdrop-blur-xs text-white text-[10px] font-medium px-2.5 py-1 rounded-full uppercase tracking-wider">
                          {badge}
                        </span>
                      )}
                    </div>
                    <h3 className="font-playfair text-lg font-bold text-[#261E18] mb-1">
                      {getProductTitle(item)}
                    </h3>
                    <p className="text-xs text-[#7A6D60] leading-relaxed mb-4">
                      {getProductDesc(item)}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#EAE1D5]">
                    <div className="flex items-center justify-between mb-3 text-xs">
                      <span className="font-semibold text-[#B38743]">{item.priceFormatted}</span>
                      <span className="text-[#8C7D70]">Frais &amp; Fait Maison</span>
                    </div>
                    <a
                      href={getProductOrderLink(item)}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white py-2.5 rounded-xl text-xs font-medium transition-colors"
                    >
                      <Icon icon="solar:cart-plus-linear" className="text-sm" />
                      <span>{t('Order on WhatsApp')}</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SAVORY CATERING & FINGER FOOD */}
      <section id="savory" className="py-24 bg-[#F5EFE6] border-t border-[#EAE1D5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-semibold text-emerald-700 tracking-widest uppercase mb-2 block">
              {t('savorySectionTag')}
            </span>
            <h2 className="font-playfair text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#261E18] mb-4">
              {t('savorySectionTitle')}
            </h2>
            <p className="text-sm sm:text-base text-[#6B5E52] font-light">
              {t('savorySectionDesc')}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {savoryCatering.map((item) => {
              const badge = getProductBadge(item);
              return (
                <div
                  key={item.id}
                  className="group bg-white rounded-3xl p-4 border border-[#E8DDCE] shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-[#FAF7F2] mb-4 relative">
                      <img
                        src={item.imageUrl}
                        alt={getProductTitle(item)}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                      />
                      {badge && (
                        <span className="absolute top-3 right-3 bg-emerald-700 text-white text-[10px] font-medium px-2.5 py-1 rounded-full uppercase tracking-wider">
                          {badge}
                        </span>
                      )}
                    </div>
                    <h3 className="font-playfair text-lg font-bold text-[#261E18] mb-1">
                      {getProductTitle(item)}
                    </h3>
                    <p className="text-xs text-[#7A6D60] leading-relaxed mb-4">
                      {getProductDesc(item)}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#EAE1D5]">
                    <div className="flex items-center justify-between mb-3 text-xs">
                      <span className="font-semibold text-[#B38743]">{item.priceFormatted}</span>
                      <span className="text-emerald-700 font-medium">Pour réceptions</span>
                    </div>
                    <a
                      href={getProductOrderLink(item)}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 bg-[#FAF7F2] hover:bg-[#261E18] hover:text-white text-[#261E18] border border-[#DFCBB5] py-2.5 rounded-xl text-xs font-medium transition-colors"
                    >
                      <Icon icon="solar:cart-plus-linear" className="text-sm" />
                      <span>{t('Order on WhatsApp')}</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CUSTOM CAKE CONFIGURATOR & QUOTE REQUEST */}
      <section id="custom" className="py-24 bg-white border-t border-[#EFE7DE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <span className="text-xs font-semibold text-[#B38743] tracking-widest uppercase mb-2 block">
                {t('Create Your Dream')}
              </span>
              <h2 className="font-playfair text-3xl sm:text-4xl font-bold tracking-tight text-[#261E18] mb-4">
                {t('Custom Cake Orders')}
              </h2>
              <p className="text-sm sm:text-base text-[#6B5E52] leading-relaxed mb-6 font-light">
                {t('Custom Cake Desc')}
              </p>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-[#F6EDE2] text-[#B38743] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon icon="solar:check-circle-linear" className="text-lg" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-[#261E18]">Designs 100% Personnalisés</h4>
                    <p className="text-xs text-[#7A6D60]">Gâteaux à thème, photos comestibles, toppers sur-mesure et étages grandioses.</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-[#F6EDE2] text-[#B38743] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon icon="solar:check-circle-linear" className="text-lg" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-[#261E18]">Saveurs Gourmandes au Choix</h4>
                    <p className="text-xs text-[#7A6D60]">Chocolat belge, vanille de Madagascar, framboise, caramel beurre salé, red velvet...</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-[#F6EDE2] text-[#B38743] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon icon="solar:check-circle-linear" className="text-lg" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-[#261E18]">Réponse Rapide sur WhatsApp</h4>
                    <p className="text-xs text-[#7A6D60]">Votre demande est immédiatement enregistrée et envoyée à notre atelier pour confirmation rapide.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#FAF7F2] rounded-3xl p-6 sm:p-10 border border-[#E8DDCE] shadow-sm">
              <form onSubmit={handleCustomQuoteSubmit} className="space-y-5">
                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-2">
                      {t('Your Name')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={quoteName}
                      onChange={(e) => setQuoteName(e.target.value)}
                      placeholder="Ex: Diane M."
                      className="w-full bg-white rounded-xl px-4 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-2">
                      {t('Occasion (e.g., Wedding)')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={quoteOccasion}
                      onChange={(e) => setQuoteOccasion(e.target.value)}
                      placeholder="Ex: Anniversaire 30 ans, Mariage..."
                      className="w-full bg-white rounded-xl px-4 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] transition-colors"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-2">
                      {t('Event Date')}
                    </label>
                    <input
                      type="date"
                      value={quoteDate}
                      onChange={(e) => setQuoteDate(e.target.value)}
                      className="w-full bg-white rounded-xl px-4 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-2">
                      {t('Guest Count')}
                    </label>
                    <input
                      type="text"
                      value={quoteGuests}
                      onChange={(e) => setQuoteGuests(e.target.value)}
                      placeholder="Ex: 15-20 personnes"
                      className="w-full bg-white rounded-xl px-4 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] transition-colors"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-2">
                      {t('Budget Estimate')}
                    </label>
                    <select
                      value={quoteBudget}
                      onChange={(e) => setQuoteBudget(e.target.value)}
                      className="w-full bg-white rounded-xl px-4 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] transition-colors"
                    >
                      <option value="10 000 - 15 000 FCFA">10 000 - 15 000 FCFA</option>
                      <option value="15 000 - 25 000 FCFA">15 000 - 25 000 FCFA</option>
                      <option value="25 000 - 50 000 FCFA">25 000 - 50 000 FCFA</option>
                      <option value="50 000 FCFA et plus">50 000 FCFA et plus (Mariages &amp; Événements)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-2">
                      {t('Flavor / Theme')}
                    </label>
                    <input
                      type="text"
                      value={quoteFlavor}
                      onChange={(e) => setQuoteFlavor(e.target.value)}
                      placeholder="Ex: Chocolat & Vanille, thème or et blanc"
                      className="w-full bg-white rounded-xl px-4 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] transition-colors"
                    />
                  </div>
                </div>

                {quoteStatus === 'saved' && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
                    <Icon icon="solar:check-circle-bold" className="text-base text-emerald-600 shrink-0" />
                    <span>
                      {isFr
                        ? 'Demande enregistrée ! WhatsApp a été ouvert pour finaliser avec notre atelier.'
                        : 'Inquiry saved! WhatsApp has been opened to finalize with our studio.'}
                    </span>
                  </div>
                )}

                {quoteStatus === 'whatsapp_only' && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-800 flex items-center gap-2">
                    <Icon icon="solar:info-circle-bold" className="text-base text-amber-600 shrink-0" />
                    <span>
                      {isFr
                        ? 'WhatsApp a été ouvert pour finaliser votre demande avec notre atelier (enregistrement en ligne indisponible pour le moment).'
                        : 'WhatsApp has been opened to finalize your inquiry with our studio (online saving is currently unavailable).'}
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white font-medium py-4 rounded-xl text-sm transition-all shadow-md active:scale-98"
                >
                  <Icon icon="solar:chat-round-dots-linear" className="text-lg text-emerald-400" />
                  <span>{t('Get a Quote')}</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* ATELIER STORY & 3D ANIMATED TESTIMONIALS */}
      <section id="about" className="py-24 bg-[#FAF7F2] border-t border-[#EFE7DE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <div className="lg:col-span-6">
              <span className="text-xs font-semibold text-[#B38743] tracking-widest uppercase mb-2 block">
                {t('Our Story')}
              </span>
              <h2 className="font-playfair text-3xl sm:text-4xl font-bold tracking-tight text-[#261E18] mb-6">
                {t('Baking Memories Since 2020')}
              </h2>
              <div className="space-y-4 text-sm sm:text-base text-[#6B5E52] font-light leading-relaxed">
                <p>{t('Story Desc 1')}</p>
                <p>{t('Story Desc 2')}</p>
              </div>

              <div className="mt-8 flex items-center gap-6">
                <div className="flex items-center gap-2.5">
                  <div className="w-11 h-11 rounded-full bg-[#EAE0D3] flex items-center justify-center text-[#B38743]">
                    <Icon icon="solar:star-fall-minimalistic-linear" className="text-xl" />
                  </div>
                  <div>
                    <span className="font-bold text-sm text-[#261E18] block">4.9 / 5</span>
                    <span className="text-xs text-[#8C7D70]">Satisfaction client</span>
                  </div>
                </div>
                <div className="h-8 w-px bg-[#DDD0C2]"></div>
                <div className="flex items-center gap-2.5">
                  <div className="w-11 h-11 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600">
                    <Icon icon="solar:box-minimalistic-linear" className="text-xl" />
                  </div>
                  <div>
                    <span className="font-bold text-sm text-[#261E18] block">100% Frais</span>
                    <span className="text-xs text-[#8C7D70]">Confection du jour</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <AnimatedTestimonials testimonials={testimonialsData} autoplay={true} />
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer id="contact" className="bg-[#261E18] text-[#D8CCC1] pt-16 pb-12 border-t border-[#3A2F27]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-[#3A2F27]">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <img
                  src="/Logo.jpeg"
                  alt="Sweetmeats Logo"
                  className="h-10 w-10 object-cover rounded-full border border-[#524438]"
                />
                <span className="font-playfair text-xl font-bold tracking-tight text-white">
                  SWEETMEATS
                </span>
              </div>
              <p className="text-xs text-[#A8988B] leading-relaxed mb-6">
                {t('Footer Description')}
              </p>
              <div className="flex flex-col gap-2.5">
                <a
                  href={`https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent('Bonjour Sweetmeats !')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 bg-[#B38743] hover:bg-[#9B7336] text-white text-xs font-semibold px-4 py-2.5 rounded-full transition-colors w-fit"
                >
                  <Icon icon="solar:chat-round-dots-linear" className="text-base" />
                  <span>{t('Contact via WhatsApp')}</span>
                </a>
                <a
                  href="https://www.tiktok.com/@imelda.gaelle.maa"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 bg-stone-900 hover:bg-black text-white text-xs font-semibold px-4 py-2.5 rounded-full transition-colors border border-stone-700 w-fit"
                >
                  <Icon icon="ic:baseline-tiktok" className="text-base text-[#EE1D52]" />
                  <span>TikTok: @Sweetmeats</span>
                </a>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-white uppercase tracking-wider mb-4">
                {t('Quick Links')}
              </h4>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <a href="#cakes" className="hover:text-white transition-colors">{t('Cakes')}</a>
                </li>
                <li>
                  <a href="#pastries" className="hover:text-white transition-colors">{t('Pastries')}</a>
                </li>
                <li>
                  <a href="#savory" className="hover:text-white transition-colors">{t('Savory')}</a>
                </li>
                <li>
                  <a href="#custom" className="hover:text-white transition-colors">{t('CustomOrders')}</a>
                </li>
                <li>
                  <a href="#about" className="hover:text-white transition-colors">{t('About')}</a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-white uppercase tracking-wider mb-4">
                Nos Tarifs Gâteaux
              </h4>
              <ul className="space-y-2 text-xs text-[#A8988B]">
                {tiers.map((tier) => (
                  <li key={tier.id}>
                    • Gamme {tier.priceFormatted} ({tier.models.length} modèles)
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-white uppercase tracking-wider mb-4">
                {t('Contact Info')}
              </h4>
              <ul className="space-y-3 text-xs text-[#A8988B]">
                <li className="flex items-center gap-2">
                  <Icon icon="solar:phone-linear" className="text-base text-[#B38743]" />
                  <span>+237 99 30 67 23 (WhatsApp &amp; Appels)</span>
                </li>
                <li className="flex items-center gap-2">
                  <Icon icon="solar:clock-circle-linear" className="text-base text-[#B38743]" />
                  <span>{t('Mon - Sun')}</span>
                </li>
                <li className="flex items-center gap-2">
                  <Icon icon="ic:baseline-tiktok" className="text-base text-[#EE1D52]" />
                  <a
                    href="https://www.tiktok.com/@imelda.gaelle.maa"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-white transition-colors"
                  >
                    TikTok: @Sweetmeats
                  </a>
                </li>
                <li className="flex items-center gap-2">
                  <Icon icon="solar:map-point-linear" className="text-base text-[#B38743]" />
                  <span>{t('Location')}</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-xs text-[#8C7D70] gap-4">
            <p>{t('All rights reserved')}</p>
            <div className="flex items-center gap-4">
              <p>Confectionné avec amour pour vos célébrations gourmandes.</p>
              <Link
                to="/admin"
                className="inline-flex items-center gap-1 text-[#8C7D70] hover:text-[#B38743] transition-colors"
                title="Administration"
              >
                <Icon icon="solar:lock-keyhole-linear" className="text-sm" />
                <span>Admin</span>
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* FULL GALLERY MODAL */}
      <AnimatePresence>
        {activeModalTier && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6"
          >
            <div className="bg-[#FAF7F2] rounded-2xl p-4 sm:p-6 shadow-xl flex items-center justify-between mb-4 border border-[#E6DDD2]">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="bg-[#B38743] text-white text-xs font-bold px-2.5 py-0.5 rounded-full">
                    {activeModalTier.priceFormatted}
                  </span>
                  <span className="text-xs text-[#7A6D60] font-medium">
                    {t('modalGallerySubtitle', { count: activeModalTier.models.length })}
                  </span>
                </div>
                <h3 className="font-playfair text-xl sm:text-2xl font-bold text-[#261E18]">
                  {t('modalGalleryTitle', { tier: getTierFilterLabel(activeModalTier) })}
                </h3>
              </div>

              <button
                onClick={() => setActiveModalTier(null)}
                className="w-10 h-10 rounded-full bg-white hover:bg-[#EAE0D3] text-[#261E18] flex items-center justify-center transition-colors shadow-xs border border-[#DDD0C2]"
                aria-label="Fermer la galerie"
              >
                <Icon icon="solar:close-circle-linear" className="text-2xl" />
              </button>
            </div>

            <div className="flex-grow overflow-y-auto pr-1">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                {activeModalTier.models.map((model, idx) => (
                  <div
                    key={model.id}
                    className="group bg-white rounded-xl overflow-hidden border border-[#E6DDD2] shadow-xs hover:shadow-lg transition-all flex flex-col"
                  >
                    <div
                      onClick={() =>
                        setActiveLightbox({
                          tier: activeModalTier,
                          models: activeModalTier.models,
                          index: idx,
                        })
                      }
                      className="aspect-square bg-[#F5ECE1] relative overflow-hidden cursor-pointer"
                    >
                      <img
                        src={model.imageUrl}
                        alt={model.title || `Gâteau #${model.refCode}`}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute bottom-1.5 left-1.5 bg-black/60 backdrop-blur-xs text-white text-[9px] font-semibold px-1.5 py-0.5 rounded">
                        #{model.refCode}
                      </span>
                    </div>
                    <div className="p-2">
                      <a
                        href={getCakeOrderLink(activeModalTier, model)}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1 bg-[#FAF7F2] hover:bg-[#261E18] text-[#261E18] hover:text-white py-1.5 rounded-lg text-[11px] font-medium transition-colors border border-[#E0D5C7]"
                      >
                        <Icon icon="solar:chat-round-dots-linear" className="text-xs text-emerald-500" />
                        <span>Commander</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 text-center text-xs text-[#EAE0D3]">
              <span>Cliquez sur n&apos;importe quel modèle pour l&apos;agrandir ou le commander sur WhatsApp.</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* LIGHTBOX SINGLE-IMAGE FULL-VIEW MODAL */}
      <AnimatePresence>
        {activeLightbox && (() => {
          const { tier, models, index } = activeLightbox;
          const currentModel = models[index];
          if (!currentModel) return null;
          const refCode = `#${currentModel.refCode}`;

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
            >
              <div className="relative max-w-4xl w-full bg-[#FAF7F2] rounded-3xl overflow-hidden shadow-2xl border border-[#DFCBB5] my-auto">
                <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#EAE0D3] bg-white">
                  <div className="flex items-center gap-2.5">
                    <span className="bg-[#B38743] text-white text-xs font-bold px-3 py-1 rounded-full shadow-xs">
                      {tier.priceFormatted}
                    </span>
                    <span className="text-xs sm:text-sm text-[#261E18] font-semibold">
                      {refCode}
                    </span>
                    <span className="text-xs text-[#8C7D70] hidden sm:inline">
                      ({index + 1} / {models.length})
                    </span>
                  </div>
                  <button
                    onClick={() => setActiveLightbox(null)}
                    className="w-9 h-9 rounded-full bg-[#FAF7F2] hover:bg-[#EAE0D3] text-[#261E18] flex items-center justify-center transition-colors border border-[#DDD0C2]"
                    aria-label="Fermer"
                  >
                    <Icon icon="solar:close-circle-linear" className="text-xl" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
                  <div className="md:col-span-7 bg-[#1A1410] relative flex items-center justify-center min-h-[340px] sm:min-h-[420px] md:min-h-[480px] p-4 overflow-hidden select-none">
                    <img
                      src={currentModel.imageUrl}
                      alt={currentModel.title || `Gâteau ${tier.priceFormatted} - ${refCode}`}
                      className="max-h-[62vh] w-auto max-w-full object-contain rounded-xl shadow-lg transition-transform duration-300"
                    />

                    {models.length > 1 && (
                      <button
                        onClick={() => handleLightboxNav('prev')}
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-md transition-all shadow-md active:scale-90"
                        aria-label="Précédent"
                      >
                        <Icon icon="solar:alt-arrow-left-linear" className="text-2xl" />
                      </button>
                    )}

                    {models.length > 1 && (
                      <button
                        onClick={() => handleLightboxNav('next')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-md transition-all shadow-md active:scale-90"
                        aria-label="Suivant"
                      >
                        <Icon icon="solar:alt-arrow-right-linear" className="text-2xl" />
                      </button>
                    )}

                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-xs text-white text-[11px] px-3 py-1 rounded-full font-medium sm:hidden">
                      {index + 1} / {models.length}
                    </div>
                  </div>

                  <div className="md:col-span-5 p-6 sm:p-7 flex flex-col justify-between bg-white border-t md:border-t-0 md:border-l border-[#EAE0D3]">
                    <div className="space-y-4">
                      <div>
                        <span className="text-[11px] font-semibold text-[#B38743] uppercase tracking-wider block mb-1">
                          {getTierTitle(tier)}
                        </span>
                        <h4 className="font-playfair text-2xl font-bold text-[#261E18]">
                          {tier.priceFormatted}
                        </h4>
                        <p className="text-xs text-[#7A6D60] mt-1.5 leading-relaxed font-light">
                          {getTierDesc(tier)}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-[#F0EBE1] space-y-3">
                        <div className="flex items-start gap-2.5 text-xs">
                          <div className="w-6 h-6 rounded-lg bg-[#FAF7F2] text-[#B38743] flex items-center justify-center shrink-0 mt-0.5">
                            <Icon icon="solar:clock-circle-linear" className="text-sm" />
                          </div>
                          <div>
                            <span className="font-semibold text-[#261E18] block">{t('leadTime')}</span>
                            <span className="text-[#7A6D60]">{t('leadTimeValue')}</span>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5 text-xs">
                          <div className="w-6 h-6 rounded-lg bg-[#FAF7F2] text-[#B38743] flex items-center justify-center shrink-0 mt-0.5">
                            <Icon icon="solar:cupcake-linear" className="text-sm" />
                          </div>
                          <div>
                            <span className="font-semibold text-[#261E18] block">{t('flavorsAvailable')}</span>
                            <span className="text-[#7A6D60]">{t('flavorsList')}</span>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5 text-xs">
                          <div className="w-6 h-6 rounded-lg bg-[#FAF7F2] text-[#B38743] flex items-center justify-center shrink-0 mt-0.5">
                            <Icon icon="solar:magic-stick-3-linear" className="text-sm" />
                          </div>
                          <div>
                            <span className="font-semibold text-[#261E18] block">{t('customizationIncluded')}</span>
                            <span className="text-[#7A6D60]">{t('customizationValue')}</span>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5 text-xs">
                          <div className="w-6 h-6 rounded-lg bg-[#FAF7F2] text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                            <Icon icon="solar:delivery-linear" className="text-sm" />
                          </div>
                          <div>
                            <span className="font-semibold text-[#261E18] block">{t('deliveryInfo')}</span>
                            <span className="text-[#7A6D60]">{t('deliveryValue')}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-5 mt-5 border-t border-[#F0EBE1] space-y-2.5">
                      <a
                        href={getCakeOrderLink(tier, currentModel)}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 bg-[#261E18] hover:bg-[#3D3228] text-white text-xs sm:text-sm font-semibold py-3.5 px-5 rounded-2xl transition-all shadow-md hover:shadow-lg active:scale-98"
                      >
                        <Icon icon="solar:chat-round-dots-linear" className="text-lg text-emerald-400" />
                        <span>{t('orderThisModelWhatsapp')}</span>
                      </a>
                      <p className="text-[11px] text-center text-[#8C7D70]">
                        ⚡ {t('whatsappFastResponse')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
