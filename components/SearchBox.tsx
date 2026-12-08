"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Icon from "./Icons.tsx";
import { APPS, GUIDES } from "@/lib/library.ts";

/** One box: jumps to a curated guide when the app is in the library, otherwise starts live generation. */
export default function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const matches = term ? APPS.filter((a) => a.name.toLowerCase().includes(term) || a.website.includes(term)).slice(0, 6) : [];
  const go = (name: string, slug?: string) => router.push(slug && GUIDES[slug] ? `/guide/${slug}` : `/generate?q=${encodeURIComponent(name)}`);

  return (
    <form className="searchbar" onSubmit={(e) => { e.preventDefault(); if (!term) return; const exact = APPS.find((a) => a.name.toLowerCase() === term || a.website === term); go(exact?.name ?? q.trim(), exact?.slug); }}>
      <Icon name="search" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search an app or paste a website, e.g. HubSpot or zoom.us" aria-label="App name or website" />
      <button type="submit" className="primary go" aria-label="Get guide"><Icon name="arrow" /></button>
      {matches.length > 0 && (
        <ul className="suggest">
          {matches.map((a) => (
            <li key={a.slug}>
              <button type="button" onClick={() => go(a.name, a.slug)}>
                <b>{a.name}</b> <span className="muted small">{a.website}</span>
                <span className={`pill ${GUIDES[a.slug] ? "green" : ""}`} style={{ marginLeft: "auto" }}>{GUIDES[a.slug] ? "Ready" : "Generate live"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
