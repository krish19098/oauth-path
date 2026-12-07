import Link from "next/link";
import SearchBox from "@/components/SearchBox.tsx";
import { APPS, GUIDES } from "@/lib/library.ts";

const LEVELS = [
  ["easy", "Self-serve, no provider review."],
  ["moderate", "Self-serve, but review or listing unlocks some uses or limits."],
  ["hard", "Mandatory review or verification, with cost or weeks of waiting."],
  ["gated", "Partner approval needed before you can build most features."],
] as const;

export default function Home() {
  const curated = Object.keys(GUIDES);
  return (
    <>
      <section className="hero">
        <h1>How long until your users can click &ldquo;Connect&rdquo;?</h1>
        <p className="lead">
          Before your agent can act in a user&apos;s Gmail, Slack or GitHub, you register an <b>OAuth app</b> with that provider and sometimes wait weeks for approval.
          Look up an app to see the difficulty, time, blockers, and which steps an agent can do for you.
        </p>
        <SearchBox apps={APPS} curated={curated} />
        <p className="muted small">Not in the library? Type any app or website: an agent researches the provider&apos;s docs, tests its OAuth endpoints, and writes a shareable guide in 2–4 minutes.</p>
      </section>

      <section>
        <h2>Ready guides</h2>
        <div className="cards">
          {Object.values(GUIDES).map((g) => (
            <Link key={g.slug} href={`/guide/${g.slug}`} className="card">
              <div className="row"><b>{g.app}</b><span className={`badge ${g.difficulty}`}>{g.difficulty}</span></div>
              <div className="small">{g.time.total}</div>
              <div className="muted small">{g.difficultyReason}</div>
            </Link>
          ))}
        </div>
        <div className="legend">
          {LEVELS.map(([k, v]) => <span key={k}><span className={`badge ${k}`}>{k}</span> {v}</span>)}
        </div>
      </section>

      <section className="explain">
        <h2>The three pieces</h2>
        <ol>
          <li><b>The provider OAuth app</b> is your registration with the provider (client ID, secret, redirect URIs, scopes). You create it once.</li>
          <li><b>Your integration</b> uses that app to run the &ldquo;Connect&rdquo; flow and call the provider&apos;s API.</li>
          <li><b>Each user connection</b> is one user authorizing your app and getting tokens. Approval limits usually cap how many of these you can have, or which scopes they can grant.</li>
        </ol>
      </section>

      <section id="library">
        <h2>Library: 100 apps</h2>
        <p className="muted small">{curated.length} curated and checked by hand; the rest generate on demand.</p>
        <div className="grid">
          {APPS.map((a) => {
            const g = GUIDES[a.slug];
            return (
              <Link key={a.slug} href={g ? `/guide/${a.slug}` : `/generate?q=${encodeURIComponent(a.name)}`} className="app">
                <span>{a.name}</span>
                {g ? <span className={`badge ${g.difficulty}`}>{g.difficulty}</span> : <span className="muted small">{a.category}</span>}
              </Link>
            );
          })}
        </div>
      </section>
    </>
  );
}
