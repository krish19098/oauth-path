"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import AppLogo from "@/components/AppLogo.tsx";
import Icon from "@/components/Icons.tsx";
import { APPS, GROUPS, GUIDES, groupOf } from "@/lib/library.ts";

/** Searchable, filterable grid of the 100 library apps. Curated ones open directly; the rest generate live. */
export default function Directory() {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string>("All");
  const term = q.trim().toLowerCase();
  const list = useMemo(
    () => APPS.filter((a) => (group === "All" || groupOf(a.category) === group) && (!term || a.name.toLowerCase().includes(term) || a.website.includes(term))),
    [group, term],
  );

  return (
    <>
      <header className="page-head">
        <h1>Application directory</h1>
        <p className="muted">{APPS.length} apps. {Object.keys(GUIDES).length} are checked by hand; the rest are researched live by an AI agent when you open them.</p>
      </header>
      <div className="searchbar">
        <Icon name="search" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search applications" aria-label="Search applications" />
      </div>
      <div className="chips">
        {["All", ...GROUPS].map((x) => <button key={x} className={`chip ${group === x ? "on" : ""}`} onClick={() => setGroup(x)}>{x}</button>)}
      </div>
      {list.length === 0 ? (
        <div className="card empty">
          <p>No app called “{q}” in the directory.</p>
          <Link href={`/generate?q=${encodeURIComponent(q.trim())}`} className="btn primary"><Icon name="sparkle" size={16} />Generate a guide for {q.trim()}</Link>
        </div>
      ) : (
        <div className="app-grid">
          {list.map((a) => {
            const g = GUIDES[a.slug];
            return (
              <Link key={a.slug} href={g ? `/guide/${a.slug}` : `/generate?q=${encodeURIComponent(a.name)}`} className="card app-card">
                <AppLogo name={a.name} website={a.website} />
                <b>{a.name}</b>
                <span className="muted small">{a.website.replace(/^https?:\/\//, "")}</span>
                <div className="foot">
                  <span className="cat">{a.category}</span>
                  {g ? <span className={`badge ${g.difficulty}`}>{g.difficulty}</span> : <span className="small muted">Generate</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
