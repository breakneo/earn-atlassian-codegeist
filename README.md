# RecallDispatch — Real-Time Recall Intelligence & Assignable Jira Agent

Built for **Atlassian Codegeist 2026** (*Apps for Specialized Industries* + *Best Agents* via `rovo:agentConnector` A2A 1.0 + *Best Teamwork Graph Integration* via `graph:connector`).

## What It Solves

Fleet operators, medical clinics, and industrial field teams miss critical **NHTSA vehicle recalls** and **CPSC equipment recalls**—especially high-severity **`DO NOT DRIVE` (`parkIt`)** and **`PARK OUTSIDE` (`parkOutSide`)** fire hazards—because recall bulletins sit outside Jira work queues.

**RecallDispatch** connects live, zero-API-key government recall feeds directly into Jira and lets engineers assign recall investigation tickets directly to **`@RecallDispatch Agent`** (`rovo:agentConnector` over A2A 1.0 JSON-RPC + SSE streaming).

## Architecture

- `packages/core/` — Zero-dependency ESM domain engine (NHTSA vPIC VIN decoder, NHTSA Recalls API, CPSC SaferProducts API, deterministic 0–100 risk & SLA scoring, SHA-256 tamper-evident evidence digests, dispatch playbook builder, entity extractor).
- `apps/remote-agent/` — Standards-based A2A 1.0 JSON-RPC 2.0 + SSE streaming service with Forge Invocation Token (FIT) RS256 JWKS verification, compatible with both **Cloudflare Workers** (`src/worker.js`) and **Node.js 24** (`src/node-server.js`).
- `apps/forge-app/` — Atlassian Forge app declaring `rovo:agentConnector`, `graph:connector`, `jira:projectPage`, and `jira:issuePanel` with UI Kit frontend, `@forge/kvs` persistence, backend-only `requestTeamworkGraph()` (avoiding frontend bridge 403), and a one-click **Load Demo Fleet & Sync Live Recalls** onboarding flow.

## Local Development & Verification (Zero Third-Party Dependencies)

```bash
# Sync canonical core engine into Forge app bundle directory
npm run sync:core

# Run unit + end-to-end A2A + FIT JWKS verification tests
npm test

# Run live smoke test against NHTSA vPIC, NHTSA Recalls, and CPSC APIs
npm run test:live
```
