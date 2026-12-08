"use client";
import { useState } from "react";
import { guideToMarkdown } from "@/lib/markdown.ts";
import type { Difficulty, Guide } from "@/lib/types.ts";

const OWNER_LABEL = { agent: "🤖 Agent can do this", you: "🧑 You", provider: "⏳ Waiting on provider" } as const;
const SEVERITY_LABEL = { blocker: "Can block launch", warning: "Watch out", info: "Good to know" } as const;

/** The first thing a reader sees: one plain-English sentence per difficulty level. */
const VERDICT: Record<Difficulty, string> = {
  easy: "You can set this up yourself. No approval needed.",
  moderate: "You can start today, but some features need the provider's review.",
  hard: "The provider must review and approve your app before real users can connect.",
  gated: "Most features need the provider's partner approval before you can build them.",
};

/** Renders any guide (curated or generated). shareUrl is the link the Copy link button gives out. */
export default function GuideView({ guide: g, shareUrl }: { guide: Guide; shareUrl?: string }) {
  const [copied, setCopied] = useState("");
  const copy = async (what: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(""), 1500);
  };
  const getLink = () => shareUrl || window.location.href;
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([guideToMarkdown(g, getLink())], { type: "text/markdown" }));
    a.download = `${g.slug}-oauth-guide.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const counts = { verified: 0, documented: 0, uncertain: 0 };
  g.claims.forEach((c) => counts[c.confidence]++);
  const topRisk = g.gotchas.find((x) => x.severity === "blocker") ?? g.gotchas.find((x) => x.severity === "warning");

  return (
    <article className="guide">
      <div className="guide-head">
        <div>
          <h1>{g.app}</h1>
          <div className="muted">{g.website} · {g.category}</div>
        </div>
        <div className="actions">
          <button className="primary" onClick={() => copy("link", getLink())}>{copied === "link" ? "Link copied ✓" : "Share link"}</button>
          <button onClick={() => copy("md", guideToMarkdown(g, getLink()))}>{copied === "md" ? "Copied ✓" : "Copy as text"}</button>
          <button onClick={download}>Download</button>
        </div>
      </div>

      <section className={`verdict ${g.difficulty}`}>
        <div className="verdict-line">
          <span className={`badge big ${g.difficulty}`}>{g.difficulty}</span>
          <b>{VERDICT[g.difficulty]}</b>
        </div>
        <p>{g.summary}</p>
        <div className="facts">
          <div><span className="label">⏱ Your work</span><b>{g.time.handsOn}</b></div>
          <div><span className="label">⏳ Waiting for approval</span><b>{g.time.approvalWait}</b></div>
          <div><span className="label">📅 Ready in total</span><b>{g.time.total}</b></div>
        </div>
        {topRisk && (
          <p className="risk"><b>⚠ Biggest risk: {topRisk.title}.</b> {topRisk.ifBlocked}</p>
        )}
      </section>

      <section className="split">
        <div><h3>🤖 An agent can do</h3><ul>{g.agentCanDo.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <div><h3>🧑 Only you can do</h3><ul>{g.youMustDo.map((x) => <li key={x}>{x}</li>)}</ul></div>
      </section>

      {g.prerequisites.length > 0 && (
        <section><h2>What you need first</h2><ul className="checklist">{g.prerequisites.map((p) => <li key={p}>{p}</li>)}</ul></section>
      )}

      <section>
        <h2>Step by step</h2>
        <ol className="steps">
          {g.steps.map((s, i) => (
            <li key={i} className={`step ${s.owner}`}>
              <div className="row">
                <b>{s.title}</b>
                <span className="row gap">
                  <span className={`owner ${s.owner}`}>{OWNER_LABEL[s.owner]}</span>
                  <span className="muted small">{s.time}</span>
                </span>
              </div>
              <p>{s.detail} {s.link && <a href={s.link} target="_blank" rel="noreferrer">Open ↗</a>}</p>
            </li>
          ))}
        </ol>
      </section>

      {g.gotchas.length > 0 && (
        <section>
          <h2>What could slow you down</h2>
          {g.gotchas.map((x) => (
            <div key={x.title} className={`gotcha ${x.severity}`}>
              <div className="row"><b>{x.title}</b><span className="small muted">{SEVERITY_LABEL[x.severity]}</span></div>
              <p>{x.detail}</p>
              <p className="ifblocked"><b>What to do:</b> {x.ifBlocked}</p>
            </div>
          ))}
        </section>
      )}

      {g.scopes.length > 0 && (
        <section>
          <h2>Permissions you may ask for</h2>
          <table>
            <thead><tr><th>Permission (scope)</th><th>What it allows</th><th>Does it need review?</th></tr></thead>
            <tbody>{g.scopes.map((s) => <tr key={s.scope}><td><code>{s.scope}</code></td><td>{s.purpose}</td><td>{s.reviewImpact}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="evidence">
        <h2>How we know this</h2>
        <p className="small muted">
          <span className="conf verified">tested</span> {counts.verified} checked live by us ·{" "}
          <span className="conf documented">official docs</span> {counts.documented} from the provider&apos;s docs ·{" "}
          <span className="conf uncertain">not confirmed</span> {counts.uncertain} best estimate
        </p>
        <ul className="claims">
          {g.claims.map((c, i) => (
            <li key={i}>
              <span className={`conf ${c.confidence}`}>{c.confidence === "verified" ? "tested" : c.confidence === "documented" ? "official docs" : "not confirmed"}</span>{" "}
              {c.claim}{" "}
              {c.basis.startsWith("http") && <a className="small" href={c.basis} target="_blank" rel="noreferrer">source</a>}
            </li>
          ))}
        </ul>

        {g.uncertain.length > 0 && (<><h3>Not confirmed yet</h3><ul>{g.uncertain.map((u) => <li key={u}>{u}</li>)}</ul></>)}

        <h3>Sources</h3>
        <ul>{g.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <span className="muted small">{s.supports}</span></li>)}</ul>

        <details className="tech">
          <summary>Technical details: live endpoint checks{g.consulted.length > 0 ? " and every page the agent read" : ""}</summary>
          {g.probes.length === 0 ? <p className="muted small">No live checks recorded for this guide.</p> : (
            <ul className="probes">
              {g.probes.map((p, i) => (
                <li key={i}>
                  <code className="url">{p.url}</code>
                  <div><b>{p.status ?? "no response"}</b> · {p.observation} <span className="muted small">({p.checkedAt.slice(0, 10)})</span></div>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">Live checks are read-only requests made by our server, not by the AI: discovery documents, and the login (authorize) endpoint with a fake app ID.</p>
          {g.consulted.length > 0 && <ul className="small">{g.consulted.map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{u}</a></li>)}</ul>}
          <p className="muted small">Authorize endpoint: <code>{g.endpoints.authorize || "n/a"}</code> · Token endpoint: <code>{g.endpoints.token || "n/a"}</code></p>
        </details>
      </section>

      <p className="muted small">
        {g.method === "curated" ? "Written and checked by hand" : `Researched and written by an AI agent${g.model ? ` (${g.model})` : ""}`} on {g.generatedAt.slice(0, 10)}.
        {g.endpoints.console && <> Developer console: <a href={g.endpoints.console} target="_blank" rel="noreferrer">{g.endpoints.console}</a></>}
      </p>
    </article>
  );
}
