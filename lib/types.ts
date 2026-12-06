// Shared guide schema. Curated guides (data/guides/*.json) and agent output both use it,
// so one renderer, one markdown exporter and one share format cover everything.

/** How a claim is supported. Shown on every step, requirement and blocker. */
export type Evidence = "tested" | "sourced" | "inferred";

export type Difficulty = "easy" | "moderate" | "hard" | "very_hard";

export type Owner = "agent" | "you" | "together";

export interface Source {
  title: string;
  url: string;
  /** retrieved = page read by the agent; search = search-result grounding; cited = named by the model, link-checked only; doc = human-reviewed */
  kind: "retrieved" | "search" | "cited" | "doc";
}

export interface Stage {
  name: string;
  whoCanConnect: string;
  needs: string;
  wait: string;
  evidence: Evidence;
  sources: number[];
}

export interface Item {
  title: string;
  detail: string;
  evidence: Evidence;
  sources: number[];
}

export interface Step extends Item {
  owner: Owner;
}

export interface Blocker {
  problem: string;
  fix: string;
  evidence: Evidence;
  sources: number[];
}

export interface ProbeResult {
  url: string;
  label: string;
  ok: boolean;
  note: string;
}

export interface Guide {
  slug: string;
  app: string;
  website: string;
  aliases?: string[];
  category: string;
  origin: "curated" | "agent";
  model?: string;
  generatedAt: string;
  oneLiner: string;
  difficulty: Difficulty;
  difficultyWhy: string;
  effort: {
    handsOn: string;
    approvalWait: string;
    connectToday: string;
  };
  stages: Stage[];
  requirements: Item[];
  steps: Step[];
  blockers: Blocker[];
  agentPlan: { canDo: string[]; youDo: string[] };
  technical: {
    authorizeUrl?: string;
    tokenUrl?: string;
    discoveryUrl?: string;
    docsUrl?: string;
    scopesNote?: string;
    tokenNote?: string;
  };
  probe?: ProbeResult[];
  sources: Source[];
  uncertain: string[];
  verification?: { checkedOn: string; notes: string[] };
}

/** Events streamed (NDJSON) from /api/generate to the browser. */
export type AgentEvent =
  | { type: "step"; id: string; label: string; status: "running" | "done" | "skipped" | "failed"; detail?: string }
  | { type: "guide"; guide: Guide }
  | { type: "error"; message: string };
