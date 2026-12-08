"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Icon, { type IconName } from "./Icons.tsx";

const NAV: { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { href: "/", label: "Home", icon: "home", match: (p) => p === "/" },
  { href: "/directory", label: "Directory", icon: "grid", match: (p) => p.startsWith("/directory") || p.startsWith("/guide") },
  { href: "/generate", label: "Add Application", icon: "plus", match: (p) => p.startsWith("/generate") },
  { href: "/my-guides", label: "My Guides", icon: "file", match: (p) => p.startsWith("/my-guides") || p === "/g" },
];

export default function Sidebar() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <div className="sidebar-top">
        <Link href="/" className="brand" onClick={() => setOpen(false)}>
          <span className="brand-mark"><Icon name="logo" size={20} /></span>OAuth Setup Copilot
        </Link>
        <button className="menu-btn" aria-label="Menu" onClick={() => setOpen((o) => !o)}><Icon name="menu" /></button>
      </div>
      <nav>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={n.match(path) ? "active" : ""} onClick={() => setOpen(false)}>
            <Icon name={n.icon} />{n.label}
          </Link>
        ))}
      </nav>
      <p className="sidebar-foot">Guides show what was tested live, what official docs say, and what is still uncertain.</p>
    </aside>
  );
}
