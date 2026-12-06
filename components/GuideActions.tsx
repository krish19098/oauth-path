"use client";

import { useState } from "react";
import type { Guide } from "@/lib/types";
import { guideToMarkdown } from "@/lib/markdown";
import { encodeGuide } from "@/lib/share";

// Share / export controls. Curated guides share their page URL; generated guides share a self-contained link.
export default function GuideActions({ guide, shareable }: { guide: Guide; shareable: boolean }) {
  const [msg, setMsg] = useState("");

  const flash = (m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(""), 2500);
  };

  const copyLink = async () => {
    const url = shareable
      ? `${location.origin}/guide/${guide.slug}`
      : `${location.origin}/shared#g=${encodeGuide(guide)}`;
    await navigator.clipboard.writeText(url).then(() => flash("Link copied"), () => flash("Copy failed"));
  };

  const downloadMd = () => {
    const blob = new Blob([guideToMarkdown(guide)], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${guide.slug}-oauth-guide.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="actions">
      <button className="btn" onClick={copyLink}>Copy share link</button>
      <button className="btn ghost" onClick={downloadMd}>Download Markdown</button>
      <button className="btn ghost" onClick={() => window.print()}>Print / PDF</button>
      {msg && <span className="note">{msg}</span>}
    </div>
  );
}
