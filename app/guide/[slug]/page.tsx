import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuideView from "@/components/GuideView";
import { LIBRARY, getGuide } from "@/lib/library";
import { DIFFICULTY_LABEL } from "@/lib/markdown";

export function generateStaticParams() {
  return LIBRARY.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = getGuide((await params).slug);
  return g ? { title: `${g.app} OAuth app setup (${DIFFICULTY_LABEL[g.difficulty]}) · OAuth Path`, description: g.oneLiner } : {};
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const g = getGuide((await params).slug);
  if (!g) notFound();
  return <GuideView guide={g} shareable />;
}
