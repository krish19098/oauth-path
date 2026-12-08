"use client";
import { useState } from "react";

/** App logo from the site's favicon, with a letter tile if it fails to load. */
export default function AppLogo({ name, website, size = 40 }: { name: string; website: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const domain = website.replace(/^https?:\/\//, "").split("/")[0];
  if (failed || !domain) return <span className="logo-tile" style={{ width: size, height: size, fontSize: size * 0.42 }}>{name[0]}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="logo-img" src={`https://www.google.com/s2/favicons?domain=${domain}&sz=128`} alt="" width={size} height={size} onError={() => setFailed(true)} />
  );
}
