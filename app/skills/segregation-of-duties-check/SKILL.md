---
name: segregation-of-duties-check
description: Verify Segregation of Duties (SoD) readiness for a regulated Jira change request using Jira issue ownership, changelog assignee history, and Atlassian Teamwork Graph team enrichment, blocking self-approvals server-side.
allowed-tools: verify-segregation-of-duties approve-change-control
---

# Segregation of Duties (SoD) Verification Playbook

Use this skill whenever a user asks whether someone can approve a regulated change, asks to check approver independence, or requests to record a change-control sign-off.

> **Readiness, not certification:** TraceGate enforces deterministic SoD readiness checks and logs review rationales. It is not a qualified electronic signature or legal certification.

## Step 1: Run SoD Analysis (Jira Changelog + Teamwork Graph)
1. Call `verify-segregation-of-duties` with `{ "issueKey": "<ISSUE-KEY>" }` (and optional `approverAccountId` if a specific reviewer is proposed).
2. Inspect `sod` and `twgSource`:
   - `SELF_APPROVAL_VIOLATION` (`sod.hardBlocker === true`) -> **HARD BLOCKER**: The proposed/recorded approver is the issue creator, current assignee, or a **historical assignee/implementer** in the Jira changelog (`sod.historicalAssigneeIds`). Server-side sign-off refuses this automatically.
   - `SAME_TEAM_WARNING` -> **WARNING**: The approver is a different person, but Atlassian Teamwork Graph shows they only share team membership(s) with the author (`sod.sharedTeams`, no `sod.independentTeams`). For `HIGH` or `CRITICAL` FMEA risk, TraceGate blocks this server-side when `strictSodEnabled` is active on the project.
   - `PENDING_APPROVAL` -> No sign-off recorded yet.
   - `VERIFIED_INDEPENDENT` -> Independent person (distinct from creator, current assignee, and changelog assignees), plus independent organizational team(s) when Teamwork Graph team edges are available.

## Step 2: Enforce Sign-Off Policy
- Never invoke `approve-change-control` proactively during a read-only audit or SoD check. Only invoke it when the signed-in human reviewer explicitly requests to record **their own** sign-off AND `verify-segregation-of-duties` does not report `SELF_APPROVAL_VIOLATION` (Rovo then prompts the user to confirm the `UPDATE` action in the UI before execution).
- Note: `approve-change-control` always evaluates against the **invoking user's** Atlassian account ID server-side; an agent cannot approve on someone else's behalf.
- Include an objective `rationale` referencing the controls and validation evidence reviewed, plus an optional `reviewerRole` (e.g., `QA_LEAD`, `CAB_APPROVER`, `SECURITY_REVIEWER`).

## Step 3: Report Clearly
Always display from tool output:
- Creator, current assignee, and count/presence of historical changelog assignees (`sod.historicalAssigneeIds`)
- Verification source (`sod.verificationSource`: `rest-changelog` or `rest-changelog+teamwork-graph`) and Teamwork Graph teams when present
- Exact `sod.status` (`VERIFIED_INDEPENDENT`, `SAME_TEAM_WARNING`, `SELF_APPROVAL_VIOLATION`, or `PENDING_APPROVAL`)
- Concrete next reviewer step from `sod.recommendation`.
