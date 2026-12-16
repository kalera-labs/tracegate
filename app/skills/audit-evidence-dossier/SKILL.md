---
name: audit-evidence-dossier
description: Attach structured validation evidence (IQ/OQ/PQ tests, CI/PR checks, security scans) with SHA-256 digests to a regulated Jira issue and compile or publish a hash-chained Audit Evidence Dossier to Confluence and Jira.
allowed-tools: assess-change-control attach-validation-evidence generate-audit-dossier
---

# Audit Evidence Dossier Assembly Playbook

Use this skill when a user wants to log validation test artifacts or compile a tamper-evident Change Control Evidence Dossier.

## Step 1: Check Current Readiness & Gaps
1. Call `assess-change-control` for the target `issueKey`.
2. Inspect `assessment.evidenceItems`, `assessment.twgContext.developmentArtifacts` (PRs, commits, deployments discovered via Teamwork Graph when available), `assessment.pillars.validationEvidence`, and `chainVerification`.

## Step 2: Attach New Validation Evidence (if provided)
If the user supplies real test results, CI links, QA checks, or security scan findings (never fabricate artifacts):
1. Call `attach-validation-evidence` with:
   - `issueKey`
   - `evidenceType`: one of `IQ_TEST`, `OQ_TEST`, `PQ_TEST`, `CI_PR_CHECK`, `SECURITY_SCAN`, `QA_REVIEW`, `SOP_TRAINING`
   - `title` (concise artifact title)
   - `referenceUrl` (optional `https://` URL to PR, CI run, test report, or Confluence page)
   - `summary` (objective pass/fail counts, commit SHA, or verification notes)
2. Report the returned item's SHA-256 digest and the updated `assessment.readinessScore`.

## Step 3: Generate & Publish Tamper-Evident Dossier
1. Call `generate-audit-dossier` with `issueKey`, optional numeric `confluenceSpaceId` (falls back to the project default Confluence space if configured; skips Confluence page creation if neither is set), and optional `postJiraComment` (defaults to `true`).
2. Present from the returned `dossier`:
   - `dossier.dossierId`, `dossier.verdict`, and `dossier.readinessScore`
   - **SHA-256 Digest** (`dossier.sha256Digest`) and **Previous Chain Digest** (`dossier.previousDigest`)
   - `dossier.confluencePageUrl` (if published) and whether `dossier.jiraCommentPosted` succeeded
   - Any remaining caveats or blockers if `dossier.verdict !== 'READY_FOR_RELEASE'`.
3. Remind the user if asked about page edits: Confluence pages are editable; tamper evidence lives in the canonical SHA-256 hash chain stored in Forge KVS and checked via Verify Chain Integrity.
