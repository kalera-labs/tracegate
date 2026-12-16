---
name: change-control-impact-audit
description: Perform a structured change-control readiness audit on a Jira issue or project using FMEA risk scoring, control mapping, Teamwork Graph blast radius, and SOP drift checks for MedTech and Financial Services teams.
allowed-tools: assess-change-control record-fmea-risk-assessment get-project-audit-matrix
---

# Change-Control Readiness & Impact Audit

Follow this playbook whenever a user asks to audit a Change Control Request (CCR), CAPA, or regulated release in Jira.

> **Readiness, not certification:** TraceGate prepares audit evidence and readiness scores. It does not certify legal compliance with FDA 21 CFR Part 11, ISO 13485, HIPAA, SOX 404, PCI-DSS, or EU DORA. Qualified QA/compliance personnel remain responsible for formal sign-off.

## Step 1: Retrieve Live Readiness & Graph Context
1. Call `assess-change-control` with `{ "issueKey": "<ISSUE-KEY>" }`.
2. Inspect the returned `assessment` object:
   - `assessment.readinessScore` (0–100) and `assessment.verdict` (`READY_FOR_RELEASE`, `CONDITIONAL`, or `BLOCKED`)
   - `assessment.pillars` (`controlMapping` /20, `fmeaRisk` /20, `segregationOfDuties` /25, `sopAndCapaTraceability` /15, `validationEvidence` /20)
   - `assessment.fmea` (`severity`, `occurrence`, `detection`, `rpn`, `riskTier`, `mitigationPlan`)
   - `assessment.mappedControls`, `assessment.twgContext` (linked work items, goals, dev artifacts, `source`), `assessment.sopDriftWarnings`, `assessment.blockers`, and `assessment.recommendations`.
3. If the user is reviewing a release or multiple tickets, also call `get-project-audit-matrix` with `{ "projectKey": "<PROJECT-KEY>" }` to surface project-wide control coverage, SoD blockers, SOP drift, and hash-chain verification status.

## Step 2: Evaluate FMEA & Control Coverage
Always cite FMEA 1–5 factor ratings using the exact TraceGate scale (also returned in `fmeaLabels` and `fmeaScale`):
- **1:** `1 — Minimal / Remote / Almost Certain Detection` (Severity: `1 = Minimal`, Occurrence: `1 = Remote`, Detection: `1 = Almost Certain Detection`)
- **2:** `2 — Low` (`2 = Low`)
- **3:** `3 — Moderate` (`3 = Moderate`)
- **4:** `4 — High` (`4 = High` — never call Severity 4 "Critical")
- **5:** `5 — Critical / Very High / Undetectable` (Severity: `5 = Critical`, Occurrence: `5 = Very High`, Detection: `5 = Undetectable`)

Refer to `references/frameworks.md` for illustrative control IDs and FMEA RPN thresholds implemented in TraceGate:
- **LOW (RPN 1–15):** Standard change control; at least 1 validation artifact and independent sign-off.
- **MODERATE (RPN 16–35):** Documented mitigation plan (at least 10 characters) + independent sign-off + validation artifact(s).
- **HIGH (RPN 36–63):** Mandatory mitigation plan + at least 2 distinct validation evidence types + linked governing SOP recommended; in strict SoD mode, same-team-only approval is blocked.
- **CRITICAL (RPN 64–125):** Mandatory mitigation plan + at least 2 distinct validation evidence types + independent QA / Regulatory Affairs team sign-off + SHA-256 Audit Evidence Dossier before release.

If the issue lacks FMEA scoring and the user supplies or confirms risk parameters, invoke `record-fmea-risk-assessment` with integer `severity`, `occurrence`, `detection` (each 1–5), `mitigationPlan`, and comma-separated `controlIds`.

## Step 3: Present Audit Verdict
Always ground every number in live tool output and structure your response with:
1. **Readiness Verdict:** `READY_FOR_RELEASE` (`readinessScore >= 85` and zero blockers), `CONDITIONAL`, or `BLOCKED` (`sod.hardBlocker` or `readinessScore < 60`).
2. **Score & Risk Summary:** Readiness score out of 100, 5-pillar breakdown, FMEA (`S × O × D = RPN`, tier), and mapped Control IDs.
3. **Teamwork Graph Context:** Linked CAPAs/blocking issues, aligned Goals, discovered PR/commit/deployment artifacts, and `twgContext.source`.
4. **Actionable Remediation Checklist:** Numbered steps to clear every remaining blocker from `assessment.blockers` and `assessment.recommendations`.
