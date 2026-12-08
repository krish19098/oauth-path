// The research agent. Two model backends share one prompt, one guide schema and one
// finishing step: Claude (Anthropic-hosted web search + fetch) when ANTHROPIC_API_KEY is
// set, otherwise Gemini (lib/gemini.ts, our own fetch/search tools) with GEMINI_API_KEY.
// Both get probe_oauth_endpoint, which makes real read-only HTTP checks.
// The agent ends by calling submit_guide with a strict schema. We then attach the
// ground truth we recorded ourselves (probes, URLs consulted) so the guide never
// relies on the model's account of what it did.

import Anthropic from "@anthropic-ai/sdk";
import { probe } from "./probe.ts";
import type { AgentEvent, Guide, Probe } from "./types.ts";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
// Server-side refusal fallback is only accepted on these models.
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1", "claude-sonnet-5-5"]);
const MAX_TURNS = 14;
const MAX_PROBES = 5;

export const SYSTEM = `You research how a developer gets a provider OAuth app ready for production, and you write a guide they can follow and share.

Context: the developer is building an AI agent or SaaS product. Their end users will click "Connect <app>" and authorize access to their own accounts. To offer that, the developer must register an OAuth app (client) with the provider, configure redirect URIs and scopes, and often pass a review, verification or partner approval before strangers can connect. Your guide is about that path: registration, approval, and what can block it.

How to work (aim to finish in about 3 minutes):
1. web_search for the provider's official developer docs on: creating an OAuth app/client, scopes, app review/verification/marketplace/partner programs, and token behaviour. Prefer the provider's own domains; use third-party sources only to fill gaps and mark them uncertain.
2. web_fetch the 3-5 most relevant official pages and read them.
3. probe_oauth_endpoint 2-4 times to test what you can without an account: the discovery document (https://<auth-host>/.well-known/openid-configuration or /.well-known/oauth-authorization-server), and the authorize endpoint with client_id=oauthpath-probe and redirect_uri=https://example.com/callback to observe how it rejects an unknown client. You may also probe the developer console URL. Probes are read-only GETs.
4. Call submit_guide exactly once with the full guide. Do not write the guide as text.

Evidence rules (these matter more than completeness):
- Each entry in "claims" states one decision-relevant fact with confidence: "verified" only when a probe in this session confirmed it; "documented" when an official page you fetched states it; "uncertain" for anything inferred, third-party, outdated-looking or not found.
- Only give a review duration as fact if the provider publishes it. Otherwise give a range and say it is an estimate in "uncertain".
- Put every open question in "uncertain". Saying you could not confirm something is better than guessing.
- sources: only URLs you actually searched or fetched in this session.
- If the provider has no self-serve OAuth (partner-only, closed, or API keys only), say so plainly: difficulty "gated", approval level "partner-only", and explain the alternatives.

Difficulty: easy = self-serve, no review for production use; moderate = self-serve but review/listing needed for some uses or limits apply until reviewed; hard = mandatory review/verification with real cost or weeks of waiting (e.g. security assessment); gated = partner application or approval needed before you can build at all.

Step owners: "agent" = an agent like you can do or prepare it (research, draft app description, privacy policy outline, scope justifications, demo-video script, config values, test the flow once credentials exist); "you" = needs the developer (create accounts, verify domain, accept terms, pay, submit forms, record video, hold secrets); "provider" = waiting on the provider. Write steps as concrete actions with where to click or what to submit. Keep text tight: no marketing language.`;

export const SUBMIT_GUIDE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["app", "website", "category", "summary", "difficulty", "difficultyReason", "time", "approval", "prerequisites", "steps", "scopes", "gotchas", "agentCanDo", "youMustDo", "endpoints", "claims", "uncertain", "sources"],
  properties: {
    app: { type: "string" },
    website: { type: "string" },
    category: { type: "string", description: "e.g. Email, CRM, Dev tools, Chat" },
    summary: { type: "string", description: "2-3 sentences: what it takes and the main thing to watch." },
    difficulty: { type: "string", enum: ["easy", "moderate", "hard", "gated"] },
    difficultyReason: { type: "string" },
    time: {
      type: "object", additionalProperties: false, required: ["handsOn", "approvalWait", "total"],
      properties: { handsOn: { type: "string" }, approvalWait: { type: "string" }, total: { type: "string" } },
    },
    approval: {
      type: "object", additionalProperties: false, required: ["level", "summary"],
      properties: { level: { type: "string", enum: ["none", "optional", "required-for-production", "partner-only"] }, summary: { type: "string" } },
    },
    prerequisites: { type: "array", items: { type: "string" } },
    steps: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["title", "detail", "owner", "time", "link"],
        properties: {
          title: { type: "string" }, detail: { type: "string" },
          owner: { type: "string", enum: ["agent", "you", "provider"] },
          time: { type: "string" }, link: { type: "string", description: "URL or empty string" },
        },
      },
    },
    scopes: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["scope", "purpose", "reviewImpact"],
        properties: { scope: { type: "string" }, purpose: { type: "string" }, reviewImpact: { type: "string" } },
      },
    },
    gotchas: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["title", "detail", "severity", "ifBlocked"],
        properties: {
          title: { type: "string" }, detail: { type: "string" },
          severity: { type: "string", enum: ["blocker", "warning", "info"] },
          ifBlocked: { type: "string", description: "What to do if this hits you." },
        },
      },
    },
    agentCanDo: { type: "array", items: { type: "string" } },
    youMustDo: { type: "array", items: { type: "string" } },
    endpoints: {
      type: "object", additionalProperties: false, required: ["authorize", "token", "console", "docs"],
      properties: { authorize: { type: "string" }, token: { type: "string" }, console: { type: "string" }, docs: { type: "string" } },
    },
    claims: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["claim", "confidence", "basis"],
        properties: {
          claim: { type: "string" },
          confidence: { type: "string", enum: ["verified", "documented", "uncertain"] },
          basis: { type: "string", description: "Probe URL, doc URL, or why it is uncertain." },
        },
      },
    },
    uncertain: { type: "array", items: { type: "string" } },
    sources: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["title", "url", "supports"],
        properties: { title: { type: "string" }, url: { type: "string" }, supports: { type: "string" } },
      },
    },
  },
} as const;

export const PROBE_TOOL_DESCRIPTION = "Make one read-only HTTPS GET to a provider URL (discovery document, authorize endpoint with a fake client_id, developer console) and return the status and what the response shows. Redirects are reported, not followed. Use it to verify endpoints and behaviour without an account.";

const TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  { type: "web_search_20260318", name: "web_search", max_uses: 6 },
  { type: "web_fetch_20260318", name: "web_fetch", max_uses: 6, max_content_tokens: 8000 },
  {
    name: "probe_oauth_endpoint",
    description: PROBE_TOOL_DESCRIPTION,
    strict: true,
    input_schema: {
      type: "object", additionalProperties: false, required: ["url"],
      properties: { url: { type: "string", description: "Full https URL" } },
    },
  },
  {
    name: "submit_guide",
    description: "Submit the finished guide. Call exactly once, at the end.",
    strict: true,
    input_schema: SUBMIT_GUIDE_SCHEMA as unknown as Anthropic.Beta.BetaTool.InputSchema,
  },
];

export function slugify(s: string): string {
  return s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

/** Collects every URL inside a server tool result, whatever its exact block shape. */
function collectUrls(node: unknown, out: Set<string>): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach((n) => collectUrls(n, out)); return; }
  for (const [k, v] of Object.entries(node)) {
    if (k === "url" && typeof v === "string" && v.startsWith("http")) out.add(v);
    else if (typeof v === "object") collectUrls(v, out);
  }
}

export type SubmittedGuide = Omit<Guide, "slug" | "probes" | "consulted" | "method" | "generatedAt" | "model">;

/** Adds the server-recorded ground truth to what the model submitted. */
export function finalizeGuide(g: SubmittedGuide, query: string, probes: Probe[], consulted: Set<string>, model: string): Guide {
  const opened = (url: string) => consulted.has(url) || probes.some((p) => p.url === url);
  return {
    ...g,
    slug: slugify(g.app || query),
    // Flag sources the agent cites but never opened, so a reader can tell.
    sources: g.sources.map((s) => (opened(s.url) ? s : { ...s, supports: `${s.supports} (not opened during this run)` })),
    probes,
    consulted: [...consulted],
    method: "agent",
    generatedAt: new Date().toISOString(),
    model,
  };
}

/** Runs one probe within the per-run limit and records it. */
export async function runProbe(url: string, probes: Probe[]): Promise<Probe> {
  if (probes.length >= MAX_PROBES) return { url, status: null, observation: "Probe limit reached for this run.", checkedAt: new Date().toISOString() };
  const result = await probe(url);
  probes.push(result);
  return result;
}

export function hasModelKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY);
}

/** The opening user message, shared by both backends. docsUrl is an optional starting page from the user. */
export function taskPrompt(query: string, docsUrl?: string): string {
  const start = docsUrl ? `\nThe user suggests starting from this documentation page: ${docsUrl} (treat it as a lead, not as verified).` : "";
  return `App to investigate: ${query}${start}\n\nToday is ${new Date().toISOString().slice(0, 10)}. Research it and call submit_guide.`;
}

export async function* runAgent(query: string, docsUrl?: string): AsyncGenerator<AgentEvent> {
  if (process.env.ANTHROPIC_API_KEY) yield* runClaude(query, docsUrl);
  else yield* (await import("./gemini.ts")).runGemini(query, docsUrl);
}

async function* runClaude(query: string, docsUrl?: string): AsyncGenerator<AgentEvent> {
  const client = new Anthropic();
  const probes: Probe[] = [];
  const consulted = new Set<string>();
  const messages: Anthropic.Beta.BetaMessageParam[] = [{
    role: "user",
    content: taskPrompt(query, docsUrl),
  }];

  yield { type: "status", message: `Starting research on "${query}"` };

  // If the API rejects the full request shape on the first turn (e.g. a model without
  // refusal fallbacks or strict tools), retry once in a plainer "compatible" mode.
  let compatible = false;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (turn === MAX_TURNS - 3) {
      messages.push({ role: "user", content: "Research budget nearly used. Call submit_guide now with what you have; mark anything unconfirmed as uncertain." });
    }
    // Buffer events from stream callbacks; drained after each turn (and while waiting).
    const pending: AgentEvent[] = [];
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      system: SYSTEM,
      cache_control: { type: "ephemeral" },
      ...(compatible ? {} : { thinking: { type: "adaptive" as const, display: "summarized" as const }, output_config: { effort: "medium" as const } }),
      tools: compatible ? TOOLS.map((t) => ("strict" in t ? { ...t, strict: false } : t)) : TOOLS,
      messages,
      ...(!compatible && FALLBACK_MODELS.has(MODEL) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });

    stream.on("contentBlock", (block) => {
      if (block.type === "server_tool_use") {
        const input = (block.input ?? {}) as { query?: string; url?: string };
        if (input.query) pending.push({ type: "search", query: input.query });
        else if (input.url) pending.push({ type: "fetch", url: input.url });
      } else if (block.type.endsWith("_tool_result")) {
        const before = consulted.size;
        collectUrls((block as { content?: unknown }).content, consulted);
        if (block.type === "web_search_tool_result" && consulted.size > before) {
          pending.push({ type: "note", text: `Found ${consulted.size - before} result(s)` });
        }
      } else if (block.type === "thinking" && block.thinking) {
        pending.push({ type: "note", text: block.thinking.replace(/\s+/g, " ").slice(0, 280) });
      }
    });

    // Drain events while the turn streams, so the UI moves during long server-tool turns.
    const done = stream.finalMessage();
    let message: Anthropic.Beta.BetaMessage | undefined;
    try {
      while (!message) {
        const tick = await Promise.race([done, new Promise<null>((r) => setTimeout(() => r(null), 400))]);
        while (pending.length) yield pending.shift()!;
        if (tick) message = tick;
      }
    } catch (err) {
      if (turn === 0 && !compatible && err instanceof Anthropic.BadRequestError) {
        console.warn("Retrying in compatible mode:", err.message);
        compatible = true;
        turn--;
        continue;
      }
      throw err;
    }

    if (message.stop_reason === "refusal") {
      yield { type: "error", message: "The model declined this request. Try a different app name or website." };
      return;
    }
    messages.push({ role: "assistant", content: message.content });
    if (message.stop_reason === "pause_turn") continue;

    const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (toolUses.length === 0) {
      // Model answered in text instead of calling submit_guide: ask once more.
      messages.push({ role: "user", content: "Please call submit_guide now with the full guide." });
      continue;
    }
    if (message.stop_reason === "max_tokens") {
      yield { type: "error", message: "The guide was cut off before it finished. Please try again." };
      return;
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const use of toolUses) {
      if (use.name === "submit_guide") {
        yield { type: "guide", guide: finalizeGuide(use.input as SubmittedGuide, query, probes, consulted, message.model) };
        return;
      }
      if (use.name === "probe_oauth_endpoint") {
        const result = await runProbe(String((use.input as { url?: unknown }).url ?? ""), probes);
        yield { type: "probe", probe: result };
        results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify(result) });
      } else {
        results.push({ type: "tool_result", tool_use_id: use.id, content: `Unknown tool ${use.name}`, is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
    yield { type: "status", message: "Reading results…" };
  }
  yield { type: "error", message: "The agent ran out of steps before finishing. Please try again." };
}
