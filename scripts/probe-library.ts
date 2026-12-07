// Re-runs the live checks for curated guides and writes the results into data/guides/*.json.
// Usage: npm run probe   (behind an HTTPS proxy: NODE_USE_ENV_PROXY=1 npm run probe)
import { readFileSync, writeFileSync } from "node:fs";
import { probe } from "../lib/probe.ts";
import type { Guide } from "../lib/types.ts";

const FAKE = "client_id=oauthpath-probe&redirect_uri=https%3A%2F%2Fexample.com%2Fcallback";
const TARGETS: Record<string, string[]> = {
  gmail: [
    "https://accounts.google.com/.well-known/openid-configuration",
    `https://accounts.google.com/o/oauth2/v2/auth?${FAKE}&response_type=code&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fgmail.readonly`,
  ],
  slack: [`https://slack.com/oauth/v2/authorize?${FAKE}&scope=chat:write`],
  github: [
    `https://github.com/login/oauth/authorize?${FAKE}`,
    "https://github.com/.well-known/openid-configuration",
  ],
  notion: [`https://api.notion.com/v1/oauth/authorize?${FAKE}&response_type=code&owner=user`],
  linkedin: [
    "https://www.linkedin.com/oauth/.well-known/openid-configuration",
    `https://www.linkedin.com/oauth/v2/authorization?response_type=code&${FAKE}&scope=openid`,
  ],
};

for (const [slug, urls] of Object.entries(TARGETS)) {
  const file = new URL(`../data/guides/${slug}.json`, import.meta.url);
  const guide = JSON.parse(readFileSync(file, "utf8")) as Guide;
  guide.probes = await Promise.all(urls.map(probe));
  writeFileSync(file, JSON.stringify(guide, null, 1) + "\n");
  for (const p of guide.probes) console.log(slug, p.status, p.observation.slice(0, 120));
}
