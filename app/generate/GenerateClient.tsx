"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import GuideView from "@/components/GuideView";
import SearchBox from "@/components/SearchBox";
import type { AgentEvent, Guide } from "@/lib/types";
import { LIBRARY } from "@/lib/library";
import Link from "next/link";

type StepState = Extract<AgentEvent, { type: "step" }>;

export default function GenerateClient() {
  const q = useSearchParams().get("q")?.trim() ?? "";
  const [steps, setSteps] = useState<StepState[]>([]);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!q) return;
    // In dev StrictMode the effect runs twice; the first request is aborted by cleanup below.
    setSteps([]);
    setGuide(null);
    setError("");
    const ctrl = new AbortController();

    (async () => {
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ query: q }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `Request failed (${res.status})`);
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const ev = JSON.parse(line) as AgentEvent;
            if (ev.type === "step") setSteps((s) => [...s.filter((x) => x.id !== ev.id), ev]);
            else if (ev.type === "guide") setGuide(ev.guide);
            else if (ev.type === "error") setError(ev.message);
          }
        }
      } catch (e: any) {
        if (e?.name !== "AbortError") setError("Couldn't reach the research agent. Check your connection and try again.");
      }
    })();

    return () => ctrl.abort();
  }, [q, attempt]);

  if (!q) {
    return (
      <section className="hero">
        <h1>Generate a guide</h1>
        <SearchBox />
      </section>
    );
  }

  if (guide) return <GuideView guide={guide} shareable={false} />;

  return (
    <section className="hero">
      <h1>Researching “{q}”</h1>
      <p>The agent is reading the provider's developer docs, checking its links and testing the OAuth endpoints. This usually takes 20–45 seconds.</p>
      {error ? (
        <div className="box">
          <p style={{ marginTop: 0 }}>{error}</p>
          <div className="actions">
            <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </div>
          <p className="origin" style={{ marginBottom: 6 }}>Meanwhile, these guides are ready now:</p>
          <div className="row">
            {LIBRARY.map((g) => (
              <Link key={g.slug} href={`/guide/${g.slug}`}>{g.app}</Link>
            ))}
          </div>
        </div>
      ) : (
        <ul className="steps-run">
          {steps.length === 0 && <li><span className="spin" /> Starting agent…</li>}
          {steps.map((s) => (
            <li key={s.id}>
              {s.status === "running" ? <span className="spin" /> : <span className={s.status === "failed" ? "fail" : "pass"}>{s.status === "skipped" ? "–" : "✓"}</span>}
              <span>{s.label}</span>
              {s.detail && <span className="d">{s.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
