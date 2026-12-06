// Batch-generate draft guides with the same agent the UI uses.
// Usage: npm run dev   (in another terminal)
//        node scripts/generate-library.mjs [count]
// Output: drafts/<slug>.json. Drafts need human review before moving to data/guides/.
import { mkdir, readFile, writeFile } from "node:fs/promises";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const count = Number(process.argv[2] || 5);
const apps = (await readFile(new URL("../data/apps-100.txt", import.meta.url), "utf8"))
  .split("\n").map((s) => s.trim()).filter(Boolean).slice(0, count);

await mkdir(new URL("../drafts/", import.meta.url), { recursive: true });

for (const app of apps) {
  process.stdout.write(`${app}… `);
  const res = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: app }),
  });
  let guide = null;
  let error = "";
  for (const line of (await res.text()).split("\n")) {
    if (!line.trim()) continue;
    const ev = JSON.parse(line);
    if (ev.type === "guide") guide = ev.guide;
    if (ev.type === "error") error = ev.message;
  }
  if (!guide) { console.log(`failed: ${error}`); continue; }
  await writeFile(new URL(`../drafts/${guide.slug}.json`, import.meta.url), JSON.stringify(guide, null, 2));
  console.log(`${guide.difficulty} (${guide.sources.length} sources)`);
  await new Promise((r) => setTimeout(r, 4000)); // stay under free-tier rate limits
}
