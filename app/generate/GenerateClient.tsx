"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import GuideView from "@/components/GuideView.tsx";
import Icon from "@/components/Icons.tsx";
import ShareBar from "@/components/ShareBar.tsx";
import { saveGuide } from "@/lib/saved.ts";
import { encodeGuide } from "@/lib/share.ts";
import type { AgentEvent, Guide } from "@/lib/types.ts";

type Line = { icon: string; text: string; sub?: string };

// "What happens next?" doubles as live progress: each item turns green as the agent reaches it.
const PHASES = ["Find the official developer docs", "Read the OAuth setup and review rules", "Test the login endpoints live", "Write your step-by-step guide"];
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

/** Which phase an event proves the agent has reached (-1: no change). */
function phaseOf(e: AgentEvent): number {
  if (e.type === "search") return 0;
  if (e.type === "fetch") return 1;
  if (e.type === "probe") return 2;
  if (e.type === "status" && e.message.startsWith("Writing")) return 3;
  return -1;
}

export default function GenerateClient() {
  const params = useSearchParams();
  const initial = params.get("q") ?? "";
  const [q, setQ] = useState(initial);
  const [docs, setDocs] = useState(params.get("docs") ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [phase, setPhase] = useState(-1);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const run = useCallback(async (query: string, docsUrl: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLines([]); setGuide(null); setError(""); setShareUrl(""); setRunning(true); setElapsed(0); setPhase(0);
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query, docsUrl: docsUrl || undefined }),
        signal: ctrl.signal,
      });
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
            // Encode before showing the guide so "Share" is never empty.
            const url = `${window.location.origin}/g#${await encodeGuide(e.guide)}`;
            saveGuide({ app: e.guide.app, website: e.guide.website, difficulty: e.guide.difficulty, total: e.guide.time.total, url, savedAt: new Date().toISOString() });
            setShareUrl(url);
            setGuide(e.guide);
            setPhase(PHASES.length);
          } else if (e.type === "error") setError(e.message);
          else {
            const p = phaseOf(e);
            if (p >= 0) setPhase((cur) => Math.max(cur, p));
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

  // Auto-start once for links like /generate?q=Pipedrive. Later submits update the URL with
  // replaceState, which changes the search params; reading them from a ref avoids a second run.
  const startRef = useRef({ q: initial, docs: params.get("docs") ?? "" });
  useEffect(() => {
    if (startRef.current.q) run(startRef.current.q, startRef.current.docs);
    return () => abortRef.current?.abort();
  }, [run]);

  useEffect(() => {
    if (guide) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [guide]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = q.trim();
    if (!name || running) return;
    const d = docs.trim();
    history.replaceState(null, "", `/generate?q=${encodeURIComponent(name)}${d ? `&docs=${encodeURIComponent(d)}` : ""}`);
    run(name, d);
  };
  const progress = guide ? 100 : Math.min(95, Math.max(phase * 25 + 5, Math.round((elapsed / TYPICAL_SECONDS) * 100)));
  const left = Math.max(0, TYPICAL_SECONDS - elapsed);

  return (
    <>
      <header className="page-head">
        <h1>Add a new application</h1>
        <p className="muted">Not in the directory? Our AI agent reads the provider&apos;s official docs, tests its login endpoints, and writes a guide you can share. It takes about 2 minutes.</p>
      </header>

      <div className="add-layout">
        <form className="card form" onSubmit={submit}>
          <label>Application name
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Pipedrive, xero.com, Strava" required disabled={running} />
          </label>
          <label><span>Documentation URL <span className="muted small" style={{ fontWeight: 400 }}>(optional)</span></span>
            <input value={docs} onChange={(e) => setDocs(e.target.value)} type="url" pattern="https://.*" placeholder="https://developers.example.com/oauth" disabled={running} />
          </label>
          <div className="actions">
            <button type="submit" className="primary" disabled={running || !q.trim()}><Icon name="sparkle" size={16} />{running ? "Researching…" : "Generate guide"}</button>
          </div>
        </form>

        <aside className="card next" aria-live="polite">
          <h3><Icon name="info" size={18} />{running ? `Researching ${q}…` : guide ? `Guide ready in ${elapsed}s` : "What happens next?"}</h3>
          <ol>
            {PHASES.map((p, i) => (
              <li key={p} className={i < phase ? "done" : i === phase && running ? "now" : ""}>
                <span className="dot"><Icon name="check" size={13} /></span>{p}
              </li>
            ))}
          </ol>
          {(running || guide) && (
            <>
              <div className="bar"><div style={{ width: `${progress}%` }} /></div>
              {running && <p className="muted small">{left > 0 ? `About ${left < 60 ? "less than a minute" : `${Math.ceil(left / 60)} min`} left` : "Almost done"}</p>}
            </>
          )}
        </aside>
      </div>

      {error && <p className="error">{error}</p>}

      {lines.length > 0 && (
        <details className="tech">
          <summary>Technical details (what the agent did)</summary>
          <ul className="log">
            {lines.map((l, i) => (
              <li key={i}><span className="icon">{l.icon}</span><div>{l.text}{l.sub && <pre className="sub">{l.sub}</pre>}</div></li>
            ))}
          </ul>
        </details>
      )}

      <div ref={resultRef} className="section">
        {guide && (
          <>
            <ShareBar url={shareUrl} />
            <GuideView guide={guide} shareUrl={shareUrl} />
          </>
        )}
      </div>
    </>
  );
}
