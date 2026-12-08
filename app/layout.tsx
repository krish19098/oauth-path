import type { Metadata } from "next";
import Sidebar from "@/components/Sidebar.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: "OAuth Setup Copilot",
  description: "How hard is it to get an OAuth app approved? Time, effort, blockers and what an agent can do for you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <Sidebar />
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
