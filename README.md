# OAuth Setup Copilot

**How long until your users can click "Connect"?**

When an AI agent or SaaS product connects users' Gmail, Slack or GitHub accounts, the developer first registers an OAuth app with each provider, and sometimes waits weeks for review. OAuth Setup Copilot tells a developer, for any app:

- **how hard it is** (easy, moderate, hard or gated) and why
- **how long it takes**: hands-on time, approval wait, and total
- **the steps**, each marked *agent can do*, *you*, or *waiting on provider*
- **the blockers and nuances** (scope tiers, user caps, rate limits, token expiry), each with *what to do if it blocks you*
- **the evidence**: which claims were checked live, which come from official docs, and which are uncertain

There are 5 hand-checked guides (Gmail, Slack, GitHub, Notion, LinkedIn), a library of 100 apps, and **live generation**: type any app name or website and an agent researches it in 2–4 minutes and writes a shareable guide.

Pages:

| Page | What it does |
|---|---|
| `/` Home | Search any app or website; popular guides; the three pieces of OAuth explained |
| `/directory` | The 100-app library with search and category filters. Curated apps open their guide; the rest start live generation |
| `/guide/[slug]` | A guide in five tabs: Overview (difficulty, setup time, approval, waiting time, biggest risk, who does what), Setup Steps (step list with responsibility per step), Approval & Policies (scopes and review impact), Evidence (claim-by-claim confidence, sources, live checks), Troubleshooting (blockers and what to do) |
| `/generate` Add Application | App name plus an optional documentation URL; the "What happens next?" checklist shows live progress, then the guide appears with its share link |
| `/g#…` Shared guide | Opens a shared guide from the link alone |
| `/my-guides` | Guides you generated, kept in this browser (localStorage) as share links |

## Run it

```bash
npm install
```

```bash
cp .env.example .env.local   # then add a model key (see below)
```

```bash
npm run dev
```

Open http://localhost:3000. Curated guides work without any key. Live generation needs **one** model key:

| Option | Keys | Cost | Notes |
|---|---|---|---|
| **Gemini (free)** | `GEMINI_API_KEY` from [aistudio.google.com/apikey](https://aistudio.google.com/apikey), plus optional `TAVILY_API_KEY` from [app.tavily.com](https://app.tavily.com) | Free tier, no card | Search via Tavily (1,000 free searches/month). Without Tavily, the agent navigates from docs URLs it knows. Free-tier rate limits apply. |
| **Claude** | `ANTHROPIC_API_KEY` | ~$0.30–$1 per guide | Best research quality; uses Anthropic-hosted web search and fetch. Used whenever this key is set. |

**Deploy (Vercel):** import the repository, add the key(s) above as environment variables, and deploy. The generate route sets `maxDuration = 300`, which Vercel's Fluid compute allows on all plans. Optional: `GEMINI_MODEL` (default `gemini-flash-latest`), `ANTHROPIC_MODEL` (default `claude-opus-5-5`).

**Re-run the live checks** for curated guides (writes results into `data/guides/*.json`):

```bash
npm run probe
```

## How it works

```
Browser ──POST /api/generate──► runAgent()  (lib/agent.ts)
   ▲        NDJSON events          │  Claude (lib/agent.ts) or Gemini (lib/gemini.ts) + tools:
   │  search / fetch / probe /      │   • web_search, web_fetch  (Anthropic-hosted for Claude;
   │  thinking notes / guide        │     Tavily + our page reader for Gemini)
   └────────────────────────────────┘   • probe_oauth_endpoint   (ours, lib/probe.ts)
                                        • submit_guide           (JSON schema)
```

1. The agent searches the provider's developer docs, reads 3–5 official pages, and runs 2–4 **live probes**: the OIDC/OAuth discovery document, and the authorize endpoint with a fake `client_id` (to see whether it's live and how it rejects an unknown client).
2. It finishes by calling `submit_guide`. The schema forces every guide into the same shape, and each claim carries a confidence label.
3. The server attaches **ground truth it recorded itself**: the probe results and the list of URLs the agent actually opened. A cited source the agent never opened is flagged "(not opened during this run)".
4. The page shows plain-language progress (the raw agent activity sits behind "Technical details"), then renders the guide. **Copy link** packs the whole guide into the URL fragment, so a shared link works without a database. **Copy text** (Markdown) and **Download** let you paste the guide into a ticket, a doc, or another agent's prompt.

Code map: `lib/agent.ts` (prompt, schema, Claude loop), `lib/gemini.ts` (Gemini loop), `lib/probe.ts` (safe HTTP checks), `lib/types.ts` (guide shape), `components/GuideView.tsx` (renders any guide as tabs), `app/` (the pages above), `lib/saved.ts` (My Guides), `data/guides/` (curated guides), `data/apps.json` (the 100-app library).

## Key decisions

- **Decisions before instructions.** The first screen answers "is this an hour or a quarter?": difficulty, time split into hands-on vs. waiting, and approval level. Click-by-click steps come after, because most developers are deciding *whether and when*, not just *how*.
- **Who does what.** Every step is owned by the agent, the developer, or the provider. An agent can draft the privacy-policy section, scope justifications, demo-video script, app manifest, and the OAuth code. Only the developer can own accounts, verify domains, pay assessors, and submit. This is the assignment's "what an agent can do for me" question, answered step by step.
- **Evidence is a first-class part of the guide.** There are three labels (verified live, documented in official docs, uncertain) and a separate "Not verified" list. Probes are run by our server rather than described by the model, so "verified" can't be invented.
- **Read-only agent.** The agent never creates accounts or registers apps. Doing that needs the developer's identity, terms acceptance, and often payment. The probes give real "tested" signal without side effects at the provider: GET only, https only, public IPs only (SSRF guard), redirects not followed.
- **5 curated guides chosen for range, not volume.** One per difficulty pattern: GitHub (self-serve), Notion (self-serve with a page-level access nuance), Slack (self-serve but rate-limited until Marketplace review), Gmail (mandatory verification plus a paid annual security assessment), LinkedIn (partner-gated). The other 95 library entries generate on demand. Pre-generating 95 unchecked guides would look complete while hiding unverified claims.
- **Claude Opus 5.5** with adaptive thinking at medium effort: good research quality while staying within about 3 minutes. Server-side refusal fallback is on. If the API rejects that request shape (for example, with a different `ANTHROPIC_MODEL`), the agent retries once in a plainer compatible mode.
- **Two model backends, one guide.** Claude is the best researcher, but the Anthropic API bills in USD only, which blocks many developers whose cards cannot pay in USD. Gemini's free tier makes the live demo free to run. Gemini's hosted Google Search isn't free on current models, so on that path the model only calls functions, and search, page reading and probes run on our server. Both backends share the prompt, schema, evidence rules and server-side ground truth.
- **The agent loop is ours (Messages API), not a hosted agent**, because it runs inside a single streaming web request and needs our own tool (the probe) executed on our server.

## Limitations

- **Live generation was only tested end to end against mock Claude and mock Gemini servers**, because the build environment can't hold either key. Real page fetches and probes ran during those tests. The loop, streaming, probes, source cross-checks, compatible-mode retry, and the share/Markdown flows are verified. A real model run should be checked on first deploy. See [VERIFICATION.md](VERIFICATION.md).
- **No real OAuth apps were created or submitted for review.** Every guide's "tested" signal comes from read-only probes plus official docs.
- **Review times are mostly estimates.** Providers rarely publish them; guides say so in "uncertain".
- **Generated guides are not stored.** They live in the link you copy. Very long guides make long URLs (typically 4–8 KB, which modern browsers handle).
- **Cost:** free on the Gemini free tier (subject to its rate limits). With Claude, expect roughly $0.30–$1 per guide at Opus 5.5 prices. There is no rate limiting or caching per app yet; add both before a public launch.
- Guides go stale. Each one shows its check date, and `npm run probe` refreshes curated probes.
