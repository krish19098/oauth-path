"use client";

import { useState } from "react";
import type { Guide, ProbeResult } from "@/lib/types";

// Shows endpoint checks. Agent guides arrive with results; curated guides can run them on demand.
export default function ProbePanel({ guide }: { guide: Guide }) {
  const [results, setResults] = useState<ProbeResult[] | undefined>(guide.probe);
  const [checkedAt, setCheckedAt] = useState<string | undefined>(guide.probe ? guide.generatedAt : undefined);
  const [busy, setBusy] = useState(false);
  const { authorizeUrl, tokenUrl, discoveryUrl } = guide.technical;
  const hasTargets = Boolean(authorizeUrl || tokenUrl || discoveryUrl);

  const run = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/probe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ authorizeUrl, tokenUrl, discoveryUrl }),
      });
      const j = await r.json();
      setResults(j.results);
      setCheckedAt(j.checkedAt);
    } catch {
      setResults([]);
    } finally {
      setBusy(false);
    }
  };

  if (!hasTargets) return <p className="origin" style={{ marginTop: 12 }}>No endpoints identified to test.</p>;

  return (
    <div style={{ marginTop: 14 }}>
      <div className="row">
        <strong style={{ fontSize: 14 }}>Live endpoint checks</strong>
        <span className="chip ev-tested">Tested</span>
        <button className="btn ghost noprint" style={{ padding: "4px 10px", fontSize: 13 }} onClick={run} disabled={busy}>
          {busy ? "Checking…" : results ? "Re-run" : "Run live check"}
        </button>
      </div>
      {results && (
        <ul className="probe" style={{ listStyle: "none", padding: 0, margin: "8px 0 0" }}>
          {results.length === 0 && <li>Check could not run.</li>}
          {results.map((p, i) => (
            <li key={i}>
              <span className={p.ok ? "pass" : "fail"}>{p.ok ? "PASS" : "FAIL"}</span>
              <span>{p.label}: <span className="origin">{p.note}</span></span>
            </li>
          ))}
          {checkedAt && <li className="origin">Checked {new Date(checkedAt).toLocaleString()}</li>}
        </ul>
      )}
    </div>
  );
}
