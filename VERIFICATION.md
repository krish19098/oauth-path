# Verification log

What was checked, how, and what changed as a result. Date of checks: 2026-12-07.

## Method

1. For each curated guide, I read the provider's current official docs (not blog posts) and cross-checked each decision-relevant claim. Where a summary tool gave an answer that looked off, I read the raw doc source.
2. I ran read-only live probes with the same code the agent uses (`lib/probe.ts`, via `npm run probe`). The results are stored in each guide and shown under **Live checks**.
3. I tested both agent backends against mock model servers. The Gemini mock also checked: retry after a 429, tool schemas without unsupported keywords, thought signatures echoed back, and function results returned with matching IDs. That run made real fetches of Pipedrive's docs and a real probe of Pipedrive's authorize endpoint. For Claude, I used a mock server that replays real event shapes (thinking, web search call and result, probe tool call, submit_guide) and a mock that rejects the first request. Then I used a headless browser to test the UI: streaming timeline, share link round trip, damaged link, and Markdown copy.

## What I learned or corrected

| Topic | What I expected | What the sources say | Effect on guide |
|---|---|---|---|
| GitHub OAuth App tokens | "OAuth App tokens never expire" (common in older guides) | GitHub docs now document **expiring user tokens for OAuth Apps** (8 h access, refresh valid 6 months unused), shipped as an optional feature on GitHub.com. A summarizer reported "expire after 8 hours by default"; the raw doc is versioned, and an "optional features" page exists. | Stated as configurable and listed under *uncertain*; guide tells users to check their app's setting. |
| Slack Marketplace prerequisites | Small install minimum, review in a few weeks | **10+ active workspaces** (active in the past 28 days) before you can submit. Preliminary review up to 10 business days; functional review **up to 10 weeks** for new apps. (A web search summary said "8 weeks", taken from an older guide.) | Used the current docs.slack.dev numbers; total estimate ~2–3 months. |
| Slack non-Marketplace limits | Not on my radar initially | Since **May 29 2025**, new installs of commercially distributed non-Marketplace apps get **1 request/min** on `conversations.history`/`replies` (max 15 objects). Internal apps are exempt. | This is the main reason Slack is rated *moderate*, not *easy*. Added the Events API workaround. |
| Google CASA | "Tier 2 / Tier 3 assessment, 2–6 weeks" | Google's page now describes assurance levels **AL1/AL2**, with **annual revalidation**. It gives **no duration or price**. | Durations and fees moved to *uncertain* as third-party estimates. |
| Google data use for AI | Not expected | Workspace API policy forbids using user data to **train AI/ML models beyond that user's personalized model**. | Added as a warning; this matters directly to agent builders. |
| Google token limits | Knew about the 7-day testing expiry | Also a **100 refresh tokens per account per client** limit; the oldest token is revoked silently. | Added as info gotcha. |
| Notion public integrations | Fixed form fields (privacy policy, terms, support email) | Current docs list only redirect URIs and installation scope. Older tutorials list more fields. Docs confirm **no review is needed** to start OAuth. | Field list marked *uncertain*. |
| Notion authorize endpoint | Expected unknown `client_id` to be rejected | Probe: it **redirects to the install page** anyway, so the redirect step doesn't validate the client. | Recorded as a verified observation. |
| LinkedIn | Expected refresh tokens | Refresh tokens are only for approved Marketing Developer Platform partners. All access tokens last 60 days. Only `openid profile email` and `w_member_social` are open. | Rated *gated*; re-auth reminder added. |
| LinkedIn Company Page | "Required to create an app" | Widely reported, but not on the doc pages I read. | Left in the guide but marked *uncertain*. |

## Live probe results (2026-12-07)

| Provider | URL probed | Result |
|---|---|---|
| Google | `accounts.google.com/.well-known/openid-configuration` | 200; PKCE `plain`/`S256`, device-code grant, **no dynamic client registration** |
| Google | authorize with `client_id=oauthpath-probe`, scope `gmail.readonly` | 302 → `accounts.google.com/signin/oauth/error` (unknown client rejected before login) |
| LinkedIn | `www.linkedin.com/oauth/.well-known/openid-configuration` | 200; scopes `openid, profile, email`; no registration endpoint |
| LinkedIn | authorize with fake client | 200 page: "The passed in client_id is invalid" |
| Notion | `api.notion.com/v1/oauth/authorize` with fake client | 302 → `app.notion.com/install-integration` (not rejected at the redirect step) |
| Slack | `slack.com/oauth/v2/authorize` with fake client | 200, page rendered by JavaScript (no server-side error visible) |
| GitHub | authorize + discovery | **Not run**: the build environment's network blocks github.com. The deployed app can probe it. |

Probe safety checks also verified: `http://` URLs and `169.254.169.254` (cloud metadata) are refused.

## What I could not verify

- **A real model run of the live agent.** The build environment can't store Anthropic or Gemini keys, so both backends were verified against mocks only. First real run: open `/generate?q=Pipedrive` on the deployment.
- **Creating real OAuth apps** on any provider. GitHub OAuth Apps can't be created through the API, and every provider needs a logged-in human. Probes and docs stand in for that.
- **Review durations.** Only Slack publishes upper bounds. Google's durations and fees, and LinkedIn's partner timelines, are estimates or unknown and are labeled so.
