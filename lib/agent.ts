import type { AgentEvent, Guide, Source } from "./types";
import { normalizeGuide } from "./normalize";
import { probeDiscovery, probeLink, runProbes } from "./probe";
import { normaliseQuery } from "./library";
import { complete, webResearch } from "./llm";

// Live research agent.
// Pipeline: web research → link-check cited docs → write structured guide → probe endpoints.
// Provider fallback lives in lib/llm.ts. If no search provider works, the guide is written from model
// knowledge and labelled as unsourced. Users see an error only if no writing model works at all.

type Emit = (e: AgentEvent) => void;

/** Whole-run budget, under the route's 120s limit. */
const RUN_BUDGET_MS = 100_000;
/** Research gives up on fallbacks after this so the write step still has time. */
const RESEARCH_BUDGET_MS = 50_000;

/** User-facing message when every model is unavailable. Never exposes provider or config details. */
export const BUSY_MESSAGE = "The research agent is busy right now. Try again in a minute, or open a guide from the library.";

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
${canSearch ? "Search the provider's official developer documentation." : "Web search is unavailable. Answer from your own knowledge and say clearly where you are unsure."} Answer in factual notes:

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
- "sources" holds indexes into the numbered SOURCES list. Use "sourced" only when that source's content supports the claim; otherwise "inferred" with an empty array.
- Ignore sources that are not about ${app}'s own developer platform.
- Never invent review timelines. Use "Not published" when the research lacks one.
- Leave a technical field as "" when unknown. Do not guess URLs.
${hasSources ? "" : '- No live sources were available. Mark everything "inferred".'}

SOURCES:
${sources.length ? sources.map((s, i) => `[${i}] ${s.title}: ${s.url}`).join("\n") : "(none)"}

RESEARCH NOTES:
${notes || "(none)"}`;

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
  const runDeadline = Date.now() + RUN_BUDGET_MS;

  // 1. Research: live web search, or model knowledge if no search provider is available
  emit({ type: "step", id: "research", label: "Searching provider docs", status: "running" });
  const web = await webResearch(query, researchPrompt(query, true), Math.min(Date.now() + RESEARCH_BUDGET_MS, runDeadline));
  let notes: string;
  let sources: Source[];
  if (web) {
    notes = web.notes;
    sources = web.sources;
    emit({ type: "step", id: "research", label: "Searching provider docs", status: "done", detail: web.detail });
  } else {
    emit({ type: "step", id: "research", label: "Searching provider docs", status: "skipped", detail: "Search unavailable, so this uses model knowledge" });
    notes = (await complete(researchPrompt(query, false), { deadline: runDeadline })).text;
    sources = [];
  }

  // 2. Link-check model-cited URLs so dead or invented links never reach the guide
  const cited = sources.filter((s) => s.kind === "cited");
  if (cited.length) {
    emit({ type: "step", id: "links", label: "Checking cited links", status: "running" });
    const live = await Promise.all(cited.map((s) => probeLink(s.url)));
    const dead = new Set(cited.filter((_, i) => !live[i]).map((s) => s.url));
    sources = sources.filter((s) => !dead.has(s.url));
    emit({ type: "step", id: "links", label: "Checking cited links", status: "done", detail: `${cited.length - dead.size}/${cited.length} live${dead.size ? `, ${dead.size} removed` : ""}` });
  }

  // 3. Structure. A JSON parse failure gets one more attempt (next call may land on another model).
  emit({ type: "step", id: "write", label: "Writing the guide", status: "running" });
  const hasSources = sources.length > 0;
  const prompt = writePrompt(query, notes, sources, hasSources);
  let raw: any;
  let model = "";
  for (let attempt = 0; attempt < 2 && raw === undefined; attempt++) {
    const out = await complete(prompt, { json: true, deadline: runDeadline });
    model = out.model;
    try {
      raw = parseJson(out.text);
    } catch (e) {
      if (attempt === 1) throw e;
      console.warn(`[agent] ${out.model} returned invalid JSON, retrying`);
    }
  }
  const guide = normalizeGuide(raw, sources, { query, model });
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
