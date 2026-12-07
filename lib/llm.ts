// Model and search providers with automatic fallback.
//
// Search:  Tavily (if TAVILY_API_KEY)  →  Gemini Google Search grounding (if GEMINI_API_KEY)
// Writing: Groq (if GROQ_API_KEY)      →  Gemini models (if GEMINI_API_KEY)
//          or Ollama only, when LLM_PROVIDER=ollama (local development)
//
// Any provider that fails with a quota, access, availability or timeout error is skipped for a while,
// and the next one is tried. Callers see an error only when every configured provider has failed.

import type { Source } from "./types";

const CALL_TIMEOUT_MS = 40_000;

export class ProviderError extends Error {
  constructor(message: string, public status: number, public retryAfterMs?: number) {
    super(message);
  }
}

/** Errors where a different provider/model may still work. 400/422 are request bugs and also fall through. */
const RETRYABLE = new Set([400, 401, 403, 404, 408, 413, 422, 429, 500, 502, 503, 504]);

/** Provider/model id → time until which it is skipped. In-memory per server instance. */
const cooldown = new Map<string, number>();
const coolingDown = (id: string) => (cooldown.get(id) ?? 0) > Date.now();

function markFailed(id: string, err: ProviderError) {
  const ms =
    err.status === 401 || err.status === 403 || err.status === 404
      ? 30 * 60_000 // bad key / no access / unknown model: unlikely to fix itself soon
      : err.status === 429
        ? Math.max(err.retryAfterMs ?? 0, 60_000)
        : err.status >= 500 || err.status === 408
          ? 30_000
          : 0; // request-shape errors: don't cool down, just try the next option
  if (ms) cooldown.set(id, Date.now() + ms);
}

function retryAfter(headers: Headers, body: string): number | undefined {
  const h = headers.get("retry-after");
  if (h && !Number.isNaN(Number(h))) return Number(h) * 1000;
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.ceil(parseFloat(m[1]) * 1000) : undefined;
}

async function postJson(id: string, url: string, headers: Record<string, string>, body: unknown, timeoutMs = CALL_TIMEOUT_MS): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!r.ok) {
      const text = await r.text();
      throw new ProviderError(`${id} → HTTP ${r.status}: ${text.slice(0, 180)}`, r.status, retryAfter(r.headers, text));
    }
    return await r.json();
  } catch (e: any) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError(`${id} → ${e?.name === "AbortError" ? "timed out" : "network error"}`, e?.name === "AbortError" ? 408 : 503);
  } finally {
    clearTimeout(t);
  }
}

// ---------- configuration ----------

const env = (k: string) => process.env[k]?.trim() || "";

const GROQ_MODELS = () => [env("GROQ_MODEL"), "openai/gpt-oss-120b", "openai/gpt-oss-20b"].filter(Boolean);
// Gemini 2.5 first: its free tier includes Google Search grounding; Gemini 3.x free tier does not.
const GEMINI_MODELS = () => [env("GEMINI_MODEL"), "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-flash-latest"].filter(Boolean);
const uniq = (xs: string[]) => Array.from(new Set(xs));

export const isLocalOnly = () => env("LLM_PROVIDER").toLowerCase() === "ollama";

export function configured() {
  return {
    tavily: Boolean(env("TAVILY_API_KEY")),
    groq: Boolean(env("GROQ_API_KEY")),
    gemini: Boolean(env("GEMINI_API_KEY")),
    ollama: isLocalOnly(),
  };
}

// ---------- text generation ----------

interface Writer {
  id: string;
  run: (prompt: string, json: boolean) => Promise<string>;
}

function groqWriter(model: string): Writer {
  const id = `groq:${model}`;
  return {
    id,
    run: async (prompt, json) => {
      const base = {
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        max_tokens: 4096,
        ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
      };
      const call = (body: object) => postJson(id, "https://api.groq.com/openai/v1/chat/completions", { authorization: `Bearer ${env("GROQ_API_KEY")}` }, body);
      let res: any;
      try {
        res = await call(json ? { ...base, response_format: { type: "json_object" } } : base);
      } catch (e) {
        // JSON mode can reject valid-but-imperfect output; retry once in plain mode and parse ourselves.
        if (!(e instanceof ProviderError) || e.status !== 400 || !json) throw e;
        res = await call(base);
      }
      return res?.choices?.[0]?.message?.content ?? "";
    },
  };
}

function geminiPayload(model: string, body: any) {
  // Gemini 2.5 "thinking" adds 10–30s and isn't needed here; other families get the request unchanged.
  return model.startsWith("gemini-2.5")
    ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingBudget: 0 } } }
    : body;
}

const geminiUrl = (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
export const geminiText = (res: any): string =>
  (res?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();

function geminiWriter(model: string): Writer {
  const id = `gemini:${model}`;
  return {
    id,
    run: async (prompt, json) => {
      const body = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, ...(json ? { responseMimeType: "application/json" } : {}) } };
      return geminiText(await postJson(id, geminiUrl(model), { "x-goog-api-key": env("GEMINI_API_KEY") }, geminiPayload(model, body)));
    },
  };
}

function ollamaWriter(): Writer {
  const model = env("OLLAMA_MODEL") || "llama3.1:8b";
  const id = `ollama:${model}`;
  return {
    id,
    run: async (prompt, json) => {
      const res = await postJson(id, `${env("OLLAMA_URL") || "http://localhost:11434"}/api/chat`, {}, {
        model,
        messages: [{ role: "user", content: prompt }],
        stream: false,
        ...(json ? { format: "json" } : {}),
        options: { temperature: 0.2 },
      }, 90_000);
      return res?.message?.content ?? "";
    },
  };
}

export function writers(): Writer[] {
  if (isLocalOnly()) return [ollamaWriter()];
  const c = configured();
  return [
    ...(c.groq ? uniq(GROQ_MODELS()).map(groqWriter) : []),
    ...(c.gemini ? uniq(GEMINI_MODELS()).map(geminiWriter) : []),
  ];
}

/** Generate text with the first writer that works. Returns the model id used. */
export async function complete(prompt: string, opts: { json?: boolean; deadline?: number } = {}): Promise<{ text: string; model: string }> {
  const all = writers();
  if (!all.length) throw new ProviderError("No model configured. Set GROQ_API_KEY and/or GEMINI_API_KEY.", 500);
  const ready = all.filter((w) => !coolingDown(w.id));
  let last: ProviderError | undefined;
  for (const w of ready.length ? ready : all) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    try {
      const text = await w.run(prompt, Boolean(opts.json));
      if (!text.trim()) throw new ProviderError(`${w.id} → empty response`, 502);
      if (opts.json && !looksLikeJson(text)) throw new ProviderError(`${w.id} → response was not JSON`, 422);
      return { text, model: w.id };
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError(`${w.id} → ${(e as Error).message}`, 502);
      console.warn(`[llm] ${err.message}`);
      last = err;
      markFailed(w.id, err);
      if (!RETRYABLE.has(err.status)) throw err;
    }
  }
  throw last ?? new ProviderError("Out of time", 408);
}

function looksLikeJson(text: string) {
  return /\{[\s\S]*\}/.test(text);
}

// ---------- web search ----------

export interface SearchResult {
  notes: string;
  sources: Source[];
  detail: string;
  provider: string;
}

const titleFromUrl = (u: string) => {
  try {
    const x = new URL(u);
    return (x.hostname.replace(/^www\./, "") + x.pathname).replace(/\/$/, "").slice(0, 90);
  } catch {
    return u;
  }
};

/** Tavily: deterministic search with real page URLs and LLM-ready snippets. 1 credit per basic search. */
async function tavilySearch(app: string): Promise<SearchResult> {
  const id = "tavily";
  const queries = [
    `${app} OAuth app registration developer documentation`,
    `${app} OAuth app review approval verification requirements for production`,
    `${app} OAuth authorization endpoint token endpoint scopes`,
  ];
  const settled = await Promise.allSettled(
    queries.map((query) =>
      postJson(id, "https://api.tavily.com/search", { authorization: `Bearer ${env("TAVILY_API_KEY")}` }, { query, max_results: 5, search_depth: "basic" }, 20_000)
    )
  );
  const failures = settled.filter((s): s is PromiseRejectedResult => s.status === "rejected");
  if (failures.length === settled.length) throw failures[0].reason;

  const sources: Source[] = [];
  const notes: string[] = [];
  for (const s of settled) {
    if (s.status !== "fulfilled") continue;
    for (const r of s.value?.results ?? []) {
      if (!r?.url || sources.some((x) => x.url === r.url)) continue;
      sources.push({ title: (r.title || titleFromUrl(r.url)).slice(0, 120), url: r.url, kind: "search" });
      notes.push(`[${sources.length - 1}] ${r.title ?? ""} (${r.url})\n${String(r.content ?? "").slice(0, 900)}`);
    }
  }
  if (!sources.length) throw new ProviderError("tavily → no results", 404);
  return { notes: notes.join("\n\n"), sources: sources.slice(0, 12), detail: `${queries.length - failures.length} searches · ${sources.length} pages found`, provider: id };
}

function citedLinks(notes: string): string[] {
  const block = notes.split(/LINKS:/i)[1] ?? "";
  const urls = block.match(/https:\/\/[^\s)\]>"']+/g) ?? [];
  return uniq(urls.map((u) => u.replace(/[.,;]+$/, ""))).slice(0, 8);
}

/** Gemini with Google Search grounding: the model searches and summarises in one call. */
async function geminiSearch(app: string, prompt: string, deadline: number): Promise<SearchResult> {
  let last: ProviderError | undefined;
  for (const model of uniq(GEMINI_MODELS())) {
    const id = `gemini-search:${model}`;
    if (coolingDown(id) || Date.now() > deadline) continue;
    try {
      const body = { contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 1.0 } };
      const res = await postJson(id, geminiUrl(model), { "x-goog-api-key": env("GEMINI_API_KEY") }, geminiPayload(model, body));
      const cand = res?.candidates?.[0] ?? {};
      const notes = geminiText(res);
      const sources: Source[] = [];
      for (const u of citedLinks(notes)) sources.push({ title: titleFromUrl(u), url: u, kind: "cited" });
      for (const c of cand.groundingMetadata?.groundingChunks ?? []) {
        if (c.web?.uri && !sources.some((s) => s.url === c.web.uri)) sources.push({ title: `Search result: ${c.web.title ?? "web"}`, url: c.web.uri, kind: "search" });
      }
      if (!notes) throw new ProviderError(`${id} → empty response`, 502);
      const q = cand.groundingMetadata?.webSearchQueries?.length ?? 0;
      return { notes, sources: sources.slice(0, 12), detail: `${q} searches · ${sources.length} sources`, provider: id };
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError(`${id} → ${(e as Error).message}`, 502);
      console.warn(`[search] ${err.message}`);
      last = err;
      markFailed(id, err);
    }
  }
  throw last ?? new ProviderError("gemini search unavailable", 503);
}

/** Web research with fallback. Returns null when no search provider worked. */
export async function webResearch(app: string, geminiPrompt: string, deadline: number): Promise<SearchResult | null> {
  const c = configured();
  if (c.tavily && !coolingDown("tavily")) {
    try {
      return await tavilySearch(app);
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError(String(e), 502);
      console.warn(`[search] ${err.message}`);
      markFailed("tavily", err);
    }
  }
  if (c.gemini && !isLocalOnly()) {
    try {
      return await geminiSearch(app, geminiPrompt, deadline);
    } catch {
      /* logged above */
    }
  }
  return null;
}

// ---------- health ----------

export interface HealthCheck {
  name: string;
  ok: boolean;
  ms: number;
  detail: string;
}

/** Tiny live call to each configured provider, so problems are visible without reading server logs. */
export async function healthChecks(): Promise<HealthCheck[]> {
  const c = configured();
  const time = async (name: string, fn: () => Promise<string>): Promise<HealthCheck> => {
    const t = Date.now();
    try {
      const detail = await fn();
      return { name, ok: true, ms: Date.now() - t, detail };
    } catch (e: any) {
      const status = e instanceof ProviderError ? e.status : 0;
      const hint =
        status === 401 || status === 403 ? "key invalid or not allowed" :
        status === 404 ? "model not available for this key" :
        status === 429 ? "quota or rate limit reached" :
        status === 408 ? "timed out" : "failed";
      return { name, ok: false, ms: Date.now() - t, detail: `${hint} (HTTP ${status || "n/a"})` };
    }
  };
  const jobs: Promise<HealthCheck>[] = [];
  if (c.tavily) {
    jobs.push(time("Search: Tavily", async () => {
      const r = await postJson("tavily", "https://api.tavily.com/search", { authorization: `Bearer ${env("TAVILY_API_KEY")}` }, { query: "Slack OAuth documentation", max_results: 1 }, 15_000);
      return `${r?.results?.length ?? 0} result`;
    }));
  }
  if (c.groq) {
    for (const m of uniq(GROQ_MODELS())) jobs.push(time(`Writer: groq ${m}`, async () => (await groqWriter(m).run("Reply with the word OK.", false)).slice(0, 20)));
  }
  if (c.gemini) {
    for (const m of uniq(GEMINI_MODELS())) jobs.push(time(`Writer: gemini ${m}`, async () => (await geminiWriter(m).run("Reply with the word OK.", false)).slice(0, 20)));
    const m = uniq(GEMINI_MODELS())[0];
    jobs.push(time(`Search: gemini ${m} + Google Search`, async () => {
      const body = { contents: [{ role: "user", parts: [{ text: "What is the Slack OAuth authorize URL? One line." }] }], tools: [{ google_search: {} }] };
      return geminiText(await postJson(`gemini-search:${m}`, geminiUrl(m), { "x-goog-api-key": env("GEMINI_API_KEY") }, geminiPayload(m, body), 30_000)).slice(0, 60);
    }));
  }
  if (c.ollama) jobs.push(time("Writer: ollama", async () => (await ollamaWriter().run("Reply with the word OK.", false)).slice(0, 20)));
  return Promise.all(jobs);
}
