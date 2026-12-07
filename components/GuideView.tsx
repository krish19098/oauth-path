"use client";
import { useState } from "react";
import { guideToMarkdown } from "@/lib/markdown.ts";
import type { Guide } from "@/lib/types.ts";

const OWNER_LABEL = { agent: "Agent can do", you: "You", provider: "Waiting on provider" } as const;
const APPROVAL_LABEL = { none: "No approval", optional: "Approval optional", "required-for-production": "Approval required for production", "partner-only": "Partner approval" } as const;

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

  return (
    <article className="guide">
      <div className="guide-head">
        <div>
          <h1>{g.app}</h1>
          <div className="muted">{g.website} · {g.category}</div>
        </div>
        <div className="actions">
          <button onClick={() => copy("link", getLink())}>{copied === "link" ? "Copied" : "Copy link"}</button>
          <button onClick={() => copy("md", guideToMarkdown(g, getLink()))}>{copied === "md" ? "Copied" : "Copy as Markdown"}</button>
          <button onClick={download}>Download .md</button>
        </div>
      </div>

      <div className="glance">
        <div><span className="label">Difficulty</span><span className={`badge big ${g.difficulty}`}>{g.difficulty}</span><p className="small">{g.difficultyReason}</p></div>
        <div><span className="label">Hands-on time</span><b>{g.time.handsOn}</b></div>
        <div><span className="label">Approval wait</span><b>{g.time.approvalWait}</b></div>
        <div><span className="label">Total</span><b>{g.time.total}</b></div>
      </div>

      <p className="summary">{g.summary}</p>
      <p className="approval"><b>{APPROVAL_LABEL[g.approval.level]}.</b> {g.approval.summary}</p>

      <section className="split">
        <div><h3>🤖 An agent can</h3><ul>{g.agentCanDo.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <div><h3>🧑 You need to</h3><ul>{g.youMustDo.map((x) => <li key={x}>{x}</li>)}</ul></div>
      </section>

      {g.prerequisites.length > 0 && (
        <section><h2>Before you start</h2><ul>{g.prerequisites.map((p) => <li key={p}>{p}</li>)}</ul></section>
      )}

      <section>
        <h2>Steps</h2>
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
          <h2>Gotchas and blockers</h2>
          {g.gotchas.map((x) => (
            <div key={x.title} className={`gotcha ${x.severity}`}>
              <div className="row"><b>{x.title}</b><span className="small">{x.severity}</span></div>
              <p>{x.detail}</p>
              <p className="ifblocked"><b>If this blocks you:</b> {x.ifBlocked}</p>
            </div>
          ))}
        </section>
      )}

      {g.scopes.length > 0 && (
        <section>
          <h2>Scopes and what they trigger</h2>
          <table>
            <thead><tr><th>Scope</th><th>Purpose</th><th>Review impact</th></tr></thead>
            <tbody>{g.scopes.map((s) => <tr key={s.scope}><td><code>{s.scope}</code></td><td>{s.purpose}</td><td>{s.reviewImpact}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="evidence">
        <h2>Evidence</h2>
        <p className="small muted">
          <span className="conf verified">verified</span> {counts.verified} checked live ·{" "}
          <span className="conf documented">documented</span> {counts.documented} stated in official docs ·{" "}
          <span className="conf uncertain">uncertain</span> {counts.uncertain} inferred or unconfirmed
        </p>
        <ul className="claims">
          {g.claims.map((c, i) => (
            <li key={i}><span className={`conf ${c.confidence}`}>{c.confidence}</span> {c.claim} <span className="muted small">{c.basis.startsWith("http") ? <a href={c.basis} target="_blank" rel="noreferrer">source</a> : c.basis}</span></li>
          ))}
        </ul>

        <h3>Live checks</h3>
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
        <p className="muted small">Live checks are read-only requests made by our server (not the model): discovery documents and the authorize endpoint with a fake client ID.</p>

        {g.uncertain.length > 0 && (<><h3>Not verified / uncertain</h3><ul>{g.uncertain.map((u) => <li key={u}>{u}</li>)}</ul></>)}

        <h3>Sources</h3>
        <ul>{g.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <span className="muted small">{s.supports}</span></li>)}</ul>
        {g.consulted.length > 0 && (
          <details><summary className="small">All {g.consulted.length} pages the agent saw during research</summary>
            <ul className="small">{g.consulted.map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{u}</a></li>)}</ul>
          </details>
        )}
      </section>

      <p className="muted small">
        {g.method === "curated" ? "Curated guide, checked by hand" : `Generated live by an agent${g.model ? ` (${g.model})` : ""}`} on {g.generatedAt.slice(0, 10)}.
        Endpoints: <code>{g.endpoints.authorize || "n/a"}</code> · console: {g.endpoints.console ? <a href={g.endpoints.console} target="_blank" rel="noreferrer">{g.endpoints.console}</a> : "n/a"}
      </p>
    </article>
  );
}
