import type { Guide } from "./types.ts";

const OWNER = { agent: "🤖 Agent", you: "🧑 You", provider: "⏳ Provider" } as const;

/** Plain Markdown version of a guide, for pasting into a ticket, doc, chat or an agent prompt. */
export function guideToMarkdown(g: Guide, link?: string): string {
  const L: string[] = [];
  L.push(`# ${g.app}: OAuth app setup guide`, "");
  L.push(`**Difficulty:** ${g.difficulty} (${g.difficultyReason})  `);
  L.push(`**Hands-on time:** ${g.time.handsOn} · **Approval wait:** ${g.time.approvalWait} · **Total:** ${g.time.total}  `);
  L.push(`**Approval:** ${g.approval.level}: ${g.approval.summary}`, "");
  L.push(g.summary, "");
  if (g.prerequisites.length) L.push("## Before you start", ...g.prerequisites.map((p) => `- ${p}`), "");
  L.push("## Steps");
  g.steps.forEach((s, i) => L.push(`${i + 1}. **${s.title}** (${OWNER[s.owner]}, ${s.time}): ${s.detail}${s.link ? ` [link](${s.link})` : ""}`));
  L.push("");
  if (g.scopes.length) {
    L.push("## Scopes", "| Scope | Purpose | Review impact |", "|---|---|---|");
    g.scopes.forEach((s) => L.push(`| \`${s.scope}\` | ${s.purpose} | ${s.reviewImpact} |`));
    L.push("");
  }
  if (g.gotchas.length) {
    L.push("## Gotchas and blockers");
    g.gotchas.forEach((x) => L.push(`- **[${x.severity}] ${x.title}:** ${x.detail} *If blocked:* ${x.ifBlocked}`));
    L.push("");
  }
  L.push("## Who does what", "**An agent can:**", ...g.agentCanDo.map((a) => `- ${a}`), "", "**You must:**", ...g.youMustDo.map((a) => `- ${a}`), "");
  L.push("## Evidence");
  g.claims.forEach((c) => L.push(`- (${c.confidence}) ${c.claim} — ${c.basis}`));
  if (g.probes.length) {
    L.push("", "**Live checks:**");
    g.probes.forEach((p) => L.push(`- \`${p.url}\` → ${p.status ?? "no response"}: ${p.observation} (${p.checkedAt.slice(0, 10)})`));
  }
  if (g.uncertain.length) L.push("", "**Not verified / uncertain:**", ...g.uncertain.map((u) => `- ${u}`));
  L.push("", "## Sources", ...g.sources.map((s) => `- [${s.title}](${s.url}): ${s.supports}`), "");
  L.push(`_${g.method === "curated" ? "Curated" : "Agent-generated"} ${g.generatedAt.slice(0, 10)}${link ? ` · ${link}` : ""}_`);
  return L.join("\n");
}
