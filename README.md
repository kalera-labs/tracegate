# TraceGate

**Install on Jira & Confluence Cloud (Production):** [Install TraceGate via Atlassian Developer Console](https://developer.atlassian.com/console/install/37c69bb1-b8ff-4006-a0e4-f137601caf09?signature=AYABeDGWn9bksLdUwFjG%2BgNvq84AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBZPhod9X8w0iTATCQZP1e4QAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBqBZL8CJXYQnxykCAIBEIA79PAdkzDSpciq0ffhAF24cAH1GP2FnDGi4WYWmSFZep7PYolFb%2Bca2yb4eE%2BT1D9GF3jc8aNph6GaLSEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH8qB5k9tVax1G0XEaDPQZhAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMemlltNZs6yMEYT5iAgEQgDv26aqk5ZdKZ%2FKLTzDwDRCiZ%2BcpSGnhMzJ6rLZLkIQVGoOxdFGtkZzd8rJuDH2v4CgQgxmkhXSwIl9dzQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARmw6HjOewEr0T2WWL30t8YAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyJPZtZS%2FvqjUsImiECARCAO4H5AnYeNMiSH2zXF6y6PPGWUAWquv17DKnwdmsVmVXGPIH5ahxhghjG6qidfFiKmP%2Bu38m4ufzm2nsAAgAAAAAMAAAQAAAAAAAAAAAAAAAAALZw%2B1okM5wTm6bgAyDstdn%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIbsZPomfcF%2B9TkMp9RO1tWVkoogqMAIbQAKlh8ETxpRtANOt4kqfdHqnlpK9%2F04kbywqQB9kVyVHEZ1D6gcWLxZGc%3D&product=jira&product=confluence)

TraceGate is an Atlassian Forge app for Jira and Confluence. It helps teams that run regulated changes (MedTech, financial services) prepare audit evidence while they work:

- **Audit Readiness Score (0–100)**: five deterministic pillars for each Jira issue (control mapping, FMEA risk, segregation of duties, SOP/CAPA traceability, validation evidence).
- **FMEA risk scoring**: Severity × Occurrence × Detection = RPN (1–125), with a LOW / MODERATE / HIGH / CRITICAL tier. A mitigation plan is required when RPN ≥ 16, and HIGH/CRITICAL changes (RPN ≥ 36) require at least 2 validation evidence items of distinct types (or linked dev artifacts) for full evidence readiness.
- **Segregation-of-duties (SoD) check**: the approver must not be the creator, the current assignee, or anyone who held the issue earlier according to the Jira changelog. When Teamwork Graph team data is available, an approver who shares only the author's team gets a warning. If strict mode is on, that warning blocks HIGH/CRITICAL changes.
- **SoD-enforced sign-off**: self-approval is refused server-side, and the UI does not just hide the button.
- **Hash-chained evidence dossiers**: every dossier is a canonical JSON payload hashed with SHA-256 and linked to the previous dossier's digest. **Verify Integrity** recomputes every digest and checks every link. A dossier can also be published as a Confluence page and/or posted as a Jira comment.
- **Rovo agent + actions + MCP**: "TraceGate Readiness Assistant" calls the same backend through 8 Forge actions. Three `rovo:skill` playbooks and a `rovo:mcp` server expose 6 tools to external coding agents (with open-source `SKILL.md` playbooks in [`mcp-skills/`](./mcp-skills/)).

> **What TraceGate is not.** TraceGate is a readiness and evidence-preparation tool. It does **not** certify compliance with FDA 21 CFR Part 11, ISO 13485, HIPAA, SOX, PCI-DSS, DORA or any other regulation. The built-in control lists are illustrative starting points, not legal mappings. Qualified QA/compliance staff are still responsible for formal sign-off.

## Runs on Atlassian

TraceGate has no external servers, API keys or egress permissions. `app/manifest.yml` declares no `external.fetch` entries. All state lives in Forge KVS, and all reads and writes go through Jira REST v3, Confluence REST v2 and Teamwork Graph via `@forge/api`.

## Where it appears

| Surface | Module | What you get |
|---|---|---|
| Jira issue | `jira:issuePanel` "TraceGate Change Readiness" | Readiness score, FMEA calculator, control mapping, evidence logger, sign-off, dossier export |
| Jira project | `jira:projectPage` "TraceGate Audit Center" | Project KPIs, control traceability matrix, SoD blockers, dossier chain + Verify Integrity, industry preset, demo seeder |
| Confluence page | `confluence:contentBylineItem` "TraceGate SOP Controls" | Register a page as an SOP for control IDs; review-cycle drift status |
| Rovo | `rovo:agent`, 8 `action`s, 3 `rovo:skill`s, `rovo:mcp` | Conversational & MCP access to the same operations |

## How the pieces fit

```
UI Kit frontends ─┐
Rovo actions ─────┼─> resolvers / actions ─> TraceGateService ─> domain engine (pure, deterministic)
Rovo MCP ─────────┘                               │
                                                  ├─ Jira REST v3 (issue + changelog, comments, permissions)
                                                  ├─ Confluence REST v2 (spaces, pages)
                                                  ├─ Teamwork Graph (teams, hierarchy, dev artifacts) — optional enrichment
                                                  └─ Forge KVS (project config, issue records, SOPs, dossier chain)
```

- `app/src/domain/`: scoring, FMEA, SoD and dossier/hash-chain logic. Pure functions with no I/O, unit-tested deterministically.
- `app/src/services/`: Jira, Confluence, Teamwork Graph and KVS adapters, plus `TraceGateService`.
- `app/src/resolvers/`, `app/src/actions/`: input validation and mapping of Forge resolver/action calls onto the service.
- `app/src/frontend/`: UI Kit 2 (`@forge/react`) panels.
- `mcp-skills/`: Open-source MIT-licensed `SKILL.md` playbooks for Claude Code, Cursor, Codex, and Copilot connected via Atlassian Rovo MCP.
- `docs/JUDGE-TESTING.md`: 10-minute end-to-end testing guide for judges and reviewers.
- `docs/twg-schema-verified.md`: Live-verified Atlassian Teamwork Graph GraphQL queries and required `read:graph:*` scopes.

**Teamwork Graph is enrichment, never a dependency.** If a TWG query fails or returns nothing (unindexed sandbox, missing scope), the SoD check still runs on Jira REST + changelog data. The result reports which source it used (`rest-changelog` or `rest-changelog+teamwork-graph`).

**Writes are permission-checked.** Changing project configuration and running the demo seeder require Jira project-admin permission for the acting user. Approval is always evaluated against the acting user's own account ID; callers cannot pass in someone else's.

## Known limits (stated honestly)

- **Confluence pages are editable.** The tamper evidence lives in the KVS hash chain, not in the published page. The page shows the digest so a reviewer can compare it with the stored record, but TraceGate does not automatically re-check page content.
- **No compare-and-set in KVS.** Two dossiers generated at the same moment for the same project can fork the chain. Verify Integrity flags this, so it is detectable but not prevented.
- **The chain is capped per project** (`MAX_DOSSIERS_PER_CHAIN`). Generation refuses once the cap is reached, before any Confluence page is created.
- SHA-256 here gives integrity and ordering. It is not a qualified electronic signature.

## Build & test

```bash
cd app
npm ci
npm run typecheck
npm test            # 45 tests (node:test + tsx): domain engine, service, resolvers and TWG
npx forge lint
npx forge deploy -e development && npx forge install   # requires a Forge login
```

## Links & Legal

- **Testing Guide:** [`docs/JUDGE-TESTING.md`](./docs/JUDGE-TESTING.md)
- **MCP Skills Pack:** [`mcp-skills/README.md`](./mcp-skills/README.md)
- **Privacy Policy, Terms & Support:** https://tracegate-site-5xgm4smfga-as.a.run.app
- **License:** MIT ([`LICENSE`](./LICENSE))

## Built by

TraceGate was built for Codegeist 2026 by **Pa Kal (Kalera AI)**, the entrant. Most of the engineering was done by AI agents (Claude and Gemini) working under his direction and review.
