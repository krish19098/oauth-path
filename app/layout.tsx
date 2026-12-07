import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "OAuth Path: OAuth app setup and approval guides",
  description: "How hard is it to get an OAuth app approved? Time, effort, blockers and what an agent can do for you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand">OAuth Path</Link>
          <nav>
            <Link href="/#library">Library</Link>
            <Link href="/generate">Generate a guide</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="foot">Guides show what was verified live, what official docs say, and what is uncertain. Check the sources before you rely on a deadline.</footer>
      </body>
    </html>
  );
}
