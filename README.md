# RecallDispatch — Real-Time Safety Recall Intelligence & Assignable Jira A2A 1.0 Agent

> Built for **Atlassian Codegeist 2026**
> - **Main Track**: `Apps for Specialized Industries`
> - **Bonus Categories**: `Best Agents` (`rovo:agentConnector` A2A 1.0 JSON-RPC + SSE streaming) · `Best apps with Teamwork Graph integration` (`graph:connector` ingestion + backend `requestTeamworkGraph()`)
> - **Public Repository**: https://github.com/breakneo/earn-atlassian-codegeist
> - **Production Installation Link**: https://developer.atlassian.com/console/install/540cbb63-6feb-4985-b94c-245c73c0af39?signature=AYABeNStnd7K%2FNrwLuBPIy9KTKIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBt2cUuCWU5xH744HDqMOF1wAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJmB5rSrZ%2BLBKdbbLQIBEIA7e%2BgwPlDqnKWPwYyrU4zZdvrZG34jqLPaNIkIQHvrsCMo7%2B3kQmeUhwtiXRtpxVwqQJxN5zoBrvHv3UUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFet32kIM8SJIuuUrQJkIycAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMJwc64uPoz46CKH6UAgEQgDtGj823Gyix0bqYoOrPd7CAuWgxQhq8nm35I7iTYyzV0nDmKoQXDkqMq3elhkkdO3QwhCa8hBknvrmmWgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAbs2Htz3IuJ2T80Q5TZ6i7QAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzOOwo3dYOroFXGdtQCARCAO7F8xkoZ%2FrBObMHLTunwytZvU4xIq%2F5kPcip9Z2LTVdlb1yC4thnVAs0EqEL3LKkVEt5tEm7vKZiTjnjAgAAAAAMAAAQAAAAAAAAAAAAAAAAAOT68N1XK2gXmruv3vzROq7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ%2BZxD%2BDbE%2BWFwEdvu1HxeGV0mIBq5mMJV6CMPdV1hsExYqEh4gWZ%2BkCUrUL4IvnS0mrsoJSeMbByIu4uGXCq9W%2Fmk%3D&product=jira

---

## What Problem Does RecallDispatch Solve?

Fleet operators, medical transport services, utilities, and industrial maintenance teams rely on Jira to track inspections, dispatch repairs, and close compliance audits—yet authoritative **NHTSA vehicle recalls** and **CPSC equipment safety bulletins** live completely outside Jira. When federal agencies issue urgent **`DO NOT DRIVE` (`parkIt`)** or **`PARK OUTSIDE` (`parkOutSide`)** thermal/fire lockdowns, teams either check government portals manually or discover recalls too late.

**RecallDispatch** eliminates that context gap:
1. **Zero-API-Key Live Regulatory Feeds**: Connects Jira directly to live **NHTSA vPIC VIN Decoder**, **NHTSA Recalls API**, and **CPSC SaferProducts API**, filtering out unrelated consumer/toy false positives from industrial equipment watches.
2. **Deterministic 0–100 Risk Scoring & SHA-256 Evidence Digests**: Computes reproducible risk tiers (`CRITICAL` / `HIGH` / `MODERATE` / `LOW`), SLA windows (`24h Immediate Lockdown`, `72h Priority Service`), and canonical SHA-256 audit hashes—zero external LLM tokens required.
3. **Assignable Remote Rovo Agent over A2A 1.0 SSE (`rovo:agentConnector`)**: Users can invoke **`@RecallDispatch Agent`** inside Rovo Chat or assign/mention it on Jira issues to stream live VIN decoding, lookup traces inside collapsed `<details>` blocks, field checklists, and OEM warranty claim drafts over Forge Invocation Token (FIT)-authenticated A2A 1.0 SSE.
4. **Teamwork Graph Safety Context (`graph:connector`)**: Syncs normalized safety recall documents into Atlassian Teamwork Graph and queries user-assigned work context safely from the Forge backend resolver (`asUser().requestTeamworkGraph()`), avoiding frontend bridge 403 pitfalls.

---

## System Architecture

```mermaid
flowchart LR
  User["Jira Fleet / Safety Engineer"] --> UI["Forge UI Kit 2<br/>Project Command Center & Issue Panel"]
  User --> Rovo["Atlassian Rovo Chat / Jira @Mention<br/>(@RecallDispatch Agent)"]

  UI -->|Resolver + KVS| Forge["Forge Backend (Node 24)<br/>@forge/api + @forge/kvs + @forge/teamwork-graph"]
  Forge -->|asUser().requestJira & TWG| Jira["Jira Cloud & Teamwork Graph"]
  Forge -->|HTTPS Fetch| Feeds["Live Gov APIs<br/>NHTSA vPIC · NHTSA Recalls · CPSC"]

  Rovo -->|A2A 1.0 JSON-RPC + FIT JWT| CF["Cloudflare Worker<br/>recalldispatch-a2a (ES256/RS256 JWKS Verify)"]
  CF -->|SSE Streaming & Playbook| Rovo
  CF -->|HTTPS Fetch| Feeds
```

### Live Verified Screenshots

#### 1. Fleet & Equipment Safety Command Center (`jira:projectPage`)
One-click **Load Demo Fleet & Sync Live Recalls**, live 17-character VIN decode (`1HGCM82633A004352` -> `2003 HONDA Accord`), labeled status Lozenges (`Assets` / `Active Recalls` / `Do-Not-Drive`), consumer-toy noise filtering for industrial assets, and one-click Jira ticket dispatch:

![RecallDispatch Command Center](./docs/images/01-project-command-center.png)

#### 2. Ticket Risk & SHA-256 Audit Panel (`jira:issuePanel`)
On dispatched Jira issues (`DESIGN-8`), RecallDispatch renders real-time Risk Score, mandatory federal flags, official remedy, tamper-evident SHA-256 evidence digest, and `@RecallDispatch Agent` callout:

![RecallDispatch Issue Panel](./docs/images/02-issue-risk-panel.png)

#### 3. Rovo Chat `@RecallDispatch Agent` over A2A 1.0 SSE (`rovo:agentConnector`)
Real-time SSE streaming from `recalldispatch-a2a.breakneo.workers.dev` after cryptographic FIT verification against Atlassian JWKS (`SendStreamingMessage` HTTP 200), returning full NHTSA `24V329000` triage, field checklist, OEM claim draft, and SHA-256 digest:

![RecallDispatch Rovo A2A Streaming](./docs/images/03-rovo-a2a-streaming.png)

---

## Judge Testing Instructions

1. **Install the Production App** using the **Production Installation Link** above on your Jira Cloud site (with Rovo enabled).
2. **Open the Project Command Center**:
   - Navigate to any Jira project sidebar/header apps -> **RecallDispatch**.
   - Click **Load Demo Fleet & Sync Live Recalls**. Within seconds, RecallDispatch loads 5 fleet & substation assets and queries live NHTSA & CPSC government APIs.
3. **Test Live 17-Character VIN Decoding**:
   - Paste `1HGCM82633A004352` (or `5YJYGDEE9RF000001` / `1FTFW1E84RFA00001`) into the VIN box and click **Decode & Scan VIN**.
   - Verify NHTSA vPIC decodes the vehicle year/make/model and automatically matches live NHTSA recalls.
4. **Create a Dispatch Work Item & Inspect the Issue Panel**:
   - Click **Create Jira Ticket** on any recall row to generate a prioritized Jira issue with structured ADF description and SHA-256 evidence digest.
   - Open the newly created ticket -> **Apps / View app actions -> RecallDispatch Risk & Playbook** to view the live risk score, SLA, remedy, and SHA-256 audit hash.
5. **Stream Live Triage via `@RecallDispatch Agent` (A2A 1.0)**:
   - Open **Ask Rovo** (or **Open Rovo Chat**), type `@RecallDispatch Agent` (select **RecallDispatch Agent**), and run:
     `Decode VIN 1FTFW1E84RFA00001 and check Do-Not-Drive alerts`
   - Or assign / `@mention` **RecallDispatch Agent** directly on the created Jira ticket to stream step-by-step lookup traces (`<details>`), triage verdict, OEM claim draft, and SHA-256 digest.

---

## Repository Structure

- `packages/core/` — Zero-dependency canonical domain engine (`demo-data.js`, `providers.js`, `engine.js`, `index.js`) shared between Forge and Cloudflare Worker via `scripts/sync-core.mjs`.
- `apps/forge-app/` — Atlassian Forge manifest (`rovo:agentConnector`, `graph:connector`, `jira:projectPage`, `jira:issuePanel`), backend resolvers (`src/index.js`), and UI Kit 2 React views (`src/frontend/`).
- `apps/remote-agent/` — A2A 1.0 JSON-RPC + SSE remote server (`a2a-handler.js`, `fit-auth.js`, `worker.js`, `node-server.js`, `wrangler.toml`) deployed to `https://recalldispatch-a2a.breakneo.workers.dev`.
- `tests/` — Deterministic unit + A2A wire + FIT cryptographic verification tests (`tests/core-engine.test.js`, `tests/a2a-remote.test.js`) and live government API smoke test (`tests/live-api-smoke.test.js`).
- `docs/` — Submission draft ([DEVPOST_SUBMISSION.md](./docs/DEVPOST_SUBMISSION.md)), English video storyboard ([DEMO_VIDEO_SCRIPT.md](./docs/DEMO_VIDEO_SCRIPT.md)), and verification screenshots ([images/](./docs/images/)).
- `PRIVACY.md` & `TERMS.md` — Public distribution compliance policies for Forge Production Sharing.

---

## Local Verification & Reproducibility

Requires **Node.js >= 22** (zero third-party runtime packages in core & remote worker):

```bash
# 1. Verify core bundle sync across apps/forge-app and apps/remote-agent
npm run sync:core:check

# 2. Run 13 deterministic unit + FIT JWT + A2A 1.0 SSE protocol tests
npm test

# 3. Run live smoke test against NHTSA vPIC, NHTSA Recalls, and CPSC SaferProducts APIs
npm run test:live
```

## License

Released under the [MIT License](./LICENSE).
