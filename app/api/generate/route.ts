import { BUSY_MESSAGE, generateGuide } from "@/lib/agent";
import type { AgentEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120; // Vercel Hobby allows up to 300s with Fluid Compute

// Streams agent progress as NDJSON so the UI can show each step live.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const query = typeof body.query === "string" ? body.query.trim().slice(0, 100) : "";
  if (!query) return Response.json({ error: "Enter an app name or website." }, { status: 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: AgentEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        const guide = await generateGuide(query, emit);
        emit({ type: "guide", guide });
      } catch (e: any) {
        // Full detail goes to the server log (Vercel → Logs); users get a calm, actionable message.
        console.error(`[generate] "${query}" failed:`, e?.message ?? e);
        emit({ type: "error", message: BUSY_MESSAGE });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
