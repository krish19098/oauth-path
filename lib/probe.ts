import type { ProbeResult } from "./types";

// The "tested" evidence layer: real HTTP checks run by our server, not claims made by the model.

const TIMEOUT_MS = 5000;

async function hit(url: string, method: "GET" | "HEAD" = "GET"): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      method,
      redirect: "manual",
      signal: ctrl.signal,
      headers: { "user-agent": "oauth-path-probe/1.0 (+guide verification)" },
      cache: "no-store",
    });
  } finally {
    clearTimeout(t);
  }
}

/** OIDC / OAuth discovery document: must be JSON containing authorization and token endpoints. */
export async function probeDiscovery(url: string): Promise<ProbeResult> {
  const label = "Discovery document";
  try {
    const r = await hit(url);
    if (!r.ok) return { url, label, ok: false, note: `HTTP ${r.status}` };
    const j = await r.json();
    const ok = Boolean(j.authorization_endpoint && j.token_endpoint);
    return {
      url,
      label,
      ok,
      note: ok
        ? `Valid. authorize=${j.authorization_endpoint}${j.code_challenge_methods_supported ? ` · PKCE: ${j.code_challenge_methods_supported.join(",")}` : ""}`
        : "JSON returned but missing authorization/token endpoints",
    };
  } catch (e: any) {
    return { url, label, ok: false, note: e?.name === "AbortError" ? "Timed out" : "Not reachable or not JSON" };
  }
}

/** An endpoint "exists" if it answers with anything other than 404/410/5xx (a 302 or 400 without params is normal). */
export async function probeEndpoint(url: string, label: string): Promise<ProbeResult> {
  try {
    const r = await hit(url);
    const ok = r.status !== 404 && r.status !== 410 && r.status < 500;
    return { url, label, ok, note: `HTTP ${r.status}${ok ? ", endpoint responds" : ""}` };
  } catch (e: any) {
    return { url, label, ok: false, note: e?.name === "AbortError" ? "Timed out" : "Not reachable" };
  }
}

/** Link check for model-cited docs URLs: flags hallucinated or dead links. */
export async function probeLink(url: string): Promise<boolean> {
  try {
    let r = await hit(url, "HEAD");
    if (r.status === 405 || r.status === 403) r = await hit(url, "GET");
    return r.status < 400 || r.status === 403 || r.status === 429; // 403/429 = exists but blocks bots
  } catch {
    return false;
  }
}

export interface ProbeTargets {
  authorizeUrl?: string;
  tokenUrl?: string;
  discoveryUrl?: string;
}

export async function runProbes(t: ProbeTargets): Promise<ProbeResult[]> {
  const jobs: Promise<ProbeResult>[] = [];
  if (t.discoveryUrl) jobs.push(probeDiscovery(t.discoveryUrl));
  if (t.authorizeUrl) jobs.push(probeEndpoint(t.authorizeUrl, "Authorize endpoint"));
  if (t.tokenUrl) jobs.push(probeEndpoint(t.tokenUrl, "Token endpoint"));
  return Promise.all(jobs);
}

/** Only allow probing public https URLs (prevents the probe API being used against internal hosts). */
export function isSafeProbeUrl(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:") return false;
    const h = url.hostname;
    return !(
      h === "localhost" ||
      /^\d+\.\d+\.\d+\.\d+$/.test(h) ||
      h.includes(":") ||
      h.endsWith(".internal") ||
      h.endsWith(".local")
    );
  } catch {
    return false;
  }
}
