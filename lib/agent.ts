import type { AgentEvent, Guide, Source } from "./types";
import { normalizeGuide } from "./normalize";
import { probeDiscovery, probeLink, runProbes } from "./probe";
import { normaliseQuery } from "./library";

// Live research agent.
// Pipeline: research (grounded search) → link-check cited docs → write structured guide → probe endpoints.
// Each stage emits progress so the developer sees what the agent is actually doing.
//
// Reliability: model calls fall back across several Gemini models, retry short rate limits, and, if no
// model can search, still produce a guide from model knowledge (labelled "inferred"). Users only see an
// error when every model is unavailable.

type Emit = (e: AgentEvent) => void;

interface Research {
  notes: string;
  sources: Source[];
  detail: string;
  model: string;
}

/** Per-call timeout. Grounded search calls typically take 10–30s. */
const CALL_TIMEOUT_MS = 45_000;
/** Whole-run budget, under the route's 120s limit, leaving time for link checks and probes. */
const RUN_BUDGET_MS = 95_000;
/** Research stops trying fallbacks after this so the write step still has time. */
const RESEARCH_BUDGET_MS = 55_000;

/** User-facing message when every model is unavailable. Never exposes provider or config details. */
export const BUSY_MESSAGE = "The research agent is busy right now. Try again in a minute, or open a guide from the library.";

export function activeProvider(): "gemini" | "ollama" {
  const p = process.env.LLM_PROVIDER?.toLowerCase();
  if (p === "ollama") return "ollama";
  if (p === "gemini") return "gemini";
  return process.env.GEMINI_API_KEY ? "gemini" : "ollama";
}

// ---------- cache ----------
// Repeat lookups (e.g. several reviewers trying the same app) reuse a recent guide instead of spending quota.
// In-memory per server instance: best effort, cleared on cold start.

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map<string, { guide: Guide; at: number }>();

function cacheGet(key: string): Guide | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.guide;
}

function cacheSet(key: string, guide: Guide) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string); // drop oldest
  cache.set(key, { guide, at: Date.now() });
}

// ---------- prompts ----------

const researchPrompt = (app: string, canSearch: boolean) => `You are researching how a developer registers an OAuth app with "${app}" so that an AI agent product can let its users connect their ${app} accounts.
${canSearch ? "Search the provider's official developer documentation. Read the actual pages where possible." : "Web search is unavailable. Answer from your own knowledge and say clearly where you are unsure."} Answer in factual notes:

1. Official website and developer portal URL. Which product or API is relevant.
2. How to register an OAuth app or client (where in the UI, what fields: redirect URIs, scopes, logo, etc.).
3. Can it be used immediately by other users/accounts, or only by the developer's own account/workspace/test users? Any user caps?
4. Is there a review, approval, verification, partner program, marketplace listing or security assessment before production use? What triggers it (specific scopes, user counts, commercial use)?
5. Documented review timelines. If none are published, say "not published".
6. Requirements: verified domain, privacy policy, terms, demo video, company/legal entity, paid plan, sandbox account, etc.
7. Known gotchas: rate limits for unapproved apps, token expiry, admin consent, region-specific endpoints, deprecated APIs.
8. OAuth endpoints: authorize URL, token URL, and OIDC discovery URL if one exists.

Be precise. Separate what the docs explicitly state from your own inference. Do not invent timelines.
End with a section "LINKS:" listing the exact official documentation URLs you relied on, one per line.`;

const writePrompt = (app: string, notes: string, sources: Source[], hasSources: boolean) => `Turn the research below into a setup guide for developers building AI agents who need an OAuth app with "${app}".

Return ONLY a JSON object with exactly this shape:
{
  "app": string,                  // canonical product name
  "website": string,              // https URL of the developer portal or product
  "category": string,             // e.g. "CRM", "Email", "Project management"
  "oneLiner": string,             // one sentence: how hard, and the main gate
  "difficulty": "easy" | "moderate" | "hard" | "very_hard",
  "difficultyWhy": string,        // 1-3 sentences explaining the rating
  "effort": {
    "handsOn": string,            // developer's own working time, e.g. "30–60 min"
    "approvalWait": string,       // calendar wait for provider review. "None" if self-serve. "Not published" if a review exists without a stated timeline
    "connectToday": string        // who can connect right after registration, before any review
  },
  "stages": [ { "name": string, "whoCanConnect": string, "needs": string, "wait": string, "evidence": "sourced" | "inferred", "sources": number[] } ],
  "requirements": [ { "title": string, "detail": string, "evidence": "sourced" | "inferred", "sources": number[] } ],
  "steps": [ { "title": string, "detail": string, "owner": "agent" | "you" | "together", "evidence": "sourced" | "inferred", "sources": number[] } ],
  "blockers": [ { "problem": string, "fix": string, "evidence": "sourced" | "inferred", "sources": number[] } ],
  "agentPlan": { "canDo": string[], "youDo": string[] },
  "technical": { "authorizeUrl": string, "tokenUrl": string, "discoveryUrl": string, "docsUrl": string, "scopesNote": string, "tokenNote": string },
  "uncertain": string[]           // what could not be confirmed
}

Rules:
- "stages" = the path from first registration to full production (e.g. dev/test → limited → reviewed). 2-4 stages.
- 3-6 requirements, 4-8 steps in order, 2-5 blockers.
- owner: "agent" = an AI agent can do it alone (drafting, code, checks); "you" = needs the developer's login, legal identity, payment or a submission; "together" = agent drafts, developer completes.
- "sources" holds indexes into the numbered SOURCES list. Use "sourced" only when a listed source supports the claim; otherwise "inferred" with an empty array.
- Never invent review timelines. Use "Not published" when the research lacks one.
- Leave a technical field as "" when unknown. Do not guess URLs.
${hasSources ? "" : '- No live sources were available. Mark everything "inferred".'}

SOURCES:
${sources.length ? sources.map((s, i) => `[${i}] ${s.title}: ${s.url}`).join("\n") : "(none)"}

RESEARCH NOTES:
${notes || "(none)"}`;

// ---------- Gemini ----------

/**
 * Model order. GEMINI_MODEL (if set) goes first. The defaults are Gemini 2.5 models because their
 * free tier includes Google Search grounding; Gemini 3.x free tier does not.
 */
const DEFAULT_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-flash-latest"];

function geminiModels(): string[] {
  const pinned = process.env.GEMINI_MODEL?.trim();
  return Array.from(new Set([...(pinned ? [pinned] : []), ...DEFAULT_MODELS]));
}

class GeminiError extends Error {
  constructor(message: string, public status: number, public retryAfterMs?: number) {
    super(message);
  }
}

/** Statuses where another model may still work: quota/rate limit, unknown model, no access, overloaded. */
const FALLBACK_STATUSES = new Set([403, 404, 429, 500, 503]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Model → time until which it is skipped (after 429/403/404). In-memory per server instance. */
const cooldown = new Map<string, number>();

/** Reads Google's RetryInfo ("retryDelay": "3s") from an error body. */
function retryDelayMs(body: string): number | undefined {
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.ceil(parseFloat(m[1]) * 1000) : undefined;
}

async function geminiOnce(model: string, body: object): Promise<any> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("GEMINI_API_KEY is not set", 401);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
  try {
    // Gemini 2.5 "thinking" adds 10–30s and isn't needed for search-and-summarise; turn it off there.
    // (Other model families use different thinking settings, so they get the request unchanged.)
    const payload: any = model.startsWith("gemini-2.5")
      ? { ...body, generationConfig: { ...(body as any).generationConfig, thinkingConfig: { thinkingBudget: 0 } } }
      : body;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      const text = await r.text();
      throw new GeminiError(`Gemini ${model} ${r.status}: ${text.slice(0, 200)}`, r.status, retryDelayMs(text));
    }
    return await r.json();
  } catch (e: any) {
    if (e instanceof GeminiError) throw e;
    // Timeouts and network failures: let the next model try.
    throw new GeminiError(`Gemini ${model} ${e?.name === "AbortError" ? "timed out" : "unreachable"}`, 503);
  } finally {
    clearTimeout(t);
  }
}

/**
 * Tries each model in order. A short rate limit (≤ 5s) is retried once on the same model;
 * anything else in FALLBACK_STATUSES moves on to the next model. Other errors (e.g. 400) are thrown
 * immediately so the caller can adjust the request.
 */
async function gemini(body: object, deadline = Infinity): Promise<{ res: any; model: string }> {
  let last: GeminiError | undefined;
  const all = geminiModels();
  const ready = all.filter((m) => (cooldown.get(m) ?? 0) < Date.now());
  for (const model of ready.length ? ready : all) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (Date.now() > deadline) throw last ?? new GeminiError("Out of time", 503);
      try {
        return { res: await geminiOnce(model, body), model };
      } catch (e) {
        const err = e as GeminiError;
        if (!FALLBACK_STATUSES.has(err.status)) throw err;
        last = err;
        console.warn(`[agent] ${err.message}`);
        // Remember unavailable models so later calls (this request and others) skip straight to one that works.
        if (err.status === 404 || err.status === 403) cooldown.set(model, Date.now() + 60 * 60_000);
        else if (err.status === 429) cooldown.set(model, Date.now() + Math.max(err.retryAfterMs ?? 0, 60_000));
        const wait = err.retryAfterMs;
        if (attempt === 0 && err.status === 429 && wait !== undefined && wait <= 5000) {
          await sleep(wait);
          continue;
        }
        break; // next model
      }
    }
  }
  throw last ?? new GeminiError("No Gemini model available", 503);
}

const geminiText = (res: any): string =>
  (res?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();

// ---------- Ollama ----------

async function ollama(prompt: string): Promise<string> {
  const base = process.env.OLLAMA_URL || "http://localhost:11434";
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 50_000);
  try {
    const r = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL || "llama3.1:8b",
        messages: [{ role: "user", content: prompt }],
        stream: false,
        format: "json",
        options: { temperature: 0.2 },
      }),
      signal: ctrl.signal,
    }).catch(() => {
      throw new Error(`Cannot reach Ollama at ${base}. Ollama only works when this app runs on the same machine.`);
    });
    if (!r.ok) throw new Error(`Ollama error ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    return j?.message?.content ?? "";
  } finally {
    clearTimeout(t);
  }
}

// ---------- research ----------

function citedLinks(notes: string): string[] {
  const block = notes.split(/LINKS:/i)[1] ?? "";
  const urls = block.match(/https:\/\/[^\s)\]>"']+/g) ?? [];
  return Array.from(new Set(urls.map((u) => u.replace(/[.,;]+$/, "")))).slice(0, 8);
}

const titleFromUrl = (u: string) => {
  try {
    const x = new URL(u);
    return (x.hostname.replace(/^www\./, "") + x.pathname).replace(/\/$/, "").slice(0, 90);
  } catch {
    return u;
  }
};

/**
 * Search-grounded research. Google Search only: the url_context tool roughly doubled latency
 * and quota use, which caused timeouts on the free tier.
 */
function groundedCall(app: string, deadline: number) {
  return gemini(
    { contents: [{ role: "user", parts: [{ text: researchPrompt(app, true) }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 1.0 } },
    deadline
  );
}

async function researchGemini(app: string, runDeadline: number): Promise<Research> {
  const deadline = Math.min(Date.now() + RESEARCH_BUDGET_MS, runDeadline);
  let call: { res: any; model: string };
  try {
    call = await groundedCall(app, deadline);
  } catch (e) {
    // No model could search (quota, access or timeouts). Fall back to model knowledge so the user still
    // gets a guide; every claim will be labelled "inferred" and the guide flagged as unsourced.
    console.warn(`[agent] grounded research unavailable, using model knowledge: ${(e as Error).message}`);
    const { res, model } = await gemini(
      { contents: [{ role: "user", parts: [{ text: researchPrompt(app, false) }] }], generationConfig: { temperature: 0.4 } },
      runDeadline
    );
    return { notes: geminiText(res), sources: [], detail: "Web search unavailable, so this used model knowledge only", model };
  }

  const cand = call.res?.candidates?.[0] ?? {};
  const notes = geminiText(call.res);
  const sources: Source[] = [];
  const seen = new Set<string>();
  const add = (s: Source) => {
    if (!s.url || seen.has(s.url)) return;
    seen.add(s.url);
    sources.push(s);
  };

  const urlMeta = cand.urlContextMetadata?.urlMetadata ?? cand.url_context_metadata?.url_metadata ?? [];
  for (const m of urlMeta) {
    const u = m.retrievedUrl ?? m.retrieved_url;
    const status = String(m.urlRetrievalStatus ?? m.url_retrieval_status ?? "");
    if (u && status.includes("SUCCESS")) add({ title: titleFromUrl(u), url: u, kind: "retrieved" });
  }
  for (const u of citedLinks(notes)) add({ title: titleFromUrl(u), url: u, kind: "cited" });
  for (const c of cand.groundingMetadata?.groundingChunks ?? []) {
    if (c.web?.uri) add({ title: `Search result: ${c.web.title ?? "web"}`, url: c.web.uri, kind: "search" });
  }
  const queries = cand.groundingMetadata?.webSearchQueries?.length ?? 0;
  const read = sources.filter((s) => s.kind === "retrieved").length;
  return {
    notes,
    sources: sources.slice(0, 14),
    detail: `${queries} searches · ${read} pages read · ${sources.length} sources`,
    model: call.model,
  };
}

async function researchOllama(app: string): Promise<Research> {
  const model = `ollama:${process.env.OLLAMA_MODEL || "llama3.1:8b"}`;
  const key = process.env.TAVILY_API_KEY;
  if (!key) return { notes: "", sources: [], detail: "No search key, so this uses model knowledge only", model };
  const queries = [`${app} OAuth app registration developer documentation`, `${app} OAuth app review approval verification requirements`];
  const results = await Promise.all(
    queries.map((query) =>
      fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ query, max_results: 5 }),
      })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .catch(() => ({ results: [] }))
    )
  );
  const sources: Source[] = [];
  const notes: string[] = [];
  for (const r of results.flatMap((x: any) => x.results ?? [])) {
    if (!r.url || sources.some((s) => s.url === r.url)) continue;
    sources.push({ title: r.title || titleFromUrl(r.url), url: r.url, kind: "search" });
    notes.push(`[${sources.length - 1}] ${r.title}\n${r.content}`);
  }
  return { notes: notes.join("\n\n"), sources, detail: `${queries.length} searches · ${sources.length} results`, model };
}

// ---------- pipeline ----------

function parseJson(text: string): any {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("The model did not return valid JSON.");
  }
}

export async function generateGuide(query: string, emit: Emit): Promise<Guide> {
  const key = normaliseQuery(query);
  const cached = cacheGet(key);
  if (cached) {
    emit({ type: "step", id: "cache", label: "Found a guide researched in the last 24 hours", status: "done", detail: new Date(cached.generatedAt).toLocaleString() });
    return cached;
  }

  const provider = activeProvider();
  const runDeadline = Date.now() + RUN_BUDGET_MS;

  // 1. Research
  const researchLabel = provider === "gemini" ? "Searching and reading provider docs" : "Searching the web";
  emit({ type: "step", id: "research", label: researchLabel, status: "running" });
  const research = provider === "gemini" ? await researchGemini(query, runDeadline) : await researchOllama(query);
  emit({ type: "step", id: "research", label: researchLabel, status: research.sources.length ? "done" : "skipped", detail: research.detail });

  // 2. Link-check model-cited URLs so dead or invented links never reach the guide
  let sources = research.sources;
  const cited = sources.filter((s) => s.kind === "cited");
  if (cited.length) {
    emit({ type: "step", id: "links", label: "Checking cited links", status: "running" });
    const live = await Promise.all(cited.map((s) => probeLink(s.url)));
    const dead = new Set(cited.filter((_, i) => !live[i]).map((s) => s.url));
    sources = sources.filter((s) => !dead.has(s.url));
    emit({ type: "step", id: "links", label: "Checking cited links", status: "done", detail: `${cited.length - dead.size}/${cited.length} live${dead.size ? `, ${dead.size} removed` : ""}` });
  }

  // 3. Structure
  emit({ type: "step", id: "write", label: "Writing the guide", status: "running" });
  const hasSources = sources.length > 0;
  const prompt = writePrompt(query, research.notes, sources, hasSources);
  let text: string;
  let model = research.model;
  if (provider === "gemini") {
    const out = await gemini(
      { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } },
      runDeadline
    );
    text = geminiText(out.res);
    model = out.model;
  } else {
    text = await ollama(prompt);
  }
  const guide = normalizeGuide(parseJson(text), sources, { query, model });
  if (!hasSources) guide.uncertain.unshift("Generated from model knowledge only, with no live sources. Verify everything before relying on it.");
  emit({ type: "step", id: "write", label: "Writing the guide", status: "done", detail: `${guide.steps.length} steps · ${guide.blockers.length} blockers` });

  // 4. Probe endpoints (our own HTTP checks = "tested")
  emit({ type: "step", id: "probe", label: "Testing OAuth endpoints", status: "running" });
  const probe = await runProbes(guide.technical);
  if (!guide.technical.discoveryUrl && guide.technical.authorizeUrl) {
    // Try the standard OIDC location on the authorize host. Keep it only if it works.
    const guess = `${new URL(guide.technical.authorizeUrl).origin}/.well-known/openid-configuration`;
    const r = await probeDiscovery(guess);
    if (r.ok) {
      probe.unshift(r);
      guide.technical.discoveryUrl = guess;
    }
  }
  guide.probe = probe;
  for (const p of probe.filter((x) => !x.ok)) guide.uncertain.push(`${p.label} (${p.url}) did not pass the live check: ${p.note}.`);
  emit({
    type: "step",
    id: "probe",
    label: "Testing OAuth endpoints",
    status: probe.length ? "done" : "skipped",
    detail: probe.length ? `${probe.filter((p) => p.ok).length}/${probe.length} passed` : "No endpoints found to test",
  });

  // Only cache guides backed by live sources; a model-knowledge fallback should be retried next time.
  if (hasSources) cacheSet(key, guide);
  return guide;
}
