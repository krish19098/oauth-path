import { notFound } from "next/navigation";
import GuideView from "@/components/GuideView.tsx";
import { GUIDES } from "@/lib/library.ts";

export function generateStaticParams() {
  return Object.keys(GUIDES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const g = GUIDES[(await params).slug];
  return g ? { title: `${g.app} OAuth app setup guide · OAuth Path`, description: g.summary } : {};
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const guide = GUIDES[(await params).slug];
  if (!guide) notFound();
  return <GuideView guide={guide} />;
}
