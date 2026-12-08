"use client";
import { useState } from "react";
import Icon from "./Icons.tsx";

/** The link bar from the "Shareable Guide" screen: shows the link and copies it. */
export default function ShareBar({ url, shared }: { url: string; shared?: boolean }) {
  const [copied, setCopied] = useState(false);
  const display = url.length > 70 ? `${url.slice(0, 64)}…` : url;
  return (
    <div className="sharebar">
      <Icon name="link" />
      <span className="sharebar-url" title={url}>{display}</span>
      {shared && <span className="pill green"><Icon name="check" size={14} />Shared guide</span>}
      <button className="btn primary sm" onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        <Icon name="copy" size={15} />{copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
