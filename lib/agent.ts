import type { AgentEvent, Guide, Source } from "./types";
import { normalizeGuide } from "./normalize";
import { probeDiscovery, probeLink, runProbes } from "./probe";

// Live research agent.
// Pipeline: research (grounded search) → link-check cited docs → write structured guide → probe endpoints.
// Each stage emits progress so the developer sees what the agent is actually doing.

type Emit = (e: AgentEvent) => void;

interface Research {
  notes: string;
  sources: Source[];
  detail: string;
}

const LLM_TIMEOUT_MS = 50_000;

export function activeProvider(): "gemini" | "ollama" {
  const p = process.env.LLM_PROVIDER?.toLowerCase();
  if (p === "ollama") return "ollama";
  if (p === "gemini") return "gemini";
  return process.env.GEMINI_API_KEY ? "gemini" : "ollama";
}

// ---------- prompts ----------

const researchPrompt = (app: string) => `You are researching how a developer registers an OAuth app with "${app}" so that an AI agent product can let its users connect their ${app} accounts.
Search the provider's official developer documentation. Read the actual pages where possible. Answer in factual notes:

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

const writePrompt = (app: string, notes: string, sources: Source[], hasResearch: boolean) => `Turn the research below into a setup guide for developers building AI agents who need an OAuth app with "${app}".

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
${hasResearch ? "" : '- No web research was available. Mark everything "inferred" and add "Generated from model knowledge only; no live sources" to uncertain.'}

SOURCES:
${sources.length ? sources.map((s, i) => `[${i}] ${s.title}: ${s.url}`).join("\n") : "(none)"}

RESEARCH NOTES:
${notes || "(none)"}`;

// ---------- model calls ----------

async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), LLM_TIMEOUT_MS);
  try {
    return await fn(ctrl.signal);
  } finally {
    clearTimeout(t);
  }
}

function geminiModel() {
  return process.env.GEMINI_MODEL || "gemini-3.5-flash";
}

async function gemini(body: object): Promise<any> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`;
  return withTimeout(async (signal) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal,
    });
    if (!r.ok) {
      const text = await r.text();
      const err = new Error(
        r.status === 429
          ? "Gemini quota or rate limit reached. Wait a minute or set GEMINI_MODEL to another model."
          : `Gemini error ${r.status}: ${text.slice(0, 300)}`
      ) as Error & { status?: number };
      err.status = r.status;
      throw err;
    }
    return r.json();
  });
}

const geminiText = (res: any): string =>
  (res?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();

async function ollama(prompt: string): Promise<string> {
  const base = process.env.OLLAMA_URL || "http://localhost:11434";
  return withTimeout(async (signal) => {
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
      signal,
    }).catch(() => {
      throw new Error(`Cannot reach Ollama at ${base}. Ollama only works when this app runs on the same machine.`);
    });
    if (!r.ok) throw new Error(`Ollama error ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    return j?.message?.content ?? "";
  });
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

async function researchGemini(app: string): Promise<Research> {
  const base = { contents: [{ role: "user", parts: [{ text: researchPrompt(app) }] }], generationConfig: { temperature: 1.0 } };
  let res: any;
  try {
    res = await gemini({ ...base, tools: [{ google_search: {} }, { url_context: {} }] });
  } catch (e: any) {
    // Some models reject the url_context tool; fall back to search-only grounding.
    if (e?.status !== 400) throw e;
    res = await gemini({ ...base, tools: [{ google_search: {} }] });
  }
  const cand = res?.candidates?.[0] ?? {};
  const notes = geminiText(res);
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
  return { notes, sources: sources.slice(0, 14), detail: `${queries} searches · ${read} pages read · ${sources.length} sources` };
}

async function researchOllama(app: string): Promise<Research> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return { notes: "", sources: [], detail: "No search key. Using model knowledge only." };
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
  return { notes: notes.join("\n\n"), sources, detail: `${queries.length} searches · ${sources.length} results` };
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
  const provider = activeProvider();
  const model = provider === "gemini" ? geminiModel() : `ollama:${process.env.OLLAMA_MODEL || "llama3.1:8b"}`;

  // 1. Research
  const researchLabel = provider === "gemini" ? "Searching and reading provider docs" : "Searching the web";
  emit({ type: "step", id: "research", label: researchLabel, status: "running" });
  const research = provider === "gemini" ? await researchGemini(query) : await researchOllama(query);
  emit({ type: "step", id: "research", label: researchLabel, status: "done", detail: research.detail });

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
  const prompt = writePrompt(query, research.notes, sources, Boolean(research.notes));
  const text =
    provider === "gemini"
      ? geminiText(await gemini({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }))
      : await ollama(prompt);
  const guide = normalizeGuide(parseJson(text), sources, { query, model });
  if (!research.notes) guide.uncertain.unshift("Generated from model knowledge only, with no live sources. Verify everything before relying on it.");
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

  return guide;
}
