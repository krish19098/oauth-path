import Anthropic from "@anthropic-ai/sdk";
import { hasModelKey, runAgent } from "@/lib/agent.ts";
import type { AgentEvent } from "@/lib/types.ts";

export const runtime = "nodejs";
export const maxDuration = 300;

function friendly(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "The server's Anthropic API key is missing or invalid.";
  if (err instanceof Anthropic.RateLimitError) return "Rate limited by the model provider. Wait a minute and try again.";
  if (err instanceof Anthropic.APIError) return `Model API error (${err.status ?? "network"}): ${err.message}`;
  return err instanceof Error ? err.message : "Unknown error";
}

/** Streams agent progress as NDJSON so the page can show the investigation live. */
export async function POST(req: Request) {
  const { query, docsUrl } = (await req.json().catch(() => ({}))) as { query?: unknown; docsUrl?: unknown };
  const q = typeof query === "string" ? query.trim().slice(0, 200) : "";
  // Only pass a well-formed https URL through to the agent prompt.
  const docs = typeof docsUrl === "string" && /^https:\/\/[^\s]{4,300}$/.test(docsUrl.trim()) ? docsUrl.trim() : undefined;
  if (!q) return Response.json({ error: "Enter an app name or website." }, { status: 400 });
  if (!hasModelKey()) {
    return Response.json({ error: "Live generation is not configured: set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY on the server." }, { status: 503 });
  }

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        for await (const event of runAgent(q, docs)) {
          if (req.signal.aborted) break;
          send(event);
        }
      } catch (err) {
        console.error(err);
        send({ type: "error", message: friendly(err) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
