"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import GuideView from "@/components/GuideView";
import { decodeGuide } from "@/lib/share";
import type { Guide } from "@/lib/types";

// Renders a generated guide from the URL fragment (#g=...). Nothing is stored server-side.
export default function SharedPage() {
  const [guide, setGuide] = useState<Guide | null | undefined>(undefined);

  useEffect(() => {
    const m = location.hash.match(/g=([^&]+)/);
    setGuide(m ? decodeGuide(m[1]) : null);
  }, []);

  if (guide === undefined) return null;
  if (!guide)
    return (
      <section className="hero">
        <h1>This share link is incomplete</h1>
        <p>The guide data may have been cut off when the link was copied. <Link href="/">Generate it again</Link>.</p>
      </section>
    );
  return <GuideView guide={guide} shareable={false} />;
}
