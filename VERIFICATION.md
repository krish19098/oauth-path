# Verification log

Checked 2026-12-06/07 against the provider documentation linked in each guide.

## Confirmed against sources

| Claim | Guide | Source |
|---|---|---|
| Unlisted commercial Slack apps created after 29 May 2025: conversations.history/replies limited to 1 req/min, 15 objects | Slack | Slack changelog + rate-limit docs |
| Slack Marketplace rejects data-export apps and MCP-only apps | Slack | Marketplace submission guidelines |
| Publishing a Slack Marketplace app locks its configuration and scopes | Slack | Marketplace review guide |
| Gmail scope classes: only `gmail.send` is sensitive; readonly, modify, compose, insert, metadata and settings are restricted | Gmail | Gmail API scopes page |
| Google review estimates: brand 2–3 business days, sensitive 10 business days, restricted 6 weeks, "not guaranteed" | Gmail | OAuth verification FAQ |
| Testing mode: 100 test users, authorizations expire after 7 days; 100-user lifetime cap for unverified sensitive/restricted apps | Gmail | Manage App Audience |
| CASA annual assessment required for restricted data stored on or passing through servers | Gmail | Restricted scope verification, Security Assessment |
| LinkedIn Community Management API: legal organizations only, must be the only product on the app, cannot re-apply with a rejected app | LinkedIn | App review page, partner support guide |
| GitHub Apps not subject to org OAuth app policies; OAuth app rate limits don't scale | GitHub | About GitHub Apps and OAuth apps |

## What changed during research

- **Slack's difficulty went up.** Marketplace listing started out as an optional discovery channel. The May 2025 rate-limit policy makes it effectively required for agents that read message history, and the guide now leads with that.
- **Gmail's scope advice became the first step.** Seeing that every read, draft or modify scope is restricted made "can you live with `gmail.send` only?" the single biggest timeline lever (days instead of 6+ weeks), so it is now step 1.
- **Timelines are left blank rather than guessed.** Slack Marketplace and LinkedIn publish no review times. The guides say "not published" and mark any estimate as inferred.

## Could not verify

- Actual review durations beyond Google's published estimates. One developer report (Nov 2026) describes months of delay waiting for CASA instructions. It is cited as an anecdote, not a norm.
- CASA assessment cost and tier assignment.
- LinkedIn's Page-admin verification step and its exact current list of self-serve products.
- Slack's current minimum-install rule for Marketplace submission.
- **Live endpoint probes:** the build environment blocked outbound requests to providers. Probes run on the deployed site ("Run live check" on each guide).

## How the agent's honesty is enforced (tested with a mock model)

A mock model returned deliberately bad output. Results:

- Owner `"robot"` was changed to `"together"`.
- A step the model labelled `"tested"` was downgraded to `"inferred"`. Only our own probes can produce "tested".
- `"sourced"` with an empty or out-of-range source list was downgraded to `"inferred"`.
- A non-https docs URL was dropped.
- Failed endpoint probes were added to "Not verified" automatically.
- The probe API rejected `http://localhost` and a cloud-metadata IP (SSRF guard).
