---
name: tracegate-evidence-logger
description: Capture observed test, CI/PR, security scan, or IQ/OQ/PQ validation results from the IDE or terminal and log SHA-256 hashed validation evidence to Jira and Confluence via TraceGate Atlassian MCP.
---

# TraceGate Automated Validation Evidence Logger (MCP Skill)

Use this skill after running tests, security scans, or validation scripts for a regulated Jira Change Control issue.

## Workflow
1. Summarize only real, observed command output (test suite name, exact passed/failed counts, commit SHA, timestamp, or CI run URL). Never fabricate or extrapolate test runs.
2. Map the artifact to a valid `evidenceType`:
   - `IQ_TEST` (Installation Qualification)
   - `OQ_TEST` (Operational Qualification / unit & integration test suite)
   - `PQ_TEST` (Performance / production-like validation)
   - `CI_PR_CHECK` (Automated CI pipeline or code review check)
   - `SECURITY_SCAN` (SAST, dependency audit, or penetration verification)
   - `QA_REVIEW` (Independent QA checklist verification)
   - `SOP_TRAINING` (Operator/reviewer SOP training record)
3. Call TraceGate MCP tool `attach-validation-evidence` with `issueKey`, `evidenceType`, `title`, optional `referenceUrl` (`https://...`), and objective `summary`.
4. If the issue is ready for an evidence pack (or the user requests one), call `generate-audit-dossier` with `issueKey` (and optional numeric `confluenceSpaceId` and `postJiraComment`, default `true`) to mint a SHA-256 hash-chained Audit Evidence Dossier stored in Forge KVS and optionally publish it to Confluence and Jira.
5. Report from the tool response:
   - Logged evidence SHA-256 digest
   - Updated `assessment.readinessScore` and `assessment.verdict`
   - Dossier ID, `sha256Digest`, `previousDigest`, and `confluencePageUrl` (if generated).
