import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "OAuth Path: OAuth app setup & approval guides for agent builders",
  description: "Know how hard it is to get an OAuth app approved, how long it takes, and what to do next.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="brand">
              OAuth<span>Path</span>
            </Link>
            <nav>
              <Link href="/#library">Library</Link>
              <Link href="/#how">How to read a guide</Link>
            </nav>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap foot">
          Guides describe the provider-side OAuth app: the client you register so your users can connect. Provider policies change.
          Check the evidence labels and sources before you commit to a timeline.
        </footer>
      </body>
    </html>
  );
}
