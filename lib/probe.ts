// Live, read-only HTTP checks against a provider's OAuth surface.
// The agent asks for these, but the request and the observation are produced here,
// so a probe in a guide is evidence the model cannot invent.
//
// Safety: GET only, https only, public IPs only, redirects reported but never followed,
// small body cap and short timeout. Nothing is registered or submitted at the provider.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Probe } from "./types.ts";

const TIMEOUT_MS = 8000;
const MAX_BODY = 200_000;

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) ||           // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

async function assertPublicHttps(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("only https URLs can be probed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new Error("host does not resolve to a public address");
  }
  return url;
}

function textOf(html: string): { title: string; text: string } {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? "";
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return { title, text };
}

/** Pulls the parts of a discovery document that matter for setup decisions. */
function summarizeDiscovery(doc: Record<string, unknown>): string {
  const list = (k: string, n = 12) => {
    const v = doc[k];
    if (!Array.isArray(v)) return null;
    return `${k} (${v.length}): ${v.slice(0, n).join(", ")}${v.length > n ? ", …" : ""}`;
  };
  return [
    "Discovery document found.",
    doc.issuer && `issuer: ${doc.issuer}`,
    doc.authorization_endpoint && `authorization_endpoint: ${doc.authorization_endpoint}`,
    doc.token_endpoint && `token_endpoint: ${doc.token_endpoint}`,
    doc.registration_endpoint ? `registration_endpoint: ${doc.registration_endpoint} (dynamic client registration advertised)` : "no registration_endpoint (no dynamic client registration advertised)",
    list("scopes_supported"),
    list("grant_types_supported"),
    list("code_challenge_methods_supported"),
    list("token_endpoint_auth_methods_supported", 6),
  ].filter(Boolean).join(" | ");
}

/** Pulls error-ish sentences from a page, e.g. how an authorize endpoint rejects an unknown client_id. */
function errorSnippet(text: string): string {
  const m = /[^.]{0,160}\b(invalid|error|not found|unknown|doesn't exist|does not exist|client_id|redirect|unauthorized)\b[^.]{0,200}/i.exec(text);
  return (m?.[0] ?? text.slice(0, 300)).trim();
}

export async function probe(rawUrl: string): Promise<Probe> {
  const checkedAt = new Date().toISOString();
  let url: URL;
  try {
    url = await assertPublicHttps(rawUrl);
  } catch (e) {
    return { url: rawUrl, status: null, observation: `Not probed: ${(e as Error).message}`, checkedAt };
  }

  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "oauth-path-probe/1.0 (read-only setup check)", accept: "application/json,text/html;q=0.9,*/*;q=0.5" },
    });
    const status = res.status;

    if (status >= 300 && status < 400) {
      const loc = res.headers.get("location") ?? "";
      let where = loc;
      try {
        const l = new URL(loc, url);
        const err = l.searchParams.get("error") ?? l.searchParams.get("error_description");
        where = `${l.origin}${l.pathname}${err ? ` (error=${err})` : ""}`;
      } catch { /* keep raw */ }
      return { url: url.href, status, observation: `Redirects to ${where.slice(0, 300)}`, checkedAt };
    }

    const body = (await res.text()).slice(0, MAX_BODY);
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("json") || body.trimStart().startsWith("{")) {
      try {
        const json = JSON.parse(body) as Record<string, unknown>;
        if (json.authorization_endpoint || json.token_endpoint || json.issuer) {
          return { url: url.href, status, observation: summarizeDiscovery(json).slice(0, 1500), checkedAt };
        }
        return { url: url.href, status, observation: `JSON response: ${body.slice(0, 400)}`, checkedAt };
      } catch { /* fall through to text */ }
    }
    const { title, text } = textOf(body);
    const lead = title ? `Page title "${title.slice(0, 120)}". ` : "";
    const detail = !text ? "No readable text (page is rendered by JavaScript)." : status >= 400 || /invalid|error/i.test(text.slice(0, 600)) ? errorSnippet(text) : text.slice(0, 280);
    return { url: url.href, status, observation: `${lead}${detail}`.slice(0, 700), checkedAt };
  } catch (e) {
    const err = e as Error;
    return { url: url.href, status: null, observation: `Request failed: ${err.name === "TimeoutError" ? "timed out" : err.message}`, checkedAt };
  }
}

const PAGE_CHARS = 14_000;

/**
 * Reads a documentation page as plain text for the agent (used when the model provider
 * has no hosted fetch tool). Same safety rules as probe(); redirects are followed by hand
 * so every hop is re-checked against the public-address guard.
 */
export async function fetchPage(rawUrl: string): Promise<{ url: string; status: number | null; title: string; text: string; links: string[] }> {
  let current = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    let url: URL;
    try {
      url = await assertPublicHttps(current);
    } catch (e) {
      return { url: current, status: null, title: "", text: `Not fetched: ${(e as Error).message}`, links: [] };
    }
    try {
      const res = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS + 4000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; oauth-path-research/1.0)", accept: "text/html,application/json;q=0.9,*/*;q=0.5" },
      });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) { current = new URL(loc, url).href; continue; }
      const html = (await res.text()).slice(0, 1_500_000);
      const { title, text } = textOf(html);
      // Same-site links whose path looks relevant, so the agent can navigate docs without search.
      const links = [...new Set([...html.matchAll(/href="([^"#]+)"/g)].map((m) => { try { return new URL(m[1], url).href; } catch { return ""; } }))]
        .filter((h) => h.startsWith("https://") && new URL(h).hostname.endsWith(url.hostname.split(".").slice(-2).join(".")) && /oauth|auth|app|scope|review|verif|partner|market|publish|distribut|token|permission/i.test(h))
        .slice(0, 40);
      return { url: url.href, status: res.status, title, text: text.slice(0, PAGE_CHARS), links };
    } catch (e) {
      return { url: url.href, status: null, title: "", text: `Request failed: ${(e as Error).message}`, links: [] };
    }
  }
  return { url: current, status: null, title: "", text: "Too many redirects.", links: [] };
}
