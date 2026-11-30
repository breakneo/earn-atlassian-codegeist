# Privacy Policy — RecallDispatch

Effective Date: November 30, 2026  
Maintainer: Rick Ren (`breakneo`)  
Support & Contact: `https://github.com/breakneo/earn-atlassian-codegeist/issues`

## 1. Overview

**RecallDispatch** is an Atlassian Forge application with a stateless Agent2Agent (A2A 1.0) remote service designed for safety recall monitoring and triage inside Jira. We operate on a strict data-minimization and zero-external-PII architecture.

## 2. Data Collected and Processed

RecallDispatch **does not** store personal data (`Stores personal data: No`). Specifically:

- **Tenant-Scoped Jira Asset Ledger (`@forge/kvs`)**: Vehicle asset metadata (such as VINs, vehicle make/model/year, and facility equipment keywords) configured inside the RecallDispatch command center are stored strictly within your Atlassian site's isolated Forge Key-Value Store (`@forge/kvs`).
- **Jira Work Item Context (`read:jira-work`, `write:jira-work`)**: When an authorized user opens the RecallDispatch Issue Panel or invokes `@RecallDispatch Agent` / assigns an issue to `RecallDispatch Agent`, the app reads the referenced issue summary, description, and assignee context on-demand to extract VINs, vehicle specs, campaign IDs, and equipment keywords.
- **Stateless A2A 1.0 Remote Agent (`recalldispatch-a2a`)**:
  - Every inbound request to `/a2a/json-rpc` must present a valid Atlassian **Forge Invocation Token (FIT)** cryptographically verified against Atlassian's public JWKS (`https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json`) with strict `iss` and `aud` validation.
  - Authorization headers (`Bearer` FITs) and forwarded OAuth tokens (`x-forge-oauth-user`) are **never** written to logs or persisted outside the active HTTP request lifecycle.
  - Operational telemetry logs record only non-sensitive metadata (RPC method name, HTTP status code, event counts, and task UUIDs).
- **Teamwork Graph (`graph:connector`, `read:graph:user:atlassian`)**: When configured by an administrator, RecallDispatch ingests normalized safety recall document metadata (`atlassian:document`) into Atlassian Teamwork Graph with workspace permissions (`EVERYONE`) and queries assigned work-item context via backend `asUser().requestTeamworkGraph()`.

## 3. External Public Data Sources

RecallDispatch sends asset identifiers (such as a 17-character VIN, vehicle make/model/year, or facility equipment category keywords) solely to public, zero-API-key U.S. government recall APIs:

- **NHTSA vPIC VIN Decoder**: `https://vpic.nhtsa.dot.gov`
- **NHTSA Recalls API**: `https://api.nhtsa.gov`
- **CPSC SaferProducts API**: `https://www.saferproducts.gov`

No user account emails, passwords, or private Jira comments are transmitted to these public regulatory endpoints.

## 4. Data Retention & Deletion

- All asset and sync cache records live inside your Atlassian Forge app storage and are automatically deleted if you uninstall RecallDispatch from your Jira site.
- A2A remote task records exist ephemerally in memory for active streaming/polling lifecycles and are discarded when Worker isolates recycle.

## 5. Contact

For privacy inquiries or data removal assistance, open an issue at:  
`https://github.com/breakneo/earn-atlassian-codegeist/issues`
