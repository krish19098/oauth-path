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

/** Directory filter groups (the raw categories are finer-grained). */
export const GROUPS = ["Productivity", "CRM & Support", "Communication", "Developer Tools", "Commerce & Finance", "Marketing & Social", "Other"] as const;
const GROUP_OF: Record<string, (typeof GROUPS)[number]> = {
  Calendar: "Productivity", Files: "Productivity", Productivity: "Productivity", Docs: "Productivity", Database: "Productivity",
  "Project management": "Productivity", Whiteboard: "Productivity", Forms: "Productivity", Documents: "Productivity", Scheduling: "Productivity",
  CRM: "CRM & Support", Support: "CRM & Support", Recruiting: "CRM & Support", HR: "CRM & Support",
  Email: "Communication", Chat: "Communication", Meetings: "Communication",
  "Dev tools": "Developer Tools", Identity: "Developer Tools", Data: "Developer Tools", Analytics: "Developer Tools",
  Payments: "Commerce & Finance", Accounting: "Commerce & Finance", "E-commerce": "Commerce & Finance",
  Marketing: "Marketing & Social", Social: "Marketing & Social", Advertising: "Marketing & Social", Video: "Marketing & Social", Website: "Marketing & Social", Design: "Marketing & Social",
};
export const groupOf = (category: string) => GROUP_OF[category] ?? "Other";
