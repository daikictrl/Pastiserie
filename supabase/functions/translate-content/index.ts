import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type EntityType = 'cake_tier' | 'product' | 'testimonial';

interface TranslateRequest {
  action?: 'translate' | 'generate_description';
  entityType: EntityType;
  sourceLang?: 'fr' | 'en';
  context?: {
    category?: 'sweet_pastry' | 'savory_catering';
    priceFormatted?: string;
    existingExamples?: string[];
  };
  fields: {
    title?: string;
    description?: string;
    badge?: string | null;
    quote?: string;
  };
}

interface GroqModelEntry {
  id: string;
  active?: boolean;
}

const PREFERRED_MODELS = [
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'openai/gpt-oss-120b',
  'qwen/qwen3-32b',
  'moonshotai/kimi-k2-instruct',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant',
];

const EXCLUDED_MODEL_PATTERN =
  /whisper|tts|playai|guard|safeguard|embed|rerank|orpheus|compound|vision-preview|distil-whisper|allam/i;

let cachedModels: string[] | null = null;
let cachedModelsAt = 0;
const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;
const TOTAL_GROQ_BUDGET_MS = 25_000;
const DISCOVERY_TIMEOUT_MS = 4_000;
const COMPLETION_TIMEOUT_MS = 10_000;

function createAttemptDeadline(
  deadlineAt: number,
  capMs: number
): { controller: AbortController; clear: () => void } | null {
  const remaining = deadlineAt - Date.now();
  if (remaining <= 0) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(capMs, remaining));
  return {
    controller,
    clear: () => clearTimeout(timer),
  };
}

async function getCandidateModels(
  groqApiKey: string,
  deadlineAt: number,
  forceRefresh = false
): Promise<string[]> {
  const envPinned = Deno.env.get('GROQ_MODEL')?.trim();
  const now = Date.now();

  if (!forceRefresh && cachedModels && now - cachedModelsAt < MODEL_CACHE_TTL_MS) {
    return envPinned
      ? [envPinned, ...cachedModels.filter((m) => m !== envPinned)]
      : cachedModels;
  }

  const attempt = createAttemptDeadline(deadlineAt, DISCOVERY_TIMEOUT_MS);
  if (attempt) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${groqApiKey}` },
        signal: attempt.controller.signal,
      });

      if (res.ok) {
        const json = (await res.json()) as { data?: GroqModelEntry[] };
        const activeChatIds = (json.data || [])
          .filter((m) => m && typeof m.id === 'string' && m.active !== false)
          .map((m) => m.id)
          .filter((id) => !EXCLUDED_MODEL_PATTERN.test(id));

        if (activeChatIds.length > 0) {
          const preferred = PREFERRED_MODELS.filter((id) => activeChatIds.includes(id));
          const remaining = activeChatIds.filter((id) => !preferred.includes(id));
          cachedModels = [...preferred, ...remaining];
          cachedModelsAt = now;
          console.log('Discovered available Groq models:', cachedModels.slice(0, 6).join(', '));
          return envPinned
            ? [envPinned, ...cachedModels.filter((m) => m !== envPinned)]
            : cachedModels;
        }
      } else {
        let errText = '';
        try {
          errText = await res.text();
        } catch {
          errText = '';
        }
        console.warn('Could not list Groq models:', res.status, errText);
      }
    } catch (err) {
      console.warn('Failed to fetch Groq models list:', err);
    } finally {
      attempt.clear();
    }
  }

  return envPinned
    ? [envPinned, ...PREFERRED_MODELS.filter((m) => m !== envPinned)]
    : PREFERRED_MODELS;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractJsonObject(raw: string): Record<string, unknown> {
  // Strip reasoning <think>...</think> blocks and markdown fences if present
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } else {
      throw new Error('Could not parse JSON from AI response.');
    }
  }

  if (!isPlainObject(parsed)) {
    throw new Error('AI response JSON was not an object.');
  }
  return parsed;
}

async function callGroqJson<T>(params: {
  groqApiKey: string;
  systemPrompt: string;
  userContent: string;
  temperature: number;
  validate: (parsed: Record<string, unknown>) => T | null;
}): Promise<{ result: T; modelUsed: string }> {
  const deadlineAt = Date.now() + TOTAL_GROQ_BUDGET_MS;
  const candidates = await getCandidateModels(params.groqApiKey, deadlineAt);
  let lastErrorMessage = 'AI provider request failed.';
  let lastStatus = 502;

  for (const model of candidates.slice(0, 6)) {
    if (Date.now() >= deadlineAt) {
      lastErrorMessage = 'AI provider request timed out.';
      lastStatus = 504;
      break;
    }

    for (const useJsonMode of [true, false]) {
      const attempt = createAttemptDeadline(deadlineAt, COMPLETION_TIMEOUT_MS);
      if (!attempt) {
        lastErrorMessage = 'AI provider request timed out.';
        lastStatus = 504;
        break;
      }

      const body: Record<string, unknown> = {
        model,
        temperature: params.temperature,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userContent },
        ],
      };

      if (useJsonMode) {
        body.response_format = { type: 'json_object' };
      }

      try {
        let res: Response;
        try {
          res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${params.groqApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
            signal: attempt.controller.signal,
          });
        } catch (fetchErr) {
          console.warn(`Groq fetch failed (model=${model}, jsonMode=${useJsonMode}):`, fetchErr);
          const timedOut = attempt.controller.signal.aborted;
          lastStatus = timedOut ? 504 : 502;
          lastErrorMessage = timedOut ? 'AI provider request timed out.' : 'AI provider network error.';
          break;
        }

        if (res.ok) {
          let data: { choices?: Array<{ message?: { content?: unknown } }> };
          try {
            data = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
          } catch (readErr) {
            console.warn(
              `Groq response body parse failed (model=${model}, jsonMode=${useJsonMode}):`,
              readErr
            );
            lastStatus = 502;
            lastErrorMessage = 'AI returned a malformed response body.';
            continue;
          }

          const rawContent = data?.choices?.[0]?.message?.content;
          if (typeof rawContent === 'string' && rawContent.trim()) {
            try {
              const parsed = extractJsonObject(rawContent);
              const validated = params.validate(parsed);
              if (validated !== null) {
                console.log(`Groq succeeded with model=${model} jsonMode=${useJsonMode}`);
                return { result: validated, modelUsed: model };
              }
              console.warn(
                `Schema validation failed for model=${model} jsonMode=${useJsonMode}`
              );
              lastErrorMessage = 'AI response did not match the expected schema.';
              continue;
            } catch (parseErr) {
              console.warn(`JSON parse failed for model=${model} jsonMode=${useJsonMode}:`, parseErr);
              lastErrorMessage = 'AI returned invalid JSON format.';
              continue;
            }
          }
          lastErrorMessage = 'AI returned an empty response.';
          continue;
        }

        // Invalid API key — stop immediately, switching models won't help
        if (res.status === 401) {
          throw Object.assign(new Error('Invalid GROQ_API_KEY in Supabase Edge Function Secrets.'), {
            status: 502,
          });
        }

        let errText = '';
        try {
          errText = await res.text();
        } catch (readErr) {
          console.warn(
            `Failed to read Groq error body (model=${model}, jsonMode=${useJsonMode}):`,
            readErr
          );
        }
        console.error(`Groq API error (model=${model}, jsonMode=${useJsonMode}):`, res.status, errText);

        let groqCode = '';
        let groqMsg = '';
        try {
          const parsedErr = JSON.parse(errText);
          groqCode = parsedErr?.error?.code || '';
          groqMsg = parsedErr?.error?.message || '';
        } catch {
          groqMsg = errText.slice(0, 200);
        }

        lastStatus = res.status;
        lastErrorMessage = groqMsg || `Groq API error (${res.status})`;

        // If json_object mode isn't supported by this model or failed JSON validation, retry same model without response_format
        if (
          useJsonMode &&
          res.status === 400 &&
          (groqCode === 'json_validate_failed' || /response_format|json/i.test(groqMsg))
        ) {
          continue;
        }

        // If model doesn't exist, is decommissioned, or rate-limited, move on to next candidate model
        if (
          res.status === 404 ||
          res.status === 429 ||
          groqCode === 'model_not_found' ||
          groqCode === 'model_decommissioned'
        ) {
          cachedModels = null;
          break;
        }

        // Other 400/5xx: try next candidate model
        break;
      } finally {
        attempt.clear();
      }
    }
  }

  throw Object.assign(new Error(lastErrorMessage), {
    status: lastStatus === 429 ? 429 : lastStatus === 504 ? 504 : 502,
  });
}

function buildTranslateSystemPrompt(
  entityType: EntityType,
  context?: TranslateRequest['context']
): string {
  const baseRules = `You are a bilingual (French & English) editorial translator for "Sweetmeats", an artisanal patisserie, custom cake boutique, and savory catering studio in Yaoundé, Cameroon.

CRITICAL RULES:
1. Auto-detect whether the user's input text is written in French or English (regardless of any hint).
2. Fix minor spelling/grammar/accent mistakes gently in the original language while preserving the exact meaning, brand names (Sweetmeats), prices (FCFA), and intent.
3. Produce a natural, appetizing, polished translation in the other language matching the exact tone and length of the Sweetmeats examples below.
4. NEVER invent ingredients, prices, promotions, or extra details that are not in the user's input.
5. If an optional field is empty or null in the input, keep it empty ("") or null in BOTH "fr" and "en".
6. Output ONLY a valid JSON object matching the exact schema below—no markdown, no comments, no extra keys.`;

  if (entityType === 'cake_tier') {
    return `${baseRules}

ENTITY: Cake Budget Tier${context?.priceFormatted ? ` (Price label: ${context.priceFormatted})` : ''}

STYLE EXAMPLES FROM SWEETMEATS:
- Example 1:
  FR title: "Gamme Signature & Drip Cakes (15 000 FCFA)"
  EN title: "Signature & Drip Cakes (15 000 FCFA)"
  FR description: "Décorations artistiques élaborées, décors chocolatés, drip cakes gourmands et finitions élégantes."
  EN description: "Sophisticated drip styling, chocolate garnishes, and creative artistic celebration centerpieces."
- Example 2:
  FR title: "Gamme Festivité (10 000 FCFA)"
  EN title: "Celebration Tier (10 000 FCFA)"
  FR description: "Gâteaux d'anniversaire gourmands et soignés, idéals pour les fêtes en famille et petits comités."
  EN description: "Delicious, vibrant festive birthday cakes tailored for cozy parties and family celebrations."

REQUIRED JSON OUTPUT SCHEMA:
{
  "fr": { "title": "string", "description": "string" },
  "en": { "title": "string", "description": "string" }
}`;
  }

  if (entityType === 'product') {
    const isSavory = context?.category === 'savory_catering';
    return `${baseRules}

ENTITY: ${isSavory ? 'Savory Catering / Cocktail Finger Food Item' : 'Sweet Pastry / Dessert Item'}

STYLE EXAMPLES FROM SWEETMEATS:
${
  isSavory
    ? `- FR title: "Plateau Cocktail Assorti"
  EN title: "Assorted Cocktail Platter"
  FR description: "Assortiment généreux : mini burgers savoureux, sandwiches club, batbouts garnis et mini quiches dorées."
  EN description: "Generous catering platter featuring gourmet mini burgers, finger sandwiches, soft filled batbouts, and golden quiches."
  FR badge: "Best-Seller Traiteur"
  EN badge: "Catering Best-Seller"`
    : `- FR title: "Bouquet Floral de Cupcakes"
  EN title: "Floral Cupcake Bouquet"
  FR description: "Véritable œuvre d'art : cupcakes moelleux ornés de roses délicatement pochées en crème onctueuse."
  EN description: "A stunning visual centerpiece: moist gourmet cupcakes frosted with delicate buttercream floral rosettes."
  FR badge: "Très Demandé"
  EN badge: "Most Loved"`
}

Keep badges concise (1–3 words, title-cased). If badge is empty/null in input, return null for both fr.badge and en.badge.

REQUIRED JSON OUTPUT SCHEMA:
{
  "fr": { "title": "string", "description": "string", "badge": "string | null" },
  "en": { "title": "string", "description": "string", "badge": "string | null" }
}`;
  }

  return `${baseRules}

ENTITY: Customer Testimonial Quote
Keep the authentic, warm, first-person customer voice. Do NOT wrap the quote in quotation marks ("" or « »).

STYLE EXAMPLE FROM SWEETMEATS:
- FR quote: "Le gâteau d'anniversaire commandé pour ma fille était magnifique et tellement moelleux ! Tout le monde a demandé le contact. Bravo Sweetmeats !"
- EN quote: "The birthday cake we ordered for my daughter was stunning and so moist! All our guests kept asking for the contact. Kudos Sweetmeats!"

REQUIRED JSON OUTPUT SCHEMA:
{
  "fr": { "quote": "string" },
  "en": { "quote": "string" }
}`;
}

function buildGenerateDescriptionSystemPrompt(
  entityType: EntityType,
  sourceLang: 'fr' | 'en',
  context?: TranslateRequest['context']
): string {
  const examples = (context?.existingExamples || [])
    .filter((s) => typeof s === 'string' && s.trim().length > 0)
    .slice(0, 4);

  const defaultExamples =
    entityType === 'cake_tier'
      ? sourceLang === 'fr'
        ? [
            "Gâteaux d'anniversaire gourmands et soignés, idéals pour les fêtes en famille et petits comités.",
            "Décorations artistiques élaborées, décors chocolatés, drip cakes gourmands et finitions élégantes.",
            "Pièces maîtresses généreuses, formats à étages et designs somptueux pour mariages et grands anniversaires.",
          ]
        : [
            'Delicious, vibrant festive birthday cakes tailored for cozy parties and family celebrations.',
            'Sophisticated drip styling, chocolate garnishes, and creative artistic celebration centerpieces.',
            'Grand showstopper cakes, tiered wedding designs, and majestic cakes for high-profile celebrations.',
          ]
      : context?.category === 'savory_catering'
        ? sourceLang === 'fr'
          ? [
              'Assortiment généreux : mini burgers savoureux, sandwiches club, batbouts garnis et mini quiches dorées.',
              'Croustillants à l’extérieur, farce généreuse et assaisonnée à la perfection avec leur sauce.',
              'Triangles feuilletés dorés, croustillants et garnis d’une farce parfumée.',
            ]
          : [
              'Generous catering platter featuring gourmet mini burgers, finger sandwiches, soft filled batbouts, and golden quiches.',
              'Golden crunchy wrappers loaded with savory seasoned filling and house dipping sauce.',
              'Delicate crisp triangular pastries filled with aromatic savory minced filling.',
            ]
        : sourceLang === 'fr'
          ? [
              "Véritable œuvre d'art : cupcakes moelleux ornés de roses délicatement pochées en crème onctueuse.",
              'Création de fête roulée et garnie d’une crème aérienne au chocolat ou fruits fins.',
              'Bouchées sucrées assorties pour tables de buffet, réceptions, pauses café et cocktails.',
            ]
          : [
              'A stunning visual centerpiece: moist gourmet cupcakes frosted with delicate buttercream floral rosettes.',
              'Festive rolled sponge cake filled with luscious silky ganache or fruity cream.',
              'Bite-sized sweet French pastries curated for tea times, buffet dessert tables, and receptions.',
            ];

  const referenceList = (examples.length > 0 ? examples : defaultExamples)
    .map((ex, i) => `${i + 1}. "${ex}"`)
    .join('\n');

  const entityDesc =
    entityType === 'cake_tier'
      ? `a Cake Budget Tier${context?.priceFormatted ? ` priced at ${context.priceFormatted}` : ''}`
      : context?.category === 'savory_catering'
        ? 'a Savory Cocktail / Catering item'
        : 'a Sweet Pastry / Dessert item';

  const targetLangLabel = sourceLang === 'fr' ? 'French' : 'English';

  return `You are the copywriter for "Sweetmeats", an artisanal patisserie, custom cake boutique, and savory catering studio in Yaoundé, Cameroon.

TASK: Write a single, appetizing, elegant storefront description for ${entityDesc}, inspired by the provided title and matching the exact style, structure, and concise length of Sweetmeats' existing descriptions.

EXISTING SWEETMEATS DESCRIPTIONS (MATCH THIS EXACT TONE & LENGTH):
${referenceList}

RULES:
1. Write in ${targetLangLabel} (unless the title is clearly written in the other language, in which case match the title's language).
2. Keep it to 1 concise sentence (roughly 12–24 words), matching the rhythm of the examples above.
3. Do NOT repeat the price or add hashtags, emojis, exclamation spam, or promotional claims (no "Buy now!", no discounts).
4. Make it warm, appetizing, artisanal, and directly relevant to the given title.
5. Output ONLY a valid JSON object matching this exact schema:
{
  "description": "string"
}`;
}

function cleanString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function stripOuterQuotes(text: string): string {
  return text.replace(/^[«"“]+|[»"”]+$/g, '').trim();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    let supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    if (!supabaseAnonKey) {
      const pubKeysRaw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
      if (pubKeysRaw) {
        try {
          supabaseAnonKey = JSON.parse(pubKeysRaw)['default'] ?? '';
        } catch {
          supabaseAnonKey = '';
        }
      }
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const token = authHeader.replace(/^Bearer\s+/i, '');
    const {
      data: { user },
      error: userError,
    } = await supabaseClient.auth.getUser(token);

    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: adminRow, error: adminError } = await supabaseClient
      .from('admin_users')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (adminError || !adminRow) {
      return new Response(JSON.stringify({ error: 'Admin privileges required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const groqApiKey = Deno.env.get('GROQ_API_KEY')?.trim();
    if (!groqApiKey) {
      return new Response(
        JSON.stringify({ error: 'GROQ_API_KEY secret is not configured in Supabase Edge Functions.' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const body = (await req.json()) as TranslateRequest;
    const rawAction = (body as { action?: unknown }).action;
    const action = rawAction === undefined ? 'translate' : rawAction;
    if (action !== 'translate' && action !== 'generate_description') {
      return new Response(JSON.stringify({ error: 'Invalid action' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { entityType, sourceLang = 'fr', context, fields } = body;

    if (!entityType || !['cake_tier', 'product', 'testimonial'].includes(entityType)) {
      return new Response(JSON.stringify({ error: 'Invalid entityType' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'generate_description') {
      const title = cleanString(fields?.title);
      if (!title) {
        return new Response(JSON.stringify({ error: 'Please enter a title first.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { result, modelUsed } = await callGroqJson({
        groqApiKey,
        systemPrompt: buildGenerateDescriptionSystemPrompt(entityType, sourceLang, context),
        userContent: JSON.stringify({
          title,
          price_label: context?.priceFormatted || null,
          category: context?.category || null,
          current_draft: cleanString(fields?.description) || null,
        }),
        temperature: 0.65,
        validate: (parsed) => {
          const description = stripOuterQuotes(cleanString(parsed.description));
          return description ? { description } : null;
        },
      });

      return new Response(JSON.stringify({ description: result.description, model: modelUsed }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const sanitizedInput =
      entityType === 'testimonial'
        ? { quote: cleanString(fields?.quote) }
        : entityType === 'product'
          ? {
              title: cleanString(fields?.title),
              description: cleanString(fields?.description),
              badge: cleanString(fields?.badge) || null,
            }
          : {
              title: cleanString(fields?.title),
              description: cleanString(fields?.description),
            };

    const { result, modelUsed } = await callGroqJson<Record<string, unknown>>({
      groqApiKey,
      systemPrompt: buildTranslateSystemPrompt(entityType, context),
      userContent: JSON.stringify({
        ui_language_hint: sourceLang || 'auto',
        input: sanitizedInput,
      }),
      temperature: 0.2,
      validate: (parsed) => {
        if (!isPlainObject(parsed.fr) || !isPlainObject(parsed.en)) {
          return null;
        }
        const frObj = parsed.fr;
        const enObj = parsed.en;

        if (entityType === 'cake_tier') {
          const inputTitle = cleanString(fields?.title);
          const inputDesc = cleanString(fields?.description);
          const frTitle = cleanString(frObj.title);
          const enTitle = cleanString(enObj.title);
          const frDesc = cleanString(frObj.description);
          const enDesc = cleanString(enObj.description);

          if (inputTitle && (!frTitle || !enTitle)) return null;
          if (inputDesc && (!frDesc || !enDesc)) return null;

          return {
            fr: {
              title: inputTitle ? frTitle : '',
              description: inputDesc ? frDesc : '',
            },
            en: {
              title: inputTitle ? enTitle : '',
              description: inputDesc ? enDesc : '',
            },
          };
        }

        if (entityType === 'product') {
          const inputTitle = cleanString(fields?.title);
          const inputDesc = cleanString(fields?.description);
          const inputBadge = cleanString(fields?.badge);
          const frTitle = cleanString(frObj.title);
          const enTitle = cleanString(enObj.title);
          const frDesc = cleanString(frObj.description);
          const enDesc = cleanString(enObj.description);
          const frBadge = cleanString(frObj.badge);
          const enBadge = cleanString(enObj.badge);

          if (inputTitle && (!frTitle || !enTitle)) return null;
          if (inputDesc && (!frDesc || !enDesc)) return null;
          if (inputBadge && (!frBadge || !enBadge)) return null;

          return {
            fr: {
              title: inputTitle ? frTitle : '',
              description: inputDesc ? frDesc : '',
              badge: inputBadge ? frBadge : null,
            },
            en: {
              title: inputTitle ? enTitle : '',
              description: inputDesc ? enDesc : '',
              badge: inputBadge ? enBadge : null,
            },
          };
        }

        const inputQuote = stripOuterQuotes(cleanString(fields?.quote));
        const frQuote = stripOuterQuotes(cleanString(frObj.quote));
        const enQuote = stripOuterQuotes(cleanString(enObj.quote));

        if (inputQuote && (!frQuote || !enQuote)) return null;

        return {
          fr: { quote: inputQuote ? frQuote : '' },
          en: { quote: inputQuote ? enQuote : '' },
        };
      },
    });

    return new Response(
      JSON.stringify({
        ...result,
        model: modelUsed,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    console.error('translate-content error:', err);
    const status = (err as { status?: number })?.status || 500;
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected server error' }),
      {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
