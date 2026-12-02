import { useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type {
  CakeTierRow,
  CakeModelRow,
  ProductRow,
  TestimonialRow,
} from '../lib/database.types';
import {
  CAKE_TIERS as STATIC_CAKE_TIERS,
  SWEET_PASTRIES as STATIC_SWEET_PASTRIES,
  SAVORY_CATERING as STATIC_SAVORY_CATERING,
} from '../data/products';
import { defaultTestimonials } from '../components/ui/testimonial';
import i18n from '../i18n';

export interface StorefrontCakeModel {
  id: number;
  refCode: string;
  title: string | null;
  imageUrl: string;
  isFeatured: boolean;
}

export interface StorefrontCakeTier {
  id: number;
  slug: string;
  price: number;
  priceFormatted: string;
  titleFr: string;
  titleEn: string;
  descriptionFr: string;
  descriptionEn: string;
  models: StorefrontCakeModel[];
}

export interface StorefrontProduct {
  id: number;
  slug: string;
  category: 'sweet_pastry' | 'savory_catering';
  titleFr: string;
  titleEn: string;
  descriptionFr: string;
  descriptionEn: string;
  priceFormatted: string;
  badgeFr: string | null;
  badgeEn: string | null;
  imageUrl: string;
}

export interface StorefrontTestimonial {
  id: number;
  name: string;
  designation: string;
  quoteFr: string;
  quoteEn: string;
  imageUrl: string;
  rating: number;
}

function buildFallbackData(): {
  tiers: StorefrontCakeTier[];
  sweetPastries: StorefrontProduct[];
  savoryCatering: StorefrontProduct[];
  testimonials: StorefrontTestimonial[];
} {
  const frT = i18n.getFixedT('fr');
  const enT = i18n.getFixedT('en');

  const tiers: StorefrontCakeTier[] = STATIC_CAKE_TIERS.map((tier, tierIdx) => ({
    id: tierIdx + 1,
    slug: tier.id,
    price: tier.price,
    priceFormatted: tier.priceFormatted,
    titleFr: frT(tier.titleKey),
    titleEn: enT(tier.titleKey),
    descriptionFr: frT(tier.descKey),
    descriptionEn: enT(tier.descKey),
    models: tier.images.map((imageUrl, idx) => ({
      id: (tierIdx + 1) * 1000 + idx + 1,
      refCode: `${tier.id.toUpperCase()}-${String(idx + 1).padStart(2, '0')}`,
      title: null,
      imageUrl,
      isFeatured: idx < 8,
    })),
  }));

  const sweetPastries: StorefrontProduct[] = STATIC_SWEET_PASTRIES.map((item, idx) => ({
    id: idx + 1,
    slug: item.id,
    category: 'sweet_pastry',
    titleFr: frT(item.titleKey),
    titleEn: enT(item.titleKey),
    descriptionFr: frT(item.descKey),
    descriptionEn: enT(item.descKey),
    priceFormatted: item.priceFormatted || '',
    badgeFr: item.badgeKey ? frT(item.badgeKey) : null,
    badgeEn: item.badgeKey ? enT(item.badgeKey) : null,
    imageUrl: item.image,
  }));

  const savoryCatering: StorefrontProduct[] = STATIC_SAVORY_CATERING.map((item, idx) => ({
    id: idx + 100,
    slug: item.id,
    category: 'savory_catering',
    titleFr: frT(item.titleKey),
    titleEn: enT(item.titleKey),
    descriptionFr: frT(item.descKey),
    descriptionEn: enT(item.descKey),
    priceFormatted: item.priceFormatted || '',
    badgeFr: item.badgeKey ? frT(item.badgeKey) : null,
    badgeEn: item.badgeKey ? enT(item.badgeKey) : null,
    imageUrl: item.image,
  }));

  const testimonials: StorefrontTestimonial[] = defaultTestimonials.map((item, idx) => ({
    id: idx + 1,
    name: item.name,
    designation: item.designation,
    quoteFr: item.quote,
    quoteEn:
      idx === 0
        ? enT('Review 1 Text').replace(/^"|"$/g, '')
        : idx === 1
          ? enT('Review 2 Text').replace(/^"|"$/g, '')
          : idx === 2
            ? enT('Review 3 Text').replace(/^"|"$/g, '')
            : item.quote,
    imageUrl: item.src,
    rating: 5,
  }));

  return { tiers, sweetPastries, savoryCatering, testimonials };
}

export function useStorefrontData() {
  const [fallback] = useState(buildFallbackData);
  const [tiers, setTiers] = useState<StorefrontCakeTier[]>(fallback.tiers);
  const [sweetPastries, setSweetPastries] = useState<StorefrontProduct[]>(fallback.sweetPastries);
  const [savoryCatering, setSavoryCatering] = useState<StorefrontProduct[]>(fallback.savoryCatering);
  const [testimonials, setTestimonials] = useState<StorefrontTestimonial[]>(fallback.testimonials);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isLive, setIsLive] = useState<boolean>(false);

  const fetchAll = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    try {
      const [tiersRes, modelsRes, productsRes, testimonialsRes] = await Promise.all([
        supabase
          .from('cake_tiers')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase
          .from('cake_models')
          .select('*')
          .eq('is_active', true)
          .order('is_featured', { ascending: false })
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase
          .from('products')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase
          .from('testimonials')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true }),
      ]);

      if (tiersRes.error || modelsRes.error || productsRes.error || testimonialsRes.error) {
        console.error('Failed to fetch storefront data from Supabase:', {
          tiers: tiersRes.error,
          models: modelsRes.error,
          products: productsRes.error,
          testimonials: testimonialsRes.error,
        });
        return;
      }

      const dbTiers = (tiersRes.data || []) as CakeTierRow[];
      const dbModels = (modelsRes.data || []) as CakeModelRow[];
      const dbProducts = (productsRes.data || []) as ProductRow[];
      const dbTestimonials = (testimonialsRes.data || []) as TestimonialRow[];

      const modelsByTier = new Map<number, StorefrontCakeModel[]>();
      for (const m of dbModels) {
        const list = modelsByTier.get(m.tier_id) || [];
        list.push({
          id: m.id,
          refCode: m.ref_code,
          title: m.title,
          imageUrl: m.image_url,
          isFeatured: m.is_featured,
        });
        modelsByTier.set(m.tier_id, list);
      }

      if (dbTiers.length > 0) {
        setTiers(
          dbTiers.map((t) => ({
            id: t.id,
            slug: t.slug,
            price: t.price,
            priceFormatted: t.price_formatted,
            titleFr: t.title_fr,
            titleEn: t.title_en,
            descriptionFr: t.description_fr,
            descriptionEn: t.description_en,
            models: modelsByTier.get(t.id) || [],
          }))
        );
      }

      if (dbProducts.length > 0) {
        const mappedProducts: StorefrontProduct[] = dbProducts.map((p) => ({
          id: p.id,
          slug: p.slug,
          category: p.category,
          titleFr: p.title_fr,
          titleEn: p.title_en,
          descriptionFr: p.description_fr,
          descriptionEn: p.description_en,
          priceFormatted: p.price_formatted,
          badgeFr: p.badge_fr,
          badgeEn: p.badge_en,
          imageUrl: p.image_url,
        }));
        setSweetPastries(mappedProducts.filter((p) => p.category === 'sweet_pastry'));
        setSavoryCatering(mappedProducts.filter((p) => p.category === 'savory_catering'));
      }

      if (dbTestimonials.length > 0) {
        setTestimonials(
          dbTestimonials.map((item) => ({
            id: item.id,
            name: item.name,
            designation: item.designation,
            quoteFr: item.quote_fr,
            quoteEn: item.quote_en,
            imageUrl: item.image_url,
            rating: item.rating,
          }))
        );
      }

      setIsLive(true);
    } catch (err) {
      console.error('Unexpected error fetching storefront data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  return {
    tiers,
    sweetPastries,
    savoryCatering,
    testimonials,
    loading,
    isLive,
    refetch: fetchAll,
  };
}

export async function submitQuoteRequest(payload: {
  customerName: string;
  occasion: string;
  eventDate?: string;
  guestCount?: string;
  budgetEstimate?: string;
  flavorOrTheme?: string;
}): Promise<boolean> {
  if (!isSupabaseConfigured) return false;

  const { error } = await supabase.from('quote_requests').insert({
    customer_name: payload.customerName.trim(),
    occasion: payload.occasion.trim(),
    event_date: payload.eventDate || null,
    guest_count: payload.guestCount?.trim() || null,
    budget_estimate: payload.budgetEstimate?.trim() || null,
    flavor_or_theme: payload.flavorOrTheme?.trim() || null,
    status: 'new',
  });

  if (error) {
    console.error('Failed to save quote request:', error);
    return false;
  }

  return true;
}
