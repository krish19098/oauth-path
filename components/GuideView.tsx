import type { Guide } from "@/lib/types";
import { DifficultyChip, EvidenceChip, OwnerChip, Refs } from "./Chips";
import GuideActions from "./GuideActions";
import ProbePanel from "./ProbePanel";

const KIND_LABEL = { retrieved: "page read by agent", search: "search result", cited: "cited, link checked", doc: "reviewed" } as const;

export default function GuideView({ guide: g, shareable }: { guide: Guide; shareable: boolean }) {
  const src = g.sources;
  return (
    <article>
      <div className="g-head">
        <div className="row">
          <DifficultyChip d={g.difficulty} />
          <span className="origin">
            {g.category} ·{" "}
            {g.origin === "curated"
              ? `Curated, checked ${g.verification?.checkedOn ?? g.generatedAt}`
              : `Generated live by agent (${g.model}) · ${new Date(g.generatedAt).toLocaleString()}`}
          </span>
        </div>
        <h1>{g.app}</h1>
        <p className="lede">{g.oneLiner}</p>
        <p className="why">{g.difficultyWhy}</p>

        <div className="tiles">
          <div className="tile"><div className="k">Your hands-on time</div><div className="v">{g.effort.handsOn}</div></div>
          <div className="tile"><div className="k">Approval wait</div><div className="v">{g.effort.approvalWait}</div></div>
          <div className="tile"><div className="k">Who can connect today</div><div className="v">{g.effort.connectToday}</div></div>
        </div>
        <GuideActions guide={g} shareable={shareable} />
      </div>

      {g.stages.length > 0 && (
        <section className="section">
          <h2>The path to production</h2>
          <div className="path">
            {g.stages.map((s, i) => (
              <div className="stage" key={i}>
                <div className="n">Stage {i + 1}</div>
                <h3>{s.name}</h3>
                <dl>
                  <dt>Who can connect</dt><dd>{s.whoCanConnect}</dd>
                  <dt>Needs</dt><dd>{s.needs}</dd>
                  <dt>Wait</dt><dd><strong>{s.wait}</strong></dd>
                </dl>
                <div className="row" style={{ marginTop: 8 }}><EvidenceChip e={s.evidence} /><Refs ids={s.sources} sources={src} /></div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <h2>Requirements that affect approval</h2>
        <ul className="list">
          {g.requirements.map((r, i) => (
            <li key={i}>
              <div className="row"><strong>{r.title}</strong><EvidenceChip e={r.evidence} /><Refs ids={r.sources} sources={src} /></div>
              <p>{r.detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h2>Steps</h2>
        <ul className="list">
          {g.steps.map((s, i) => (
            <li key={i}>
              <div className="row">
                <span className="num">{i + 1}</span>
                <strong>{s.title}</strong>
                <OwnerChip o={s.owner} />
                <EvidenceChip e={s.evidence} />
                <Refs ids={s.sources} sources={src} />
              </div>
              <p>{s.detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h2>If you hit a blocker</h2>
        <ul className="list">
          {g.blockers.map((b, i) => (
            <li key={i}>
              <div className="row"><strong>{b.problem}</strong><EvidenceChip e={b.evidence} /><Refs ids={b.sources} sources={src} /></div>
              <p>{b.fix}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h2>Agent vs you</h2>
        <div className="two">
          <div className="box">
            <h3>An agent can do</h3>
            <ul>{g.agentPlan.canDo.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>
          <div className="box">
            <h3>You take over</h3>
            <ul>{g.agentPlan.youDo.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>Technical details & live checks</h2>
        <div className="box">
          <dl className="kv">
            {g.technical.authorizeUrl && (<><dt>Authorize</dt><dd><code>{g.technical.authorizeUrl}</code></dd></>)}
            {g.technical.tokenUrl && (<><dt>Token</dt><dd><code>{g.technical.tokenUrl}</code></dd></>)}
            {g.technical.discoveryUrl && (<><dt>Discovery</dt><dd><code>{g.technical.discoveryUrl}</code></dd></>)}
            {g.technical.docsUrl && (<><dt>Docs</dt><dd><a href={g.technical.docsUrl} target="_blank" rel="noreferrer">{g.technical.docsUrl}</a></dd></>)}
            {g.technical.scopesNote && (<><dt>Scopes</dt><dd>{g.technical.scopesNote}</dd></>)}
            {g.technical.tokenNote && (<><dt>Tokens</dt><dd>{g.technical.tokenNote}</dd></>)}
          </dl>
          <ProbePanel guide={g} />
        </div>
      </section>

      {(g.uncertain.length > 0 || g.verification) && (
        <section className="section">
          <h2>What we checked and what's uncertain</h2>
          <div className="two">
            {g.verification && (
              <div className="box">
                <h3>Verification ({g.verification.checkedOn})</h3>
                <ul>{g.verification.notes.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
            )}
            {g.uncertain.length > 0 && (
              <div className="box warn">
                <h3>Not verified</h3>
                <ul>{g.uncertain.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="section">
        <h2>Sources</h2>
        {src.length ? (
          <ol className="sources">
            {src.map((s, i) => (
              <li key={i}>
                <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
                <span className="kind">{KIND_LABEL[s.kind]}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="origin">No sources. Treat this guide as unverified.</p>
        )}
      </section>
    </article>
  );
}
