import Link from "next/link";
import AppLogo from "@/components/AppLogo.tsx";
import Icon from "@/components/Icons.tsx";
import SearchBox from "@/components/SearchBox.tsx";
import { APPS, GUIDES } from "@/lib/library.ts";

const FEATURES = [
  ["bolt", "Difficulty & time"],
  ["shield", "Approval needs"],
  ["bot", "What an agent can do"],
  ["check", "Evidence you can trust"],
] as const;

const PIECES = [
  ["The provider OAuth app", "Your registration with the provider: client ID, secret, redirect URLs and permissions. You create it once."],
  ["Your integration", "Your code uses that app to show the “Connect” button and call the provider’s API."],
  ["Each user connection", "One user says yes and your app gets their tokens. Approval rules often limit how many users can connect."],
] as const;

export default function Home() {
  return (
    <>
      <section className="hero">
        <span className="pill"><Icon name="sparkle" size={14} />AI-powered OAuth guides</span>
        <h1>Set up any OAuth app,<br />without the guesswork</h1>
        <p className="lead">See how hard it is, how long approval takes, and exactly what to do — for 100 apps, or any website you type.</p>
        <SearchBox />
        <div className="features">
          {FEATURES.map(([icon, label]) => <span key={label} className="feature"><Icon name={icon} size={16} />{label}</span>)}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Popular guides</h2>
          <Link href="/directory" className="small">Browse all {APPS.length} apps →</Link>
        </div>
        <div className="app-grid">
          {Object.values(GUIDES).map((g) => (
            <Link key={g.slug} href={`/guide/${g.slug}`} className="card app-card">
              <AppLogo name={g.app} website={g.website} />
              <b>{g.app}</b>
              <span className="muted small">{g.time.total}</span>
              <div className="foot"><span className="cat">{g.category}</span><span className={`badge ${g.difficulty}`}>{g.difficulty}</span></div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>The three pieces of OAuth</h2></div>
        <div className="explain">
          {PIECES.map(([title, text], i) => (
            <div key={title} className="card"><span className="num">{i + 1}</span><b>{title}</b><p>{text}</p></div>
          ))}
        </div>
      </section>
    </>
  );
}
