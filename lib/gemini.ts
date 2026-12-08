// Gemini backend for the research agent (used when GEMINI_API_KEY is set and no Anthropic key).
// Built to run on Gemini's free tier: the model only does function calling; searching,
// page reading and probes run on our server. Search uses Tavily if TAVILY_API_KEY is set
// (free plan, no card); without it the agent navigates from docs URLs it knows.

import { fetchPage } from "./probe.ts";
import { PROBE_TOOL_DESCRIPTION, SUBMIT_GUIDE_SCHEMA, SYSTEM, finalizeGuide, runProbe, type SubmittedGuide } from "./agent.ts";
import type { AgentEvent, Probe } from "./types.ts";

const MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";
// GEMINI_BASE_URL is only for local testing against a mock server.
const ENDPOINT = `${process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com"}/v1beta/models/${MODEL}:generateContent`;
const MAX_TURNS = 16;
// Past either limit the agent must write the guide with what it has (Vercel allows 300s).
const WRAP_UP_TURNS_LEFT = 4;
const WRAP_UP_AFTER_MS = 150_000;

type Part = { text?: string; thought?: boolean; functionCall?: { id?: string; name: string; args?: Record<string, unknown> }; [k: string]: unknown };
type Content = { role: "user" | "model"; parts: Part[] };

/** Gemini's function schemas accept an OpenAPI subset: drop keywords it may reject. */
function toGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toGeminiSchema);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(Object.entries(node).filter(([k]) => k !== "additionalProperties").map(([k, v]) => [k, toGeminiSchema(v)]));
}

function declarations(withSearch: boolean) {
  const url = { type: "object", properties: { url: { type: "string", description: "Full https URL" } }, required: ["url"] };
  return [
    ...(withSearch ? [{ name: "web_search", description: "Search the web. Returns titles, URLs and snippets.", parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } }] : []),
    { name: "web_fetch", description: "Read one web page as plain text, plus relevant same-site links you can fetch next.", parameters: url },
    { name: "probe_oauth_endpoint", description: PROBE_TOOL_DESCRIPTION, parameters: url },
    { name: "submit_guide", description: "Submit the finished guide. Call exactly once, at the end.", parameters: toGeminiSchema(SUBMIT_GUIDE_SCHEMA) },
  ];
}

/** Gemini thought summaries start with boilerplate and a **bold title**: show just the title. */
function thoughtTitle(text: string): string {
  const title = /\*\*(.+?)\*\*/.exec(text)?.[1];
  return (title ?? text.replace(/\s+/g, " ")).slice(0, 200);
}

async function tavily(query: string): Promise<{ title: string; url: string; content: string }[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ query, max_results: 6, search_depth: "basic" }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`search failed (${res.status})`);
  const data = (await res.json()) as { results?: { title: string; url: string; content: string }[] };
  return (data.results ?? []).map((r) => ({ title: r.title, url: r.url, content: r.content?.slice(0, 400) ?? "" }));
}

async function callGemini(body: unknown): Promise<{ content?: Content; finishReason?: string; modelVersion?: string }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (res.ok) {
      const data = (await res.json()) as { candidates?: { content?: Content; finishReason?: string }[]; modelVersion?: string; promptFeedback?: { blockReason?: string } };
      if (data.promptFeedback?.blockReason) throw new Error(`Gemini blocked the request (${data.promptFeedback.blockReason}).`);
      return { ...data.candidates?.[0], modelVersion: data.modelVersion };
    }
    const detail = await res.text();
    // Free-tier limits and overloads are common: retry twice with a pause, then explain.
    if ((res.status === 429 || res.status === 503) && attempt < 2) { await new Promise((r) => setTimeout(r, 8000 * (attempt + 1))); continue; }
    if (res.status === 429) throw new Error("Gemini free-tier limit reached. Wait a minute and try again (or set GEMINI_MODEL to a model with more quota).");
    if (res.status === 400 || res.status === 403) throw new Error(`Gemini rejected the request (${res.status}). Check GEMINI_API_KEY and GEMINI_MODEL. ${detail.slice(0, 300)}`);
    throw new Error(`Gemini API error (${res.status}): ${detail.slice(0, 300)}`);
  }
}

export async function* runGemini(query: string): AsyncGenerator<AgentEvent> {
  const withSearch = Boolean(process.env.TAVILY_API_KEY);
  const probes: Probe[] = [];
  const consulted = new Set<string>();
  const contents: Content[] = [{
    role: "user",
    parts: [{ text: `App to investigate: ${query}\n\nToday is ${new Date().toISOString().slice(0, 10)}. Research it and call submit_guide.` }],
  }];
  const parallel = " Call several tools in the same turn whenever they are independent (e.g. 2-3 searches or page reads at once): you have a limited number of turns.";
  const toolNote = (withSearch
    ? "\n\nTools here: web_search returns links and snippets; web_fetch reads one page as text with relevant links."
    : "\n\nTools here: web search is not available. Start by fetching the provider's developer documentation URLs you know (developer portal, OAuth/authentication guide, app review or marketplace pages) and follow the links web_fetch returns.") + parallel;
  // finalOnly: on the last turn Gemini may only call submit_guide, so a run cannot end empty-handed.
  const body = (finalOnly: boolean) => ({
    systemInstruction: { parts: [{ text: SYSTEM + toolNote }] },
    contents,
    tools: [{ functionDeclarations: declarations(withSearch) }],
    toolConfig: { functionCallingConfig: finalOnly ? { mode: "ANY", allowedFunctionNames: ["submit_guide"] } : { mode: "AUTO" } },
    generationConfig: { maxOutputTokens: 32768, thinkingConfig: { includeThoughts: true } },
  });

  yield { type: "status", message: `Starting research on "${query}"` };

  const started = Date.now();
  let wrappingUp = false;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const finalOnly = turn === MAX_TURNS - 1;
    if (!wrappingUp && (MAX_TURNS - turn <= WRAP_UP_TURNS_LEFT || Date.now() - started > WRAP_UP_AFTER_MS)) {
      wrappingUp = true;
      // Add to the pending user turn (tool results) rather than starting a second user turn.
      const last = contents[contents.length - 1];
      const nudge = { text: "Research budget nearly used. Stop researching and call submit_guide now with what you have. Put anything you could not confirm in \"uncertain\" and mark those claims uncertain." };
      if (last.role === "user") last.parts.push(nudge); else contents.push({ role: "user", parts: [nudge] });
      yield { type: "status", message: "Writing the guide with what it found…" };
    }
    const { content, finishReason, modelVersion } = await callGemini(body(finalOnly || (wrappingUp && Date.now() - started > WRAP_UP_AFTER_MS + 60_000)));
    if (!content?.parts?.length) {
      yield { type: "error", message: `Gemini returned no answer (${finishReason ?? "unknown reason"}). Please try again.` };
      return;
    }
    // Keep the model turn exactly as returned: Gemini needs its thought signatures echoed back.
    contents.push(content);
    for (const p of content.parts) if (p.thought && p.text) yield { type: "note", text: thoughtTitle(p.text) };

    const calls = content.parts.filter((p) => p.functionCall).map((p) => p.functionCall!);
    if (calls.length === 0) {
      if (finishReason === "MAX_TOKENS") { yield { type: "error", message: "The guide was cut off before it finished. Please try again." }; return; }
      contents.push({ role: "user", parts: [{ text: "Please call submit_guide now with the full guide." }] });
      continue;
    }

    const submit = calls.find((c) => c.name === "submit_guide");
    if (submit) {
      yield { type: "guide", guide: finalizeGuide(submit.args as unknown as SubmittedGuide, query, probes, consulted, modelVersion ?? MODEL) };
      return;
    }

    for (const c of calls) {
      const arg = String(c.args?.query ?? c.args?.url ?? "");
      if (c.name === "web_search") yield { type: "search", query: arg };
      else if (c.name === "web_fetch") yield { type: "fetch", url: arg };
    }
    // Run this turn's tool calls in parallel; they are independent reads.
    const results = await Promise.all(calls.map(async (c): Promise<unknown> => {
      const arg = String(c.args?.query ?? c.args?.url ?? "");
      try {
        if (c.name === "web_search") {
          const hits = await tavily(arg);
          hits.forEach((h) => consulted.add(h.url));
          return { results: hits };
        }
        if (c.name === "web_fetch") {
          const page = await fetchPage(arg);
          if (page.status && page.status < 400) consulted.add(page.url);
          return page;
        }
        if (c.name === "probe_oauth_endpoint") return await runProbe(arg, probes);
        return { error: `Unknown tool ${c.name}` };
      } catch (e) {
        return { error: (e as Error).message };
      }
    }));
    for (let i = 0; i < calls.length; i++) {
      if (calls[i].name === "probe_oauth_endpoint") yield { type: "probe", probe: results[i] as Probe };
    }
    contents.push({
      role: "user",
      parts: calls.map((c, i) => ({ functionResponse: { ...(c.id ? { id: c.id } : {}), name: c.name, response: { result: results[i] } } })),
    });
    yield { type: "status", message: "Reading results…" };
  }
  yield { type: "error", message: "The agent ran out of steps before finishing. Please try again." };
}
