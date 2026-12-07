// One guide = what a developer needs to get a provider OAuth app ready for production.
// The same shape is used for curated library guides and agent-generated ones.

export type Difficulty = "easy" | "moderate" | "hard" | "gated";
export type Owner = "agent" | "you" | "provider";
export type Confidence = "verified" | "documented" | "uncertain";

export interface Step {
  title: string;
  detail: string;
  /** agent: an agent can do or prepare it; you: needs a human/account owner; provider: waiting on the provider */
  owner: Owner;
  time: string;
  link: string;
}

export interface Scope {
  scope: string;
  purpose: string;
  /** What requesting this scope triggers at the provider (e.g. "none", "sensitive: verification", "restricted: security assessment") */
  reviewImpact: string;
}

export interface Gotcha {
  title: string;
  detail: string;
  severity: "blocker" | "warning" | "info";
  ifBlocked: string;
}

export interface Source {
  title: string;
  url: string;
  supports: string;
}

export interface Probe {
  url: string;
  status: number | null;
  observation: string;
  checkedAt: string;
}

export interface Guide {
  slug: string;
  app: string;
  website: string;
  category: string;
  summary: string;
  difficulty: Difficulty;
  difficultyReason: string;
  time: { handsOn: string; approvalWait: string; total: string };
  approval: { level: "none" | "optional" | "required-for-production" | "partner-only"; summary: string };
  prerequisites: string[];
  steps: Step[];
  scopes: Scope[];
  gotchas: Gotcha[];
  agentCanDo: string[];
  youMustDo: string[];
  endpoints: { authorize: string; token: string; console: string; docs: string };
  claims: { claim: string; confidence: Confidence; basis: string }[];
  uncertain: string[];
  sources: Source[];
  /** Filled by the server from real HTTP requests, never by the model. */
  probes: Probe[];
  /** URLs the agent actually searched/fetched during generation (server-recorded). */
  consulted: string[];
  method: "curated" | "agent";
  generatedAt: string;
  model?: string;
}

/** Events streamed from /api/generate to the browser (NDJSON). */
export type AgentEvent =
  | { type: "status"; message: string }
  | { type: "search"; query: string }
  | { type: "fetch"; url: string }
  | { type: "probe"; probe: Probe }
  | { type: "note"; text: string }
  | { type: "guide"; guide: Guide }
  | { type: "error"; message: string };
