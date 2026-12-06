import Link from "next/link";
import SearchBox from "@/components/SearchBox";
import { DifficultyChip, EvidenceChip, OwnerChip } from "@/components/Chips";
import { LIBRARY } from "@/lib/library";

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>Before your agent can connect an app, you need an OAuth app. Know how hard that will be.</h1>
        <p>
          Look up any provider to see how long setup takes, whether there's an approval queue, what can get you rejected, and which
          steps an agent can do for you.
        </p>
        <SearchBox />
      </section>

      <section className="section" id="library">
        <h2>Library: four providers, four kinds of gate</h2>
        <div className="grid">
          {LIBRARY.map((g) => (
            <Link key={g.slug} href={`/guide/${g.slug}`} className="card">
              <DifficultyChip d={g.difficulty} />
              <h3>{g.app}</h3>
              <p>{g.oneLiner}</p>
              <div className="meta">
                Hands-on {g.effort.handsOn}
                <br />
                Wait: {g.effort.approvalWait.split("·")[0]}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section" id="how">
        <h2>How to read a guide</h2>
        <div className="two">
          <div className="box">
            <h3>Every claim shows its evidence</h3>
            <div className="legend" style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
              <span><EvidenceChip e="tested" /> this app made a live request and saw it work</span>
              <span><EvidenceChip e="sourced" /> a linked provider page says so</span>
              <span><EvidenceChip e="inferred" /> likely true, but not confirmed</span>
            </div>
          </div>
          <div className="box">
            <h3>Every step shows who does it</h3>
            <div className="legend" style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
              <span><OwnerChip o="agent" /> drafting, code and checks an agent can do alone</span>
              <span><OwnerChip o="together" /> agent prepares it, you submit it</span>
              <span><OwnerChip o="you" /> needs your login, legal identity or signature</span>
            </div>
          </div>
        </div>
        <p className="origin" style={{ marginTop: 12 }}>
          Time is split in two: <strong>hands-on</strong> (your working hours) and <strong>approval wait</strong> (calendar time in a
          provider's queue). The path shows who can connect at each stage, so you can launch to test users before review finishes.
        </p>
      </section>
    </>
  );
}
