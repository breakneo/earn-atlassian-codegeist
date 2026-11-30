# RecallDispatch — <4-Minute English Demo Video Script (Codegeist 2026)

Target Duration: **3:30** (strictly under the Devpost 5:00 ceiling)  
Required Language: **English** (UI + Narration + Captions)

## Pre-Recording 30-Second Checklist
1. Open the Chrome `Orca-Agent` demo site (`https://one-atlas-cngh.atlassian.net`) and temporarily switch your Atlassian Account language preference to **English (US)** so Jira navigation and sidebars appear in clean English.
2. Temporarily disable any Chinese browser translation extensions (e.g., Immersive Translate) and hide Chrome's bookmark bar (`Cmd+Shift+B`) for a crisp, distraction-free full-screen Jira frame.
3. Open a fresh `DESIGN` project tab on **RecallDispatch** (`jira:projectPage`) and keep `https://recalldispatch-a2a.breakneo.workers.dev/healthz` or terminal `npm test` ready if you want a 5-second architecture flash.

---

## Scene-by-Scene Storyboard & Voiceover

### 0:00 – 0:35 | Hook & Industry Problem
- **Visual**: Show slide/title card or live Jira Project header -> transition cleanly into the **RecallDispatch — Fleet & Equipment Safety Command Center** screen.
- **Voiceover**:
  > "Every week, NHTSA and CPSC publish urgent safety recalls—including mandatory *Do-Not-Drive* and *Park-Outside* lithium battery warnings. Yet fleet and industrial maintenance teams run inside Jira, completely disconnected from live regulatory feeds. Meet **RecallDispatch**—real-time recall intelligence and an assignable A2A 1.0 remote agent natively integrated into Jira and Rovo."

### 0:35 – 1:25 | Scene 1: Live Regulatory Sync & Real-Time 17-Char VIN Decode
- **Visual**: Click **Load Demo Fleet & Sync Live Recalls**. Highlight the **Assets**, **Active Recalls**, and **Do-Not-Drive** Lozenges updating live, plus the ranked 0–100 risk table (showing real lithium battery/power recalls with consumer toy noise filtered out). Next, type `1HGCM82633A004352` into the VIN field and click **Decode & Scan VIN**.
- **Voiceover**:
  > "With one click, RecallDispatch hydrates a realistic fleet and substation asset ledger and queries live, zero-key government feeds from NHTSA and CPSC. Our deterministic engine scores every match from 0 to 100 based on federal lockdown flags and asset criticality. Watch as I enter any real 17-character VIN—RecallDispatch decodes the vehicle via NHTSA vPIC in real time and immediately scans for open manufacturer recalls."

### 1:25 – 2:10 | Scene 2: One-Click Jira Dispatch & Issue Risk Panel
- **Visual**: Click **Create Jira Ticket** on a critical recall row. Click into the newly created ticket (`DESIGN-8` or new issue), expand **Apps -> RecallDispatch Risk & Playbook**.
- **Voiceover**:
  > "One click dispatches an actionable Jira work item containing structured SLA directives, official manufacturer remedies, and a canonical SHA-256 tamper-evident evidence digest. Inside the ticket, our Forge Issue Panel connects to backend-only Teamwork Graph context—avoiding frontend permission pitfalls—and surfaces live compliance status alongside an assignable agent prompt."

### 2:10 – 3:05 | Scene 3: Crown Jewel — Assignable `@RecallDispatch Agent` over A2A 1.0 SSE
- **Visual**: Open **Rovo Chat** (or `@mention` **RecallDispatch Agent**), type `@RecallDispatch Agent Decode VIN 1FTFW1E84RFA00001 and check Do-Not-Drive alerts`, and hit Send. Watch the streaming response render NHTSA `24V329000` (`HIGH 60/100`), immediate directives, execution checklist, OEM warranty claim draft, and SHA-256 audit hash. (Optional 5-second split view showing Cloudflare `wrangler tail` logging `SendStreamingMessage -> status 200`.)
- **Voiceover**:
  > "Now for our Rovo Agent Connector built on Atlassian's A2A 1.0 JSON-RPC streaming specification. When an engineer calls `@RecallDispatch Agent` in Rovo Chat or assigns an issue, Jira sends a signed Forge Invocation Token to our stateless Cloudflare Worker. After ES256 and RS256 JWKS verification, the agent streams real-time regulatory lookup traces, a field execution checklist, an OEM warranty claim draft, and a verifiable SHA-256 digest right back into Jira—with zero external LLM cost."

### 3:05 – 3:30 | Scene 4: Verification & Closing
- **Visual**: Quick glimpse of terminal showing `npm test` (13/13) and `npm run test:live` passing with exit code 0, ending on the GitHub & Production Installation card.
- **Voiceover**:
  > "Backed by 13 deterministic unit tests, live government API smoke tests, and Teamwork Graph ingestion, RecallDispatch turns public safety context into immediate, auditable Jira action. Thank you for watching."
