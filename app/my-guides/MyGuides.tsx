"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import AppLogo from "@/components/AppLogo.tsx";
import Icon from "@/components/Icons.tsx";
import { loadSaved, removeSaved, type SavedGuide } from "@/lib/saved.ts";

/** Guides generated in this browser. Each entry is a share link, so nothing is stored on a server. */
export default function MyGuides() {
  const [items, setItems] = useState<SavedGuide[] | null>(null);
  useEffect(() => setItems(loadSaved()), []);
  const remove = (app: string) => { removeSaved(app); setItems(loadSaved()); };

  return (
    <>
      <header className="page-head">
        <h1>My guides</h1>
        <p className="muted">Guides you generated, saved in this browser only. Open one to share it with your team.</p>
      </header>
      {items === null ? null : items.length === 0 ? (
        <div className="card empty">
          <p>You haven&apos;t generated a guide yet.</p>
          <Link href="/generate" className="btn primary"><Icon name="plus" size={16} />Add an application</Link>
        </div>
      ) : (
        <div className="saved">
          {items.map((x) => (
            <div key={x.app} className="card">
              <AppLogo name={x.app} website={x.website} size={36} />
              <div className="grow">
                <b>{x.app}</b>
                <div className="muted small">{x.total} · generated {x.savedAt.slice(0, 10)}</div>
              </div>
              <span className={`badge ${x.difficulty}`}>{x.difficulty}</span>
              <a href={x.url} className="btn sm">Open<Icon name="arrow" size={14} /></a>
              <button className="sm" onClick={() => remove(x.app)} aria-label={`Remove ${x.app}`}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
