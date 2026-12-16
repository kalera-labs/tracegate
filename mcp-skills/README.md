# TraceGate Open-Source MCP Skills Pack

Drop-in `SKILL.md` playbooks for third-party AI coding and release agents (**Claude Code**, **Cursor**, **OpenAI Codex**, **VS Code Copilot**) connected to the **TraceGate MCP** server (`rovo:mcp`, tag `tracegt`) through Atlassian's Rovo MCP Server.

## Quick Setup
1. Install **TraceGate** on your Atlassian Jira Cloud (+ optional Confluence) site.
2. Connect your IDE or AI coding client to Atlassian's Rovo MCP Server and enable the **TraceGate MCP** (`tracegt`) toolset.
3. Copy either skill folder into your repository's `.claude/skills/` or `.agents/skills/` directory:
   - `tracegate-pre-release-gate/SKILL.md` — Checks Jira Change Control readiness, FMEA RPN, Segregation of Duties (including Jira changelog implementer history + Teamwork Graph team enrichment), and linked CAPAs/SOP drift before opening a PR or releasing.
   - `tracegate-evidence-logger/SKILL.md` — Captures real local test, CI, or security-scan results from your IDE or terminal, logs SHA-256 hashed validation evidence back to Jira, and optionally compiles a hash-chained Audit Evidence Dossier to Confluence and Jira.

## Exposed TraceGate MCP Tools (`rovo:mcp`)
TraceGate intentionally exposes **6 of its 8 Forge actions** over MCP:
- `assess-change-control` — Read readiness score (0–100), 5-pillar breakdown, FMEA, Teamwork Graph context, SOP drift, and blockers
- `verify-segregation-of-duties` — Check SoD against Jira creator, current assignee, changelog assignees, and Teamwork Graph teams
- `get-project-audit-matrix` — Read project-wide control coverage, SoD blockers, and hash-chain integrity
- `record-fmea-risk-assessment` — Record FMEA (S × O × D = RPN), mitigation plan, and mapped control IDs
- `attach-validation-evidence` — Log SHA-256 hashed test/CI/security evidence artifacts
- `generate-audit-dossier` — Mint a SHA-256 hash-chained Audit Evidence Dossier (optional Confluence page + Jira comment)

### Why `approve-change-control` Is Intentionally Excluded from MCP
Formal change-control sign-off (`approve-change-control`) is kept out of `rovo:mcp` by design so automated IDE or CI coding agents cannot approve regulated changes on their own. Sign-offs happen inside Jira (or Rovo Chat) under the authenticated human reviewer's own Atlassian account ID, where TraceGate enforces Segregation of Duties server-side.

> **Readiness, not certification:** TraceGate prepares audit evidence and deterministic readiness checks. It does not certify legal compliance with FDA 21 CFR Part 11, ISO 13485, HIPAA, SOX 404, PCI-DSS, or EU DORA.
