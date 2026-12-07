# OAuth Path

Shows a developer building an AI agent **how hard it will be to get a provider OAuth app ready for production, how long it will take, and what to do next**. It has a small curated library and a live agent that researches any other app on demand.

- **Library:** GitHub (easy), Slack (moderate), LinkedIn (hard), Gmail (very hard). Each one shows a different kind of gate.
- **Live generation:** type any app name or website. The agent searches and reads the provider's docs, link-checks what it cites, writes a structured guide and tests the OAuth endpoints over HTTP.
- **Share:** library guides have permanent URLs. Generated guides get a self-contained link, and every guide can be downloaded as Markdown or printed to PDF.

## Setup

```bash
npm install
cp .env.example .env.local     # add GEMINI_API_KEY (free at https://aistudio.google.com/apikey)
npm run dev                    # http://localhost:3000
```

**Deploy (Vercel):** push this repo to GitHub → import it in Vercel → add `GEMINI_API_KEY` under Environment Variables → deploy. No database is needed.

**Local model (optional):** set `LLM_PROVIDER=ollama` and run Ollama locally (`ollama pull llama3.1:8b`). Add `TAVILY_API_KEY` to give it web search. Without that key, guides are clearly labelled "model knowledge only". Ollama does not work from a deployed site, because Vercel cannot reach your machine.

No model setting is needed. The agent tries `gemini-2.5-flash` → `gemini-2.5-flash-lite` → `gemini-flash-latest` (set `GEMINI_MODEL` to put another model first). Gemini 3.x has no free-tier Google Search grounding, so it is not a default.

## What I learned about the problem

An integration needs a **provider OAuth app** (client ID and secret, redirect URIs, scopes) before any end user can connect. The hard part is rarely the OAuth flow itself. It is the **production gate**, and that gate looks different for every provider:

| Gate type | Example | What it means for the developer |
|---|---|---|
| None | GitHub | Live the same day. Watch for org-level access policies. |
| Policy throttle | Slack | You can go live without review, but unlisted apps get 1 req/min on message history (since May 2025), so Marketplace review is effectively required for agents. |
| Product vetting | LinkedIn | Rich APIs need two reviews, a legal entity, and no published timeline. |
| Scope verification + security audit | Gmail | Restricted scopes need verification plus an annual CASA assessment. Google's estimate is ~6 weeks, with a 100-user cap until then. |

Two findings shaped the product:

1. **"How long?" is two numbers.** Hands-on effort (hours, partly automatable) is different from approval wait (calendar weeks you can't speed up). Every guide shows them separately.
2. **Developers can launch in stages.** Most providers let some users connect before review finishes (test users, your own workspace, a dev tier). The *path to production* view shows who can connect at each stage, so a team can plan a beta while review runs.

## Key decisions

- **Scope: depth over breadth.** Four guides that cover four distinct gate types, plus a live agent, instead of many shallow guides. `scripts/generate-library.mjs` and `data/apps-100.txt` show the route to 100 guides: generate drafts with the same agent, then have a human verify them before they go into `data/guides/`.
- **Evidence labels on every claim.** `Tested` (our own HTTP check passed), `Sourced` (a linked provider page says so), `Inferred` (not confirmed). The normaliser (`lib/normalize.ts`) enforces this: the model cannot label anything "tested", and "sourced" with no valid source reference is downgraded to "inferred".
- **The agent does real work, not just writing.** It reads the docs (Gemini + Google Search + URL context), drops dead or invented links before writing, and probes the authorize, token and discovery endpoints. Endpoint failures are added to "Not verified" automatically.
- **Agent vs you on every step.** Each step is marked Agent / Agent + you / You. Anything that needs the developer's login, legal identity or a submission stays with the developer.
- **One schema for everything.** Curated and generated guides share `lib/types.ts`, so there is one renderer and one Markdown exporter.
- **No database.** A generated guide is compressed into the share link's URL fragment, so nothing is stored server-side and the recipient sees exactly what the sender saw.
- **Never show users a quota error.** Calls fall back across models, retry short rate limits, and skip a rate-limited model for 60s. If no model can search, the agent still writes a guide from model knowledge, labelled as unsourced and with every claim marked Inferred. Repeat lookups within 24h are served from cache. Only if every model is down does the user see a calm "try again" message, with links to the library. Raw errors go to the server logs only.
- **Model choice.** Gemini by default (free tier, built-in search grounding, works on the deployed link). Ollama is an optional local mode for teams that can't send queries to a hosted model.

## Verification

See [VERIFICATION.md](VERIFICATION.md): what was checked against sources, what changed during research, and what could not be verified.

## Limitations

- Only 4 curated guides. Generated guides are drafts: their quality depends on the model and what the search returns.
- No setup was actually performed with a provider (that needs logged-in accounts). "Tested" covers public endpoint checks only.
- The build sandbox had no outbound network access to providers, so endpoint probes and the Gemini path were checked for correctness with a mock model, not run live end to end. **Run one generation after deploying to confirm your key and model.**
- Share links for generated guides are long (the data lives in the URL).
- Free-tier Gemini quotas are small. Fallbacks and caching soften this, but heavy traffic can still exhaust them. Enabling billing on the Gemini project is the real fix for production.
- No per-user rate limiting on `/api/generate`.
- The cache and model cooldowns are in-memory, per server instance.
- Vercel Hobby limits functions to 60s. Slow models can time out.

## Project structure

```
app/                 pages (home, guide/[slug], generate, shared) and API routes (generate, probe)
components/          GuideView, ProbePanel, GuideActions, SearchBox, chips
lib/agent.ts         research → link-check → write → probe pipeline
lib/normalize.ts     coerces model output and enforces evidence rules
lib/probe.ts         HTTP checks (discovery doc, endpoints, cited links) with SSRF guard
data/guides/*.json   curated guides
scripts/             batch draft generation toward the 100-app library
```
