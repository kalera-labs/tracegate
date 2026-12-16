---
name: tracegate-pre-release-gate
description: Check MedTech (FDA 21 CFR Part 11, ISO 13485, HIPAA) and Financial Services (SOX 404, PCI-DSS v4.0, EU DORA) change-control readiness via TraceGate Atlassian MCP before opening a PR, merging, or deploying code.
---

# TraceGate Pre-Release Change Readiness Gate (MCP Skill)

Run this skill before proposing a release, opening a pull request, or marking a regulated Jira change-control ticket ready for deployment.

> **Readiness, not certification:** TraceGate reports audit readiness and evidence gaps. It does not certify regulatory compliance; qualified QA/compliance staff remain responsible for formal sign-off.

## Workflow
1. Identify the Jira issue key from the current branch name, commit message, or user prompt (e.g., `MED-12`, `FIN-42`).
2. Invoke TraceGate MCP tool `assess-change-control` with `{ "issueKey": "<KEY>" }`.
3. Invoke TraceGate MCP tool `verify-segregation-of-duties` with `{ "issueKey": "<KEY>" }`.
4. Evaluate the gate verdict strictly from tool output:
   - **PASS:** `assessment.verdict === "READY_FOR_RELEASE"` (`assessment.readinessScore >= 85` and `assessment.blockers.length === 0`) and `sod.status === "VERIFIED_INDEPENDENT"`.
   - **STOP & WARN:** Any `SELF_APPROVAL_VIOLATION` (creator, current assignee, or historical Jira changelog assignee), `SAME_TEAM_WARNING` on `HIGH`/`CRITICAL` risk (blocked server-side when `strictSodEnabled` is active), unmitigated FMEA (`rpn >= 16` without a >= 10-char mitigation plan), missing validation evidence, open blocking/CAPA links, or SOP drift warnings.
5. Present a concise **Pre-Release Change Readiness Table** showing:
   - Readiness Score (`assessment.readinessScore`/100) and Verdict (`assessment.verdict`)
   - 5-Pillar Breakdown (`assessment.pillars`)
   - Mapped Control IDs (`assessment.mappedControls`)
   - FMEA RPN & Risk Tier (`assessment.fmea`)
   - Segregation of Duties Status (`sod.status` and `sod.verificationSource`: `rest-changelog` or `rest-changelog+teamwork-graph`)
   - Exact remaining blockers (`assessment.blockers`) and next actions before merge/release.
6. Never fabricate passing checks. If blocked:
   - Offer to log real local test/CI/security output via `attach-validation-evidence` or record FMEA inputs via `record-fmea-risk-assessment` with the engineer's confirmation.
   - If independent sign-off is still missing, direct the engineer to route the ticket to an independent reviewer in Jira — TraceGate intentionally does not expose `approve-change-control` over MCP so coding agents cannot self-approve regulated changes.
