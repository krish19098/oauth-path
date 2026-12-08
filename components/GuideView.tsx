"use client";
import { useState } from "react";
import AppLogo from "./AppLogo.tsx";
import Icon from "./Icons.tsx";
import { guideToMarkdown } from "@/lib/markdown.ts";
import type { Difficulty, Guide } from "@/lib/types.ts";

const TABS = ["Overview", "Setup Steps", "Approval & Policies", "Evidence", "Troubleshooting"] as const;
type Tab = (typeof TABS)[number];

const RESP = {
  you: { label: "Responsibility: You (a person must do this)", icon: "user" },
  agent: { label: "Responsibility: An agent can do this for you", icon: "bot" },
  provider: { label: "Waiting on the provider", icon: "wait" },
} as const;
const APPROVAL = { none: "Not required", optional: "Optional", "required-for-production": "Required", "partner-only": "Partner approval" } as const;
const SEVERITY = { blocker: "Can block launch", warning: "Watch out", info: "Good to know" } as const;

/** One plain-English sentence per difficulty level: the first thing a reader sees. */
const VERDICT: Record<Difficulty, string> = {
  easy: "You can set this up yourself. No approval needed.",
  moderate: "You can start today, but some features need the provider's review.",
  hard: "The provider must review and approve your app before real users can connect.",
  gated: "Most features need the provider's partner approval before you can build them.",
};

/** Renders any guide (curated or generated) as a tabbed page. shareUrl is what "Share" copies. */
export default function GuideView({ guide: g, shareUrl }: { guide: Guide; shareUrl?: string }) {
  const [tab, setTab] = useState<Tab>("Overview");
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState("");
  const getLink = () => shareUrl || window.location.href;
  const copy = async (what: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(""), 1500);
  };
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
  const s = g.steps[Math.min(step, g.steps.length - 1)];
  const go = (t: Tab, i?: number) => { setTab(t); if (i !== undefined) setStep(i); };

  return (
    <article className="card guide-card">
      <header className="guide-head">
        <span className="logo-wrap"><AppLogo name={g.app} website={g.website} size={32} /></span>
        <div>
          <h1>{g.app} – OAuth Setup Guide</h1>
          <div className="muted small">{g.website} · {g.category} · {g.method === "curated" ? "Checked by hand" : "Researched by AI agent"} · {g.generatedAt.slice(0, 10)}</div>
        </div>
        <div className="actions">
          <button className="sm" onClick={() => copy("link", getLink())}><Icon name="link" size={15} />{copied === "link" ? "Copied" : "Share guide"}</button>
          <button className="sm" onClick={() => copy("md", guideToMarkdown(g, getLink()))}><Icon name="copy" size={15} />{copied === "md" ? "Copied" : "Copy text"}</button>
          <button className="sm" onClick={download}><Icon name="download" size={15} />Download</button>
        </div>
      </header>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Setup Steps" && <span className="count">{g.steps.length}</span>}
            {t === "Troubleshooting" && g.gotchas.length > 0 && <span className="count">{g.gotchas.length}</span>}
          </button>
        ))}
      </nav>

      {tab === "Overview" && (
        <section>
          <div className="stats">
            <div className="stat"><span className="ic"><Icon name="bars" /></span><div><span className="label">Difficulty</span><span className={`badge ${g.difficulty}`}>{g.difficulty}</span></div></div>
            <div className="stat"><span className="ic"><Icon name="clock" /></span><div><span className="label">Your setup time</span><b>{g.time.handsOn}</b></div></div>
            <div className="stat"><span className="ic"><Icon name="shield" /></span><div><span className="label">Approval</span><b>{APPROVAL[g.approval.level]}</b></div></div>
            <div className="stat"><span className="ic"><Icon name="hourglass" /></span><div><span className="label">Waiting time</span><b>{g.time.approvalWait}</b></div></div>
          </div>

          <div className="verdict">
            <Icon name="info" />
            <div><b>{VERDICT[g.difficulty]}</b><p>{g.summary}</p><p className="small"><b>Ready in total:</b> {g.time.total}</p></div>
          </div>
          {topRisk && (
            <div className="risk">
              <Icon name="alert" />
              <div><b>Biggest risk: {topRisk.title}</b><div className="small">{topRisk.ifBlocked}</div></div>
            </div>
          )}

          <div className="split">
            <div><h3><Icon name="bot" />An agent can do</h3><ul>{g.agentCanDo.map((x) => <li key={x}>{x}</li>)}</ul></div>
            <div><h3><Icon name="user" />Only you can do</h3><ul>{g.youMustDo.map((x) => <li key={x}>{x}</li>)}</ul></div>
          </div>

          {g.prerequisites.length > 0 && (
            <div className="block">
              <h2>What you need first</h2>
              <ul className="checklist">{g.prerequisites.map((p) => <li key={p}><Icon name="check" size={16} />{p}</li>)}</ul>
            </div>
          )}
          <div className="block"><button className="primary" onClick={() => go("Setup Steps", 0)}>Start the setup steps <Icon name="arrow" size={16} /></button></div>
        </section>
      )}

      {tab === "Setup Steps" && s && (
        <section className="steps-layout">
          <ol className="step-list">
            {g.steps.map((x, i) => (
              <li key={i}><button className={i === step ? "on" : ""} onClick={() => setStep(i)}><span className="step-num">{i + 1}</span>{x.title}</button></li>
            ))}
          </ol>
          <div className="step-detail">
            <h3>{step + 1}. {s.title} {s.link && <a href={s.link} target="_blank" rel="noreferrer" aria-label="Open link"><Icon name="external" size={16} /></a>}</h3>
            <p>{s.detail}</p>
            <div className={`resp ${s.owner}`}><Icon name={RESP[s.owner].icon} size={16} />{RESP[s.owner].label}</div>
            <p className="small muted"><Icon name="clock" size={14} /> Time: {s.time}</p>
            {s.link && <p className="small">Where: <a href={s.link} target="_blank" rel="noreferrer">{s.link.replace(/^https:\/\//, "")}</a></p>}
            <div className="step-nav">
              <button className="sm" disabled={step === 0} onClick={() => setStep(step - 1)}><Icon name="back" size={15} />Previous</button>
              {step < g.steps.length - 1
                ? <button className="sm primary" onClick={() => setStep(step + 1)}>Next step<Icon name="arrow" size={15} /></button>
                : <button className="sm" onClick={() => setTab("Troubleshooting")}>See what could go wrong<Icon name="arrow" size={15} /></button>}
            </div>
          </div>
        </section>
      )}

      {tab === "Approval & Policies" && (
        <section>
          <div className="verdict"><Icon name="shield" /><div><b>Approval: {APPROVAL[g.approval.level]}</b><p>{g.approval.summary}</p></div></div>
          <div className="stats block" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
            <div className="stat"><span className="ic"><Icon name="clock" /></span><div><span className="label">Your work</span><b>{g.time.handsOn}</b></div></div>
            <div className="stat"><span className="ic"><Icon name="hourglass" /></span><div><span className="label">Waiting for approval</span><b>{g.time.approvalWait}</b></div></div>
            <div className="stat"><span className="ic"><Icon name="bolt" /></span><div><span className="label">Ready in total</span><b>{g.time.total}</b></div></div>
          </div>
          {g.scopes.length > 0 && (
            <div className="block">
              <h2>Permissions (scopes) and what they trigger</h2>
              <table>
                <thead><tr><th>Permission</th><th>What it allows</th><th>Review needed?</th></tr></thead>
                <tbody>{g.scopes.map((x) => <tr key={x.scope}><td><code>{x.scope}</code></td><td>{x.purpose}</td><td>{x.reviewImpact}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <p className="small muted block">Why this rating: {g.difficultyReason}</p>
        </section>
      )}

      {tab === "Evidence" && (
        <section>
          <p className="small muted">
            <span className="conf verified">Tested live</span> {counts.verified} · <span className="conf documented">Official docs</span> {counts.documented} · <span className="conf uncertain">Not confirmed</span> {counts.uncertain}
          </p>
          <ul className="claims">
            {g.claims.map((c, i) => (
              <li key={i}>
                <span className={`conf ${c.confidence}`}>{c.confidence === "verified" ? "Tested live" : c.confidence === "documented" ? "Official docs" : "Not confirmed"}</span>
                <span>{c.claim} {c.basis.startsWith("http") ? <a className="small" href={c.basis} target="_blank" rel="noreferrer">Source <Icon name="external" size={12} /></a> : <span className="small muted">({c.basis})</span>}</span>
              </li>
            ))}
          </ul>
          {g.uncertain.length > 0 && (
            <div className="block"><h2>Still uncertain</h2>{g.uncertain.map((u) => <div key={u} className="quote">{u}</div>)}</div>
          )}
          <div className="block">
            <h2>Sources</h2>
            <ul>{g.sources.map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a> <span className="muted small">— {x.supports}</span></li>)}</ul>
          </div>
          <details className="tech">
            <summary>Technical details: live endpoint checks{g.consulted.length > 0 ? " and every page the agent read" : ""}</summary>
            {g.probes.length === 0 ? <p className="muted small">No live checks recorded for this guide.</p> : (
              <ul className="probes">
                {g.probes.map((p, i) => <li key={i}><code>{p.url}</code><div><b>{p.status ?? "no response"}</b> · {p.observation} <span className="muted">({p.checkedAt.slice(0, 10)})</span></div></li>)}
              </ul>
            )}
            <p className="muted small">Live checks are read-only requests made by our server, not by the AI: discovery documents, and the authorize endpoint with a fake app ID.</p>
            {g.consulted.length > 0 && <ul className="small">{g.consulted.map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{u}</a></li>)}</ul>}
            <p className="muted small">Authorize: <code>{g.endpoints.authorize || "n/a"}</code> · Token: <code>{g.endpoints.token || "n/a"}</code></p>
          </details>
        </section>
      )}

      {tab === "Troubleshooting" && (
        <section>
          {g.gotchas.length === 0 ? <p className="muted">No known blockers were found.</p> : g.gotchas.map((x) => (
            <div key={x.title} className={`issue ${x.severity}`}>
              <div className="row"><b>{x.title}</b><span className="small muted">{SEVERITY[x.severity]}</span></div>
              <p>{x.detail}</p>
              <p className="fix"><b>What to do:</b> {x.ifBlocked}</p>
            </div>
          ))}
          {g.endpoints.console && <p className="small block">Developer console: <a href={g.endpoints.console} target="_blank" rel="noreferrer">{g.endpoints.console}</a></p>}
        </section>
      )}

      <p className="guide-foot">
        {g.method === "curated" ? "Written and checked by hand" : `Researched and written by an AI agent${g.model ? ` (${g.model})` : ""}`} on {g.generatedAt.slice(0, 10)}. Check the Evidence tab before relying on a deadline.
      </p>
    </article>
  );
}
