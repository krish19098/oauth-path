"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import GuideView from "@/components/GuideView.tsx";
import { encodeGuide } from "@/lib/share.ts";
import type { AgentEvent, Guide } from "@/lib/types.ts";

type Line = { icon: string; text: string; sub?: string };

// What the user sees while the agent works: four plain steps instead of a raw log.
const PHASES = ["Finding the official docs", "Reading the docs", "Testing the login endpoints", "Writing your guide"];
const TYPICAL_SECONDS = 120;

function toLine(e: AgentEvent): Line | null {
  switch (e.type) {
    case "status": return { icon: "•", text: e.message };
    case "search": return { icon: "🔎", text: `Searching: ${e.query}` };
    case "fetch": return { icon: "📄", text: "Reading", sub: e.url };
    case "probe": return { icon: "🧪", text: `Live check → ${e.probe.status ?? "no response"}`, sub: `${e.probe.url}\n${e.probe.observation}` };
    case "note": return { icon: "💭", text: e.text };
    default: return null;
  }
}

export default function GenerateClient() {
  const initial = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(initial);
  const [lines, setLines] = useState<Line[]>([]);
  const [phase, setPhase] = useState(0);
  const [stats, setStats] = useState({ searches: 0, pages: 0, checks: 0 });
  const [guide, setGuide] = useState<Guide | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const track = (e: AgentEvent) => {
    if (e.type === "search") { setPhase((p) => Math.max(p, 0)); setStats((s) => ({ ...s, searches: s.searches + 1 })); }
    else if (e.type === "fetch") { setPhase((p) => Math.max(p, 1)); setStats((s) => ({ ...s, pages: s.pages + 1 })); }
    else if (e.type === "probe") { setPhase((p) => Math.max(p, 2)); setStats((s) => ({ ...s, checks: s.checks + 1 })); }
    else if (e.type === "status" && e.message.startsWith("Writing")) setPhase(3);
  };

  const run = useCallback(async (query: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLines([]); setGuide(null); setError(""); setShareUrl(""); setRunning(true); setElapsed(0);
    setPhase(0); setStats({ searches: 0, pages: 0, checks: 0 });
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    try {
      const res = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }), signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const parts = buf.split("\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          if (!part.trim()) continue;
          const e = JSON.parse(part) as AgentEvent;
          if (e.type === "guide") {
            // Encode before showing the guide so "Share link" is never empty.
            setShareUrl(`${window.location.origin}/g#${await encodeGuide(e.guide)}`);
            setGuide(e.guide);
          } else if (e.type === "error") setError(e.message);
          else {
            track(e);
            const line = toLine(e);
            if (line) setLines((l) => [...l, line]);
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError((err as Error).message);
    } finally {
      clearInterval(timer);
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    if (initial) run(initial);
    return () => abortRef.current?.abort();
  }, [initial, run]);

  useEffect(() => {
    if (guide) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [guide]);

  const progress = Math.min(95, Math.max(phase * 25 + 5, Math.round((elapsed / TYPICAL_SECONDS) * 100)));
  const left = Math.max(0, TYPICAL_SECONDS - elapsed);
  const summary = [
    stats.pages && `read ${stats.pages} page${stats.pages > 1 ? "s" : ""}`,
    stats.searches && `${stats.searches} search${stats.searches > 1 ? "es" : ""}`,
    stats.checks && `${stats.checks} live check${stats.checks > 1 ? "s" : ""}`,
  ].filter(Boolean).join(" · ");

  return (
    <>
      <section className="hero compact">
        <h1>Get a guide for any app</h1>
        <p className="muted">Type an app name or website. In about 2 minutes you get a simple guide: how hard it is, how long it takes, and what to do.</p>
        <form className="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { history.replaceState(null, "", `/generate?q=${encodeURIComponent(q.trim())}`); run(q.trim()); } }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Pipedrive, xero.com, Strava" aria-label="App name or website" />
          <button type="submit" disabled={running}>{running ? "Working…" : "Get guide"}</button>
        </form>
      </section>

      {running && (
        <section className="progress-card" aria-live="polite">
          <div className="row">
            <b>Researching {q || initial}…</b>
            <span className="muted small">{left > 0 ? `about ${left < 60 ? "less than a minute" : `${Math.ceil(left / 60)} min`} left` : "almost done"}</span>
          </div>
          <div className="bar"><div style={{ width: `${progress}%` }} /></div>
          <ol className="phases">
            {PHASES.map((p, i) => (
              <li key={p} className={i < phase ? "done" : i === phase ? "now" : ""}>
                <span className="dot">{i < phase ? "✓" : i === phase ? "●" : "○"}</span>{p}
              </li>
            ))}
          </ol>
          {summary && <p className="muted small">So far: {summary}</p>}
        </section>
      )}

      {error && <p className="error">{error}</p>}

      {!running && lines.length > 0 && (
        <p className="muted small done-line">
          {guide ? `✓ Done in ${elapsed}s` : `Stopped after ${elapsed}s`}{summary ? ` · ${summary}` : ""}
        </p>
      )}

      {lines.length > 0 && (
        <details className="tech">
          <summary>Show technical details (what the agent did)</summary>
          <ul className="log">
            {lines.map((l, i) => (
              <li key={i}><span className="icon">{l.icon}</span><div>{l.text}{l.sub && <pre className="sub">{l.sub}</pre>}</div></li>
            ))}
          </ul>
        </details>
      )}

      <div ref={resultRef}>{guide && <GuideView guide={guide} shareUrl={shareUrl} />}</div>
    </>
  );
}
