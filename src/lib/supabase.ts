import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const UNAVAILABLE_ERROR_MSG =
  'Supabase is not configured. Please check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.';

const rawSupabaseUrl =
  typeof import.meta.env.VITE_SUPABASE_URL === 'string'
    ? import.meta.env.VITE_SUPABASE_URL.trim()
    : '';
const rawSupabasePublishableKey =
  typeof import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY === 'string'
    ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY.trim()
    : '';

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function createUnavailableClient(): SupabaseClient<Database> {
  const unavailableError = new Error(UNAVAILABLE_ERROR_MSG);
  const failedResult = () => Promise.resolve({ data: null, error: unavailableError });

  const queryTarget: Record<string, unknown> = {
    then(onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
      return failedResult().then(onFulfilled, onRejected);
    },
  };
  const queryProxy = new Proxy(queryTarget, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return () => queryProxy;
    },
  });

  return {
    auth: {
      getSession: () => Promise.resolve({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      signInWithPassword: () =>
        Promise.resolve({ data: { user: null, session: null }, error: unavailableError }),
      signOut: () => Promise.resolve({ error: null }),
    },
    from: () => queryProxy,
    functions: {
      invoke: failedResult,
    },
    storage: {
      from: () => ({
        upload: failedResult,
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
      }),
    },
  } as unknown as SupabaseClient<Database>;
}

let initializedClient: SupabaseClient<Database> | null = null;
if (isValidHttpUrl(rawSupabaseUrl) && rawSupabasePublishableKey.length > 0) {
  try {
    initializedClient = createClient<Database>(rawSupabaseUrl, rawSupabasePublishableKey);
  } catch (err) {
    console.warn(
      'Failed to initialize Supabase client; falling back to local static data.',
      err
    );
  }
} else {
  console.warn(
    'Supabase environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY) are missing or invalid. Storefront will fall back to local static data.'
  );
}

export const isSupabaseConfigured = initializedClient !== null;

export const supabase: SupabaseClient<Database> = initializedClient ?? createUnavailableClient();

export async function uploadMediaImage(file: File, folder: string): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error(UNAVAILABLE_ERROR_MSG);
  }
  const safeName = file.name
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, '-')
    .replace(/-+/g, '-');
  const ext = safeName.includes('.') ? safeName.split('.').pop() : 'jpg';
  const baseName = safeName.replace(/\.[^.]+$/, '').slice(0, 40) || 'image';
  const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${baseName}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = supabase.storage.from('media').getPublicUrl(filePath);
  return data.publicUrl;
}
