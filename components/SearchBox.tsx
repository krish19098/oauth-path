"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { findGuide } from "@/lib/library";

const EXAMPLES = ["Notion", "HubSpot", "Zoom", "Xero", "zoho.com"];

// Library hit → open the curated guide instantly. Otherwise → send the agent to research it live.
export default function SearchBox({ initial = "" }: { initial?: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);

  const go = (value: string) => {
    const v = value.trim();
    if (!v) return;
    const hit = findGuide(v);
    router.push(hit ? `/guide/${hit.slug}` : `/generate?q=${encodeURIComponent(v)}`);
  };

  return (
    <>
      <form className="search" onSubmit={(e) => { e.preventDefault(); go(q); }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="App name or website, e.g. Salesforce or salesforce.com"
          aria-label="App name or website"
          maxLength={100}
        />
        <button className="btn" type="submit" disabled={!q.trim()}>Get guide</button>
      </form>
      <div className="hint">
        Not in the library? The agent researches it live. Try:
        {EXAMPLES.map((x) => (
          <button key={x} type="button" onClick={() => go(x)}>{x}</button>
        ))}
      </div>
    </>
  );
}
