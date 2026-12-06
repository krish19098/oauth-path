import type { Guide } from "./types";
import github from "@/data/guides/github.json";
import slack from "@/data/guides/slack.json";
import gmail from "@/data/guides/gmail.json";
import linkedin from "@/data/guides/linkedin.json";

// Ordered easy → very hard so the home page reads as a difficulty spectrum.
export const LIBRARY: Guide[] = [github, slack, linkedin, gmail] as Guide[];

/** Normalise a name or URL ("https://www.Slack.com/apps" → "slack"). */
export function normaliseQuery(q: string): string {
  return q
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
}

/** Exact match on slug, alias or website host. Fuzzy matching is left to the agent. */
export function findGuide(q: string): Guide | undefined {
  const n = normaliseQuery(q);
  if (!n) return undefined;
  return LIBRARY.find(
    (g) =>
      g.slug === n ||
      g.aliases?.includes(n) ||
      normaliseQuery(g.website) === n ||
      g.app.toLowerCase() === n
  );
}

export function getGuide(slug: string): Guide | undefined {
  return LIBRARY.find((g) => g.slug === slug);
}
