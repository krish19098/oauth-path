import LZString from "lz-string";
import type { Guide } from "./types";

// Generated guides are shared by encoding them in the URL fragment: no database, nothing
// stored server-side, and the link renders exactly what the sender saw. The fragment never
// reaches the server.

export function encodeGuide(g: Guide): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(g));
}

export function decodeGuide(s: string): Guide | null {
  try {
    const json = LZString.decompressFromEncodedURIComponent(s);
    return json ? (JSON.parse(json) as Guide) : null;
  } catch {
    return null;
  }
}
