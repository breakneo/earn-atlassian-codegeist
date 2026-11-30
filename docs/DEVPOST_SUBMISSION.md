# Devpost Submission Copy & Proof of Work — RecallDispatch

> Use this verified English copy to complete and submit the **Codegeist 2026** Devpost entry once the <5-minute English YouTube video is uploaded.

## 1. Core Submission Fields

- **Project Name**: `RecallDispatch`
- **Elevator Pitch / Tagline** *(133 chars, limit 200)*:
  `Real-time NHTSA & CPSC recall triage in Jira with deterministic risk scoring, SHA-256 audit trails, and an A2A 1.0 Rovo remote agent.`
- **Main Category / Track**: `Apps for Specialized Industries`
- **Bonus Prize Eligibility**:
  - `Best Agents - Rovo/Assignable agents` (`rovo:agentConnector` A2A 1.0 SSE)
  - `Best apps with Teamwork Graph integration` (`graph:connector` + `asUser().requestTeamworkGraph()`)
- **Built With Tags**:
  `atlassian-forge`, `atlassian-rovo`, `jira`, `a2a-protocol`, `teamwork-graph`, `cloudflare-workers`, `nodejs`, `react`
- **Public GitHub Repository URL**:
  `https://github.com/breakneo/earn-atlassian-codegeist`
- **Production Installation Link**:
  `https://developer.atlassian.com/console/install/540cbb63-6feb-4985-b94c-245c73c0af39?signature=AYABeNStnd7K%2FNrwLuBPIy9KTKIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBt2cUuCWU5xH744HDqMOF1wAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJmB5rSrZ%2BLBKdbbLQIBEIA7e%2BgwPlDqnKWPwYyrU4zZdvrZG34jqLPaNIkIQHvrsCMo7%2B3kQmeUhwtiXRtpxVwqQJxN5zoBrvHv3UUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFet32kIM8SJIuuUrQJkIycAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMJwc64uPoz46CKH6UAgEQgDtGj823Gyix0bqYoOrPd7CAuWgxQhq8nm35I7iTYyzV0nDmKoQXDkqMq3elhkkdO3QwhCa8hBknvrmmWgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAbs2Htz3IuJ2T80Q5TZ6i7QAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzOOwo3dYOroFXGdtQCARCAO7F8xkoZ%2FrBObMHLTunwytZvU4xIq%2F5kPcip9Z2LTVdlb1yC4thnVAs0EqEL3LKkVEt5tEm7vKZiTjnjAgAAAAAMAAAQAAAAAAAAAAAAAAAAAOT68N1XK2gXmruv3vzROq7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ%2BZxD%2BDbE%2BWFwEdvu1HxeGV0mIBq5mMJV6CMPdV1hsExYqEh4gWZ%2BkCUrUL4IvnS0mrsoJSeMbByIu4uGXCq9W%2Fmk%3D&product=jira`
- **Forge App ID**:
  `540cbb63-6feb-4985-b94c-245c73c0af39`
- **A2A Remote Endpoint**:
  `https://recalldispatch-a2a.breakneo.workers.dev`
- **YouTube Demo Video Link** *(Required before final Submit)*:
  `[Owner to paste <5 min public/unlisted English YouTube URL after recording docs/DEMO_VIDEO_SCRIPT.md]`

---

## 2. Project Story (Markdown for Devpost Description)

### Inspiration
Fleet operators, medical clinics, utility depots, and logistics centers manage maintenance and compliance inside Jira—yet authoritative federal safety recalls (**NHTSA** vehicle recalls and **CPSC** industrial/lithium equipment bulletins) sit outside their workflow. Missing a single **`DO NOT DRIVE` (`parkIt`)** or **`PARK OUTSIDE` (`parkOutSide`)** alert can trigger thermal fires, catastrophic crashes, or regulatory penalties. We built **RecallDispatch** to turn live government recall feeds directly into prioritized, auditable Jira work items and an assignable A2A 1.0 remote agent.

### What it does
- **Real-Time Fleet & Equipment Command Center (`jira:projectPage`)**: One-click demo fleet seeding plus live zero-key integration with **NHTSA vPIC VIN Decoder**, **NHTSA Recalls API**, and **CPSC SaferProducts API**. Users can decode any 17-character VIN on the fly (`1HGCM82633A004352` -> `2003 HONDA Accord`), scan active recalls, filter consumer toy noise away from industrial assets, and dispatch Jira tickets in one click.
- **Deterministic 0–100 Risk Scoring & SHA-256 Audit Digests**: Scores recalls deterministically by `parkIt`, `parkOutSide`, `overTheAirUpdate`, critical subsystem, and asset criticality—producing reproducible SLAs (`24h Immediate Lockdown`, `72h Priority Service`) and canonical SHA-256 digests with zero external LLM cost.
- **Ticket Risk & Playbook Issue Panel (`jira:issuePanel`)**: Automatically analyzes Jira ticket summaries/descriptions for VINs, models, campaigns, or equipment keywords, enriches context using backend-only **Teamwork Graph** (`asUser().requestTeamworkGraph()`), and surfaces remedies and evidence digests inline.
- **Assignable A2A 1.0 Rovo Agent (`rovo:agentConnector`)**: Users mention `@RecallDispatch Agent` in Rovo Chat or assign tickets directly. Jira calls our stateless Cloudflare Worker over **A2A 1.0 JSON-RPC + SSE streaming** (`SendStreamingMessage` & polling `SendMessage`), cryptographically verified via Atlassian's JWKS Forge Invocation Tokens (`ES256` & `RS256`).

### How we built it
1. **Shared Zero-Dependency Core Engine (`packages/core/`)**: Pure JavaScript ESM engine bundled identically into both Forge Node 24 (`apps/forge-app`) and Cloudflare Workers (`apps/remote-agent`) via `scripts/sync-core.mjs`.
2. **Atlassian Forge App (`apps/forge-app/`)**: Built on `nodejs24.x` runtime with UI Kit 2 (`@forge/react`), tenant-scoped persistence (`@forge/kvs`), `graph:connector` document ingestion (`atlassian:document`), and backend `requestTeamworkGraph()`.
3. **A2A 1.0 Streaming Remote Agent (`apps/remote-agent/`)**: Implements strict A2A 1.0 protobuf-JSON events (`task`, `artifactUpdate`, `statusUpdate` without deprecated A2A 0.3 `final` flags), Atlassian-safe collapsed `<details>` traces (never `<details open>`), and live NHTSA/CPSC orchestration.

### Challenges we ran into
- **ESM/CJS Bundler Interop on Forge Node 24**: Setting `"type": "module"` caused Webpack to treat `@forge/resolver` as a namespace object at runtime; switching to CJS interop unwrapping fixed resolver startup immediately.
- **Localized Jira Issue Types**: Hardcoding `"Task"` fails on localized Jira Cloud sites; we added dynamic project issue-type resolution via `/rest/api/3/project/{key}`.
- **Strict A2A 1.0 SSE Wire Schema**: Testing live against Rovo Chat caught that including the legacy `final` boolean on `statusUpdate` triggers a generic client error; aligning strictly to A2A 1.0 wire structs unlocked smooth end-to-end SSE streaming.
- **Real-World CPSC Keyword Noise**: Searching CPSC by `"lithium"` or `"battery"` returns consumer toys alongside power packs; we added a deterministic consumer/toy exclusion filter for industrial assets.

### Accomplishments that we're proud of
- Live end-to-end verification on Atlassian's Rovo-enabled Jira Cloud site (`jira:projectPage`, `jira:issuePanel`, and real FIT-authenticated `@RecallDispatch Agent` A2A 1.0 SSE streaming).
- Zero external API keys or paid LLM dependencies—every alert, risk score, and SHA-256 digest is deterministic and backed by live federal APIs.
- Full test coverage: 13/13 unit + FIT/A2A wire tests plus live NHTSA/CPSC API smoke tests passing with exit code 0.

### What we learned
- Always verify live browser behavior against real Forge logs (`forge logs`) and Cloudflare `wrangler tail`—live testing surfaced both CJS/ESM bundler nuances and strict A2A 1.0 SSE protobuf-JSON differences that synthetic mocks alone miss.
- Keep `requestTeamworkGraph()` strictly on the Forge backend (`asUser()`) rather than frontend bridges.

### What's next for RecallDispatch
- Expand regulatory feeds to European Safety Gate (RAPEX) and FAA Airworthiness Directives for multi-region aviation/fleet coverage.
- Add automated Jira Automation triggers when new federal `parkIt` recalls drop overnight.

---

## 3. Verification Status Snapshot (Pre-Submit)
- **Devpost Draft `#1327516`**:
  - **Progress**: `DRAFT` · **`3/5 steps done`** (`Manage team` ✓, `Project overview` ✓, `Project details` ✓).
  - **Project Overview (`project-overview/edit`)**: Saved — `RecallDispatch` + 133-char Elevator pitch.
  - **Project Details (`project_details/edit`)**: Saved — Story Markdown, 8 `Built with` tags (`atlassian-forge`, `atlassian-rovo`, `jira`, `a2a-protocol`, `teamwork-graph`, `cloudflare-workers`, `node.js`, `react`), 2 `"Try it out"` links (`https://github.com/breakneo/earn-atlassian-codegeist` + `https://recalldispatch-a2a.breakneo.workers.dev/healthz`), **5 `3:2` (`1500x1000`) pure-English Image Gallery screenshots with English captions**, and **live public YouTube Demo Video URL (`https://youtu.be/N_jQMazSH_0`)**.
  - **Additional Info (`additional-info/edit`)**: Saved all technical/project fields (`Start date: 2026-11-30`, `New`, full Production Installation Link, App ID `540cbb63-6feb-4985-b94c-245c73c0af39`, Main Technology Requirement, Track `Apps for Specialized Industries` + rationale, Bonus Prize `Best Agents - Rovo/Assignable agents`, Judge Testing Instructions, Forge feedback, and AI tools disclosure).
  - **Draft URLs**:
    - Overview: `https://devpost.com/submit-to/31572-codegeist-2026-build-with-context-ship-with-confidence/manage/submissions/1327516-recalldispatch/project-overview/edit`
    - Details: `https://devpost.com/submit-to/31572-codegeist-2026-build-with-context-ship-with-confidence/manage/submissions/1327516-recalldispatch/project_details/edit`
    - Additional Info: `https://devpost.com/submit-to/31572-codegeist-2026-build-with-context-ship-with-confidence/manage/submissions/1327516-recalldispatch/additional-info/edit`
- **Demo Video (Published Public on YouTube)**: `https://youtu.be/N_jQMazSH_0` (`HTTP 200` oEmbed verified; `191.05s` / `03:11`, 1920x1080 30fps H.264/AAC, `13.62 MB`, title: `RecallDispatch — Real-Time NHTSA/CPSC Recall Intelligence & Assignable Jira A2A 1.0 Agent`)
- **Public GitHub Repo**: `https://github.com/breakneo/earn-atlassian-codegeist` (`HTTP/2 200` verified)
- **Production Installation Link**: Placed in `README.md` and saved cleanly inside Devpost `Additional info -> * Provide a URL to an installation link` (`1,090` chars, no truncation on `additional-info/edit`)
- **A2A 1.0 Remote Endpoint**: `https://recalldispatch-a2a.breakneo.workers.dev/healthz` (`HTTP/2 200`, `protocol: a2a-1.0`, `streaming: true`, `configured: true`)
- **Automated Verification**: `node scripts/sync-core.mjs --check && npm test` (13/13 pass, exit code `0`) and `npm run test:live` (1/1 live NHTSA vPIC / NHTSA Recalls / CPSC SaferProducts API pass)
- **Remaining Final Owner Step (1 Minute, Before `2026-12-22 12:00 PST` / Beijing `2026-12-23 04:00`)**:
  1. On `Additional info` (`additional-info/edit`), pick `* Submitter Type`, `* Submitter Country of Residence`, 2 Forge survey ratings, and tick the 3 legal eligibility checkboxes -> `Save & continue`.
  2. On `Submit project`, tick Official Rules & Devpost Terms of Service and click `Submit project`. (Optional: also upload `out/devpost-media/00-thumbnail-cover-3x2.png` on `Project overview -> Thumbnail` if not auto-inherited from Gallery #1.)

### 3B. Additional Info Copy (Verified Saved in Draft `#1327516`)
- **Canada Province / Organization Name / Project Start Date / New vs Existing**: `N/A` / `N/A` / `2026-11-30` / `New`
- **App ID**: `540cbb63-6feb-4985-b94c-245c73c0af39`
- **Category**: `Apps for Specialized Industries`
- **Bonus Prize**: `Best Agents - Rovo/Assignable agents`
- **Main Technology Requirement**:
  RecallDispatch is built on Atlassian Forge (`nodejs24.x` runtime, UI Kit 2 `@forge/react`, and tenant-scoped storage `@forge/kvs`) and integrates directly with Jira Cloud (`jira:projectPage` & `jira:issuePanel`, dynamic localized issue-type lookup), Atlassian Rovo (`rovo:agentConnector` assignable streaming remote agent on Cloudflare Workers verifying Atlassian JWKS FIT `ES256`/`RS256` tokens), and Teamwork Graph (`graph:connector` `atlassian:document` ingestion + backend-only `asUser().requestTeamworkGraph()` queries).
- **Testing Instructions**:
  Zero external API keys or credentials required; all live NHTSA vPIC (`1HGCM82633A004352` / `1FTFW1E84RFA00001`), NHTSA Recalls, and CPSC SaferProducts APIs run out of the box. Install via Production Installation Link onto a Jira Cloud site (with Rovo enabled for agent tests) -> Project sidebar `RecallDispatch` -> `Load Demo Fleet & Sync Live Recalls` -> `Create Jira Ticket` -> Open issue -> `RecallDispatch Risk & Playbook` -> Rovo Chat `@RecallDispatch Agent Decode VIN 1FTFW1E84RFA00001 and check Do-Not-Drive alerts`.

---

## 4. Superteam Earn Proof of Work Asset (Per Owner MEMORY.md)
- **Project Title**: `RecallDispatch — Real-Time NHTSA/CPSC Safety Recall Intelligence & Assignable Jira A2A 1.0 Agent`
- **Description (178 chars, <=180 limit)**:
  `Built RecallDispatch for Codegeist 2026: Atlassian Forge Jira app + A2A 1.0 SSE Rovo Agent on Cloudflare Workers uniting live NHTSA/CPSC recalls, SLA scoring, and SHA-256 audits.`
- **Skills**: `Full-Stack Development`, `AI / Agents`, `API Integration`
- **Sub Skills**: `Atlassian Forge`, `A2A 1.0 Protocol`, `Cloudflare Workers`, `Jira UI Kit 2`, `Teamwork Graph`
- **Link**: `https://github.com/breakneo/earn-atlassian-codegeist`
