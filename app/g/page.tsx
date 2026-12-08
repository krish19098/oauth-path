"use client";
import { useEffect, useState } from "react";
import GuideView from "@/components/GuideView.tsx";
import ShareBar from "@/components/ShareBar.tsx";
import { decodeGuide } from "@/lib/share.ts";
import type { Guide } from "@/lib/types.ts";

/** Shared generated guide: the whole guide lives in the URL fragment. */
export default function SharedGuide() {
  const [guide, setGuide] = useState<Guide | null>(null);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  useEffect(() => {
    const load = () => {
      const data = window.location.hash.slice(1);
      setGuide(null); setError(""); setUrl(window.location.href);
      if (!data) { setError("This link has no guide in it."); return; }
      decodeGuide<Guide>(data).then(setGuide, () => setError("This guide link is damaged or incomplete. Ask for the link again."));
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);
  if (error) return <p className="error">{error}</p>;
  if (!guide) return <p className="muted">Opening guide…</p>;
  return (
    <>
      <ShareBar url={url} shared />
      <GuideView guide={guide} shareUrl={url} />
    </>
  );
}
