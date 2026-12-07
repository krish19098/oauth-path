import { configured, healthChecks } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Live status of every configured provider. Open /api/health in a browser to see what works.
// Reports only pass/fail, timings and HTTP status: never keys or raw provider responses.
export async function GET() {
  const keys = configured();
  const checks = await healthChecks();
  const searchOk = checks.some((c) => c.ok && c.name.startsWith("Search"));
  const writerOk = checks.some((c) => c.ok && c.name.startsWith("Writer"));
  return Response.json(
    {
      status: writerOk ? (searchOk ? "ok: live search and writing work" : "degraded: writing works, but no web search, so guides will be unsourced") : "down: no writing model works",
      keysConfigured: keys,
      checks,
      checkedAt: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store" } }
  );
}
