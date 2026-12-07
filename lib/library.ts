import apps from "@/data/apps.json";
import gmail from "@/data/guides/gmail.json";
import slack from "@/data/guides/slack.json";
import github from "@/data/guides/github.json";
import notion from "@/data/guides/notion.json";
import linkedin from "@/data/guides/linkedin.json";
import type { Guide } from "./types.ts";

export interface AppEntry { name: string; website: string; category: string; slug: string }

export const APPS = apps as AppEntry[];
export const GUIDES: Record<string, Guide> = Object.fromEntries(
  ([gmail, slack, github, notion, linkedin] as unknown as Guide[]).map((g) => [g.slug, g]),
);
