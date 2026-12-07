"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppEntry } from "@/lib/library.ts";

/** One box: jumps to a curated guide when the app is in the library, otherwise starts live generation. */
export default function SearchBox({ apps, curated }: { apps: AppEntry[]; curated: string[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const matches = term ? apps.filter((a) => a.name.toLowerCase().includes(term) || a.website.includes(term)).slice(0, 6) : [];

  const go = (name: string, slug?: string) => {
    if (slug && curated.includes(slug)) router.push(`/guide/${slug}`);
    else router.push(`/generate?q=${encodeURIComponent(name)}`);
  };

  return (
    <form className="search" onSubmit={(e) => { e.preventDefault(); if (!term) return; const exact = apps.find((a) => a.name.toLowerCase() === term || a.website === term); go(exact?.name ?? q.trim(), exact?.slug); }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="App name or website, e.g. HubSpot or zoom.us" aria-label="App name or website" />
      <button type="submit">Get guide</button>
      {matches.length > 0 && (
        <ul className="suggest">
          {matches.map((a) => (
            <li key={a.slug}>
              <button type="button" onClick={() => go(a.name, a.slug)}>
                {a.name} <span className="muted">{a.website}</span>
                <span className="tag">{curated.includes(a.slug) ? "Ready" : "Generate live"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
