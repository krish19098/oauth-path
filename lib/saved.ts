// "My Guides": generated guides are remembered in this browser only (no accounts, no database).
import type { Difficulty } from "./types.ts";

export interface SavedGuide { app: string; website: string; difficulty: Difficulty; total: string; url: string; savedAt: string }
const KEY = "oauth-copilot:guides";

export function loadSaved(): SavedGuide[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as SavedGuide[]; } catch { return []; }
}

export function saveGuide(g: SavedGuide): void {
  const rest = loadSaved().filter((x) => x.app.toLowerCase() !== g.app.toLowerCase());
  localStorage.setItem(KEY, JSON.stringify([g, ...rest].slice(0, 30)));
}

export function removeSaved(app: string): void {
  localStorage.setItem(KEY, JSON.stringify(loadSaved().filter((x) => x.app !== app)));
}
