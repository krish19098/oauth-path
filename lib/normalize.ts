import type { Blocker, Difficulty, Evidence, Guide, Item, Owner, Source, Stage, Step } from "./types";

// Model output is untrusted: coerce every field into the Guide shape so the UI never crashes
// and an evidence label can never claim more than the pipeline actually did.

const DIFFICULTIES: Difficulty[] = ["easy", "moderate", "hard", "very_hard"];
const OWNERS: Owner[] = ["agent", "you", "together"];

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v.trim() : fallback);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const strList = (v: unknown): string[] => arr(v).map((x) => str(x)).filter(Boolean);

function evidence(v: unknown, sources: number[]): Evidence {
  // "tested" is reserved for checks our own code ran (probe). The model may only say sourced/inferred,
  // and "sourced" requires at least one valid source reference.
  return v === "sourced" && sources.length > 0 ? "sourced" : "inferred";
}

function refs(v: unknown, max: number): number[] {
  return arr(v)
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n >= 0 && n < max);
}

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "app";
}

export function normalizeGuide(raw: any, sources: Source[], meta: { query: string; model: string }): Guide {
  const n = sources.length;

  const item = (x: any): Item => {
    const s = refs(x?.sources, n);
    return { title: str(x?.title), detail: str(x?.detail), evidence: evidence(x?.evidence, s), sources: s };
  };
  const step = (x: any): Step => ({ ...item(x), owner: OWNERS.includes(x?.owner) ? x.owner : "together" });
  const blocker = (x: any): Blocker => {
    const s = refs(x?.sources, n);
    return { problem: str(x?.problem), fix: str(x?.fix), evidence: evidence(x?.evidence, s), sources: s };
  };
  const stage = (x: any): Stage => {
    const s = refs(x?.sources, n);
    return {
      name: str(x?.name),
      whoCanConnect: str(x?.whoCanConnect),
      needs: str(x?.needs),
      wait: str(x?.wait, "Unknown"),
      evidence: evidence(x?.evidence, s),
      sources: s,
    };
  };

  const app = str(raw?.app, meta.query) || meta.query;
  const tech = raw?.technical ?? {};
  const url = (v: unknown) => (typeof v === "string" && /^https:\/\//.test(v) ? v : undefined);

  return {
    slug: slugify(app),
    app,
    website: url(raw?.website) ?? "",
    category: str(raw?.category, "Uncategorised"),
    origin: "agent",
    model: meta.model,
    generatedAt: new Date().toISOString(),
    oneLiner: str(raw?.oneLiner),
    difficulty: DIFFICULTIES.includes(raw?.difficulty) ? raw.difficulty : "moderate",
    difficultyWhy: str(raw?.difficultyWhy),
    effort: {
      handsOn: str(raw?.effort?.handsOn, "Unknown"),
      approvalWait: str(raw?.effort?.approvalWait, "Unknown"),
      connectToday: str(raw?.effort?.connectToday, "Unknown"),
    },
    stages: arr(raw?.stages).map(stage).filter((s) => s.name),
    requirements: arr(raw?.requirements).map(item).filter((i) => i.title),
    steps: arr(raw?.steps).map(step).filter((s) => s.title),
    blockers: arr(raw?.blockers).map(blocker).filter((b) => b.problem),
    agentPlan: { canDo: strList(raw?.agentPlan?.canDo), youDo: strList(raw?.agentPlan?.youDo) },
    technical: {
      authorizeUrl: url(tech.authorizeUrl),
      tokenUrl: url(tech.tokenUrl),
      discoveryUrl: url(tech.discoveryUrl),
      docsUrl: url(tech.docsUrl),
      scopesNote: str(tech.scopesNote) || undefined,
      tokenNote: str(tech.tokenNote) || undefined,
    },
    sources,
    uncertain: strList(raw?.uncertain),
  };
}
