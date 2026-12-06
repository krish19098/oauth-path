import { isSafeProbeUrl, runProbes } from "@/lib/probe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// On-demand live check for a guide's endpoints (used by curated guides' "Run live check").
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pick = (k: string) => (typeof body[k] === "string" && isSafeProbeUrl(body[k]) ? body[k] : undefined);
  const results = await runProbes({
    authorizeUrl: pick("authorizeUrl"),
    tokenUrl: pick("tokenUrl"),
    discoveryUrl: pick("discoveryUrl"),
  });
  return Response.json({ results, checkedAt: new Date().toISOString() });
}
