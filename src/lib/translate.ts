import { supabase } from './supabase';

export interface TranslatedCakeTier {
  fr: { title: string; description: string };
  en: { title: string; description: string };
}

export interface TranslatedProduct {
  fr: { title: string; description: string; badge: string | null };
  en: { title: string; description: string; badge: string | null };
}

export interface TranslatedTestimonial {
  fr: { quote: string };
  en: { quote: string };
}

async function invokeTranslate<T>(payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T & { error?: string }>(
    'translate-content',
    { body: payload }
  );

  if (error) {
    // Extract detailed error message from FunctionsHttpError if available
    let detailedMessage: string | undefined;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body: unknown = await context.json();
        if (
          body &&
          typeof body === 'object' &&
          'error' in body &&
          typeof (body as { error?: unknown }).error === 'string' &&
          (body as { error: string }).error.trim()
        ) {
          detailedMessage = (body as { error: string }).error;
        }
      } catch {
        // Ignore JSON parse/read failures and preserve error.message
      }
    }
    throw new Error(detailedMessage || error.message || 'Auto-translation request failed.');
  }

  if (!data || data.error) {
    throw new Error(data?.error || 'Auto-translation returned an empty response.');
  }

  return data;
}

export function translateCakeTier(params: {
  title: string;
  description: string;
  priceFormatted?: string;
  sourceLang: 'fr' | 'en';
}): Promise<TranslatedCakeTier> {
  return invokeTranslate<TranslatedCakeTier>({
    entityType: 'cake_tier',
    sourceLang: params.sourceLang,
    context: { priceFormatted: params.priceFormatted },
    fields: {
      title: params.title,
      description: params.description,
    },
  });
}

export function translateProduct(params: {
  title: string;
  description: string;
  badge?: string | null;
  category: 'sweet_pastry' | 'savory_catering';
  sourceLang: 'fr' | 'en';
}): Promise<TranslatedProduct> {
  return invokeTranslate<TranslatedProduct>({
    entityType: 'product',
    sourceLang: params.sourceLang,
    context: { category: params.category },
    fields: {
      title: params.title,
      description: params.description,
      badge: params.badge || null,
    },
  });
}

export function translateTestimonial(params: {
  quote: string;
  sourceLang: 'fr' | 'en';
}): Promise<TranslatedTestimonial> {
  return invokeTranslate<TranslatedTestimonial>({
    entityType: 'testimonial',
    sourceLang: params.sourceLang,
    fields: {
      quote: params.quote,
    },
  });
}

export async function generateDescription(params: {
  entityType: 'cake_tier' | 'product';
  title: string;
  currentDescription?: string;
  sourceLang: 'fr' | 'en';
  priceFormatted?: string;
  category?: 'sweet_pastry' | 'savory_catering';
  existingExamples?: string[];
}): Promise<string> {
  const res = await invokeTranslate<{ description: string }>({
    action: 'generate_description',
    entityType: params.entityType,
    sourceLang: params.sourceLang,
    context: {
      priceFormatted: params.priceFormatted,
      category: params.category,
      existingExamples: params.existingExamples,
    },
    fields: {
      title: params.title,
      description: params.currentDescription || '',
    },
  });
  return res.description;
}
