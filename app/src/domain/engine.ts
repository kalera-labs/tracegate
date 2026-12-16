import { createHash } from 'node:crypto';
import { getIndustryProfile, resolveControls } from './frameworks';
import type {
  AuditDossierRecord,
  ChangeControlAssessment,
  ControlMatrixRow,
  DossierChainVerification,
  FmeaAssessment,
  IndustryProfileId,
  IssueComplianceRecord,
  JiraIssueSnapshot,
  PillarBreakdown,
  ProjectAuditMatrix,
  RiskTier,
  SodEvaluation,
  SopControlRegistration,
  SopDriftWarning,
  TeamInfo,
  TwgContextSnapshot,
} from './types';

export const GENESIS_DIGEST = '0000000000000000000000000000000000000000000000000000000000000000';

export const READINESS_DISCLAIMER =
  'Readiness Disclaimer: TraceGate assists teams in preparing audit evidence, FMEA risk records, and Segregation-of-Duties checks. It does not constitute legal certification or formal compliance under FDA 21 CFR Part 11, ISO 13485, HIPAA, PCI-DSS, or SOX 404. Qualified QA/Compliance personnel remain responsible for formal sign-off.';

export function clampScore(value: number, min = 1, max = 5): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function classifyRiskTier(rpn: number): RiskTier {
  if (rpn >= 64) return 'CRITICAL';
  if (rpn >= 36) return 'HIGH';
  if (rpn >= 16) return 'MODERATE';
  return 'LOW';
}

export function calculateFmea(
  severity: number,
  occurrence: number,
  detection: number,
  mitigationPlan: string,
  assessedBy?: string,
  assessedAt = new Date().toISOString()
): FmeaAssessment {
  const s = clampScore(severity, 1, 5);
  const o = clampScore(occurrence, 1, 5);
  const d = clampScore(detection, 1, 5);
  const rpn = s * o * d;
  return {
    severity: s,
    occurrence: o,
    detection: d,
    rpn,
    riskTier: classifyRiskTier(rpn),
    mitigationPlan: mitigationPlan.trim(),
    assessedBy,
    assessedAt,
  };
}

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalStringify(item)).join(',') + ']';
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return '{' + entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalStringify(v)}`).join(',') + '}';
}

export function computeSha256(payload: unknown): string {
  const serialized = typeof payload === 'string' ? payload : canonicalStringify(payload);
  return createHash('sha256').update(serialized, 'utf8').digest('hex');
}

export function evaluateSegregationOfDuties(params: {
  issue: JiraIssueSnapshot;
  approverAccountId?: string;
  approverDisplayName?: string;
  authorTeams: TeamInfo[];
  approverTeams: TeamInfo[];
  riskTier?: RiskTier;
}): SodEvaluation {
  const { issue, approverAccountId, approverDisplayName, authorTeams, approverTeams, riskTier } = params;
  const historicalAssigneeIds = Array.from(
    new Set((issue.historicalAssignees ?? []).map((h) => h.accountId).filter(Boolean))
  );
  const hasTwgTeams = authorTeams.length > 0 && approverTeams.length > 0;
  const verificationSource: SodEvaluation['verificationSource'] = hasTwgTeams
    ? 'rest-changelog+teamwork-graph'
    : 'rest-changelog';

  const base = {
    authorAccountId: issue.creatorAccountId,
    authorDisplayName: issue.creatorDisplayName,
    assigneeAccountId: issue.assigneeAccountId,
    assigneeDisplayName: issue.assigneeDisplayName,
    historicalAssigneeIds,
    approverAccountId,
    approverDisplayName,
    authorTeams,
    approverTeams,
    verificationSource,
  };

  if (!approverAccountId) {
    return {
      ...base,
      status: 'PENDING_APPROVAL',
      hardBlocker: false,
      sharedTeams: [],
      independentTeams: [],
      summary: 'No formal readiness approver recorded yet.',
      recommendation:
        'Route this Change Control to an independent QA, Regulatory Affairs, or CAB reviewer who is neither the creator, current assignee, nor a historical implementer.',
    };
  }

  const isCreator = Boolean(issue.creatorAccountId && approverAccountId === issue.creatorAccountId);
  const isAssignee = Boolean(issue.assigneeAccountId && approverAccountId === issue.assigneeAccountId);
  const isHistoricalAssignee = historicalAssigneeIds.includes(approverAccountId);

  if (isCreator || isAssignee || isHistoricalAssignee) {
    const roles: string[] = [];
    if (isCreator) roles.push('creator');
    if (isAssignee) roles.push('current assignee');
    if (isHistoricalAssignee && !isAssignee) roles.push('historical assignee/implementer (Jira changelog)');
    const roleConflict = roles.join(' and ');
    return {
      ...base,
      status: 'SELF_APPROVAL_VIOLATION',
      hardBlocker: true,
      sharedTeams: authorTeams,
      independentTeams: [],
      summary: `HARD BLOCKER: Proposed/recorded approver (${approverDisplayName ?? approverAccountId}) is the issue ${roleConflict}. Direct self-approval violates Segregation of Duties controls (e.g., SOX 404 ITGC-CM2, FDA 21 CFR Part 11 §11.10(g)).`,
      recommendation:
        'Reassign approval to an independent QA, Security, or Regulatory Affairs reviewer who has not authored or implemented this issue.',
    };
  }

  const authorTeamAris = new Set(authorTeams.map((t) => t.ari));
  const sharedTeams = approverTeams.filter((t) => authorTeamAris.has(t.ari));
  const independentTeams = approverTeams.filter((t) => !authorTeamAris.has(t.ari));

  if (hasTwgTeams && independentTeams.length === 0 && sharedTeams.length > 0) {
    const isHighRisk = riskTier === 'HIGH' || riskTier === 'CRITICAL';
    return {
      ...base,
      status: 'SAME_TEAM_WARNING',
      hardBlocker: false,
      sharedTeams,
      independentTeams: [],
      summary: `Approver (${approverDisplayName ?? approverAccountId}) is a different individual, but Atlassian Teamwork Graph shows they only belong to the same team(s) as the author (${sharedTeams.map((t) => t.name).join(', ')}).`,
      recommendation: isHighRisk
        ? 'High/Critical FMEA risk detected: obtain secondary sign-off from an independent QA or Regulatory Affairs team.'
        : 'Consider adding an independent QA or Regulatory Affairs team reviewer to strengthen audit evidence.',
    };
  }

  const teamDetail =
    independentTeams.length > 0
      ? ` Independent organizational team(s) enriched via Atlassian Teamwork Graph: ${independentTeams.map((t) => t.name).join(', ')}.`
      : ' Verified distinct Atlassian account against Jira creator, current assignee, and issue changelog history.';

  return {
    ...base,
    status: 'VERIFIED_INDEPENDENT',
    hardBlocker: false,
    sharedTeams,
    independentTeams,
    summary: `Segregation of Duties VERIFIED: Approver (${approverDisplayName ?? approverAccountId}) is independent from creator, assignee, and changelog implementers.${teamDetail}`,
    recommendation: 'SoD readiness check satisfied; include this verification record in the Audit Evidence Dossier.',
  };
}

export function detectSopDrift(params: {
  issue: JiraIssueSnapshot;
  linkedSops: SopControlRegistration[];
  now?: Date;
}): SopDriftWarning[] {
  const { issue, linkedSops, now = new Date() } = params;
  const warnings: SopDriftWarning[] = [];
  const issueUpdatedMs = Date.parse(issue.updatedAt);

  for (const sop of linkedSops) {
    const reviewedMs = Date.parse(sop.lastReviewedAt);
    const daysSinceReview = Number.isFinite(reviewedMs)
      ? Math.max(0, Math.floor((now.getTime() - reviewedMs) / (1000 * 60 * 60 * 24)))
      : 999;

    if (daysSinceReview > sop.reviewCycleDays) {
      warnings.push({
        pageId: sop.pageId,
        pageTitle: sop.pageTitle,
        reason: 'REVIEW_OVERDUE',
        daysSinceReview,
        details: `SOP "${sop.pageTitle}" was last reviewed ${daysSinceReview} days ago, exceeding its ${sop.reviewCycleDays}-day review cycle.`,
      });
    } else if (Number.isFinite(issueUpdatedMs) && Number.isFinite(reviewedMs) && issueUpdatedMs > reviewedMs + 86_400_000 * 14) {
      warnings.push({
        pageId: sop.pageId,
        pageTitle: sop.pageTitle,
        reason: 'CHANGE_NEWER_THAN_SOP',
        daysSinceReview,
        details: `Jira Change Control ${issue.key} was updated more than 14 days after SOP "${sop.pageTitle}" was last reviewed — confirm whether SOP updates or operator retraining are needed.`,
      });
    }
  }

  return warnings;
}

export function evaluateChangeControl(params: {
  issue: JiraIssueSnapshot;
  record: IssueComplianceRecord;
  industryProfile: IndustryProfileId;
  projectSops: SopControlRegistration[];
  twgContext: TwgContextSnapshot;
  now?: Date;
}): ChangeControlAssessment {
  const { issue, record, industryProfile, projectSops, twgContext, now = new Date() } = params;
  const mappedControls = resolveControls(record.controlIds, industryProfile);
  const fmea = record.fmea;

  const mappedControlSet = new Set(mappedControls.map((c) => c.id));
  const linkedSopMap = new Map<string, SopControlRegistration>();
  for (const sop of projectSops) {
    const explicit = record.linkedSopPageIds.includes(sop.pageId);
    const byControl = sop.controlIds.some((cid) => mappedControlSet.has(cid.toUpperCase()));
    if (explicit || byControl) {
      linkedSopMap.set(sop.pageId, sop);
    }
  }
  const linkedSops = Array.from(linkedSopMap.values());
  const sopDriftWarnings = detectSopDrift({ issue, linkedSops, now });

  const sod = evaluateSegregationOfDuties({
    issue,
    approverAccountId: record.approval?.approverAccountId,
    approverDisplayName: record.approval?.approverDisplayName,
    authorTeams: twgContext.authorTeams,
    approverTeams: twgContext.approverTeams,
    riskTier: fmea?.riskTier,
  });

  const blockers: string[] = [];
  const recommendations: string[] = [];

  // Pillar 1: Regulatory Control Mapping (0-20)
  const controlScore = mappedControls.length > 0 ? 20 : 0;
  const controlDetail =
    mappedControls.length > 0
      ? `${mappedControls.length} control(s) mapped: ${mappedControls.map((c) => c.id).join(', ')}`
      : 'No regulatory controls mapped yet.';
  if (mappedControls.length === 0) {
    blockers.push('Missing regulatory control mapping (map at least one framework control ID).');
    recommendations.push(
      `Map applicable ${getIndustryProfile(industryProfile).name} control IDs using the TraceGate panel or Rovo Agent.`
    );
  }

  // Pillar 2: FMEA Risk Assessment (0-20)
  let fmeaScore = 0;
  let fmeaDetail = 'No FMEA risk assessment recorded yet.';
  if (fmea) {
    const needsMitigation = fmea.rpn >= 16;
    const hasMitigation = fmea.mitigationPlan.length >= 10;
    if (!needsMitigation || hasMitigation) {
      fmeaScore = 20;
      fmeaDetail = `RPN ${fmea.rpn} (${fmea.riskTier}: S=${fmea.severity}, O=${fmea.occurrence}, D=${fmea.detection}) with documented mitigation.`;
    } else {
      fmeaScore = 10;
      fmeaDetail = `RPN ${fmea.rpn} (${fmea.riskTier}) scored, but documented mitigation/rollback plan is missing.`;
      blockers.push(`FMEA RPN ${fmea.rpn} (${fmea.riskTier}) requires a documented mitigation and rollback plan.`);
      recommendations.push('Document concrete risk mitigation and rollback steps in the FMEA Risk Assessment.');
    }
  } else {
    blockers.push('Missing FMEA Risk Assessment (Severity, Occurrence, Detection).');
    recommendations.push('Complete FMEA risk scoring (1-5 each) to establish required approval and evidence thresholds.');
  }

  // Pillar 3: Segregation of Duties (0-25)
  let sodScore = 0;
  if (sod.status === 'VERIFIED_INDEPENDENT') {
    sodScore = 25;
  } else if (sod.status === 'SAME_TEAM_WARNING') {
    sodScore = fmea && (fmea.riskTier === 'HIGH' || fmea.riskTier === 'CRITICAL') ? 12 : 18;
    recommendations.push(sod.recommendation);
  } else if (sod.status === 'SELF_APPROVAL_VIOLATION') {
    sodScore = 0;
    blockers.push(sod.summary);
    recommendations.push(sod.recommendation);
  } else {
    sodScore = 0;
    blockers.push('Pending independent Segregation-of-Duties approval.');
    recommendations.push(sod.recommendation);
  }

  // Pillar 4: SOP & CAPA Traceability (0-15)
  const openBlockingItems = [...issue.linkedIssues, ...twgContext.relatedWorkItems].filter((item) => {
    const rel = item.relationship.toLowerCase();
    const st = (item.status ?? '').toLowerCase();
    const isBlocker = rel.includes('blocked') || rel.includes('capa');
    const isClosed = st.includes('done') || st.includes('closed') || st.includes('resolved');
    return isBlocker && !isClosed;
  });

  let sopCapaScore = 15;
  if (openBlockingItems.length > 0) {
    sopCapaScore -= 8;
    blockers.push(
      `${openBlockingItems.length} open blocking/CAPA dependency item(s): ${openBlockingItems
        .map((i) => i.key ?? i.title)
        .slice(0, 3)
        .join(', ')}.`
    );
  }
  if (sopDriftWarnings.length > 0) {
    sopCapaScore -= 5;
    recommendations.push(
      `Review ${sopDriftWarnings.length} Confluence SOP drift warning(s): ${sopDriftWarnings
        .map((w) => w.pageTitle)
        .join(', ')}.`
    );
  }
  if (linkedSops.length === 0 && (fmea?.riskTier === 'HIGH' || fmea?.riskTier === 'CRITICAL')) {
    sopCapaScore -= 5;
    recommendations.push('Link or register at least one governing Confluence SOP for High/Critical risk changes.');
  }
  sopCapaScore = Math.max(0, sopCapaScore);
  const sopCapaDetail = `${linkedSops.length} linked SOP(s), ${sopDriftWarnings.length} drift warning(s), ${openBlockingItems.length} open blocking/CAPA item(s).`;

  // Pillar 5: Validation Evidence (0-20)
  const totalEvidenceCount = record.evidenceItems.length + twgContext.developmentArtifacts.length;
  const distinctTypes = new Set<string>([
    ...record.evidenceItems.map((e) => e.evidenceType),
    ...twgContext.developmentArtifacts.map((d) => `TWG_${d.type}`),
  ]);
  const requiredMinEvidence = Math.max(
    fmea && (fmea.riskTier === 'HIGH' || fmea.riskTier === 'CRITICAL') ? 2 : 1,
    ...mappedControls.map((c) => c.minimumEvidenceCount),
    1
  );

  let evidenceScore = 0;
  if (totalEvidenceCount >= requiredMinEvidence && distinctTypes.size >= Math.min(2, requiredMinEvidence)) {
    evidenceScore = 20;
  } else if (totalEvidenceCount >= 1) {
    evidenceScore = 10;
    blockers.push(
      `Insufficient validation evidence: ${totalEvidenceCount} artifact(s) present, but ${requiredMinEvidence} required for this risk/control profile.`
    );
    recommendations.push(
      'Attach additional IQ/OQ/PQ test, security scan, or CI/PR evidence via the Issue Panel or Rovo Agent.'
    );
  } else {
    evidenceScore = 0;
    blockers.push('No validation evidence or linked development artifacts recorded yet.');
    recommendations.push(
      'Attach verification test evidence (IQ/OQ/PQ, CI/PR check, or security scan) before release sign-off.'
    );
  }
  const evidenceDetail = `${record.evidenceItems.length} logged artifact(s) + ${twgContext.developmentArtifacts.length} linked dev artifact(s) (required: ${requiredMinEvidence}).`;

  const pillars: PillarBreakdown = {
    controlMapping: { score: controlScore, max: 20, detail: controlDetail },
    fmeaRisk: { score: fmeaScore, max: 20, detail: fmeaDetail },
    segregationOfDuties: { score: sodScore, max: 25, detail: sod.summary },
    sopAndCapaTraceability: { score: sopCapaScore, max: 15, detail: sopCapaDetail },
    validationEvidence: { score: evidenceScore, max: 20, detail: evidenceDetail },
  };

  const readinessScore =
    pillars.controlMapping.score +
    pillars.fmeaRisk.score +
    pillars.segregationOfDuties.score +
    pillars.sopAndCapaTraceability.score +
    pillars.validationEvidence.score;

  let verdict: ChangeControlAssessment['verdict'];
  if (sod.hardBlocker || readinessScore < 60) {
    verdict = 'BLOCKED';
  } else if (readinessScore >= 85 && blockers.length === 0) {
    verdict = 'READY_FOR_RELEASE';
  } else {
    verdict = 'CONDITIONAL';
  }

  return {
    issue,
    industryProfile,
    readinessScore,
    verdict,
    pillars,
    mappedControls,
    fmea,
    sod,
    evidenceItems: record.evidenceItems,
    linkedSops,
    sopDriftWarnings,
    twgContext,
    blockers,
    recommendations,
    disclaimer: READINESS_DISCLAIMER,
    assessedAt: now.toISOString(),
  };
}

export function buildAuditDossier(params: {
  assessment: ChangeControlAssessment;
  previousDigest?: string;
  generatedBy: string;
  generatedAt?: string;
}): {
  dossier: AuditDossierRecord;
  confluenceStorageXhtml: string;
  markdownSummary: string;
} {
  const { assessment, previousDigest = GENESIS_DIGEST, generatedBy, generatedAt = new Date().toISOString() } = params;
  const dossierId = `TG-${assessment.issue.key}-${generatedAt.replace(/[-:T.Z]/g, '').slice(0, 14)}`;

  const canonicalPayload = {
    previousDigest,
    dossierId,
    issueKey: assessment.issue.key,
    projectKey: assessment.issue.projectKey,
    industryProfile: assessment.industryProfile,
    readinessScore: assessment.readinessScore,
    verdict: assessment.verdict,
    controlIds: assessment.mappedControls.map((c) => c.id),
    fmea: assessment.fmea ?? null,
    sodStatus: assessment.sod.status,
    approverAccountId: assessment.sod.approverAccountId ?? null,
    evidenceHashes: assessment.evidenceItems.map((e) => ({ id: e.id, type: e.evidenceType, sha256: e.sha256 })),
    twgDevArtifacts: assessment.twgContext.developmentArtifacts.map((a) => ({ id: a.id, type: a.type, title: a.title })),
    generatedBy,
    generatedAt,
  };

  const canonicalPayloadJson = canonicalStringify(canonicalPayload);
  const sha256Digest = computeSha256(canonicalPayloadJson);

  const dossier: AuditDossierRecord = {
    dossierId,
    issueKey: assessment.issue.key,
    projectKey: assessment.issue.projectKey,
    industryProfile: assessment.industryProfile,
    readinessScore: assessment.readinessScore,
    verdict: assessment.verdict,
    rpn: assessment.fmea?.rpn,
    riskTier: assessment.fmea?.riskTier,
    sodStatus: assessment.sod.status,
    controlIds: assessment.mappedControls.map((c) => c.id),
    evidenceCount: assessment.evidenceItems.length + assessment.twgContext.developmentArtifacts.length,
    previousDigest,
    sha256Digest,
    canonicalPayloadJson,
    jiraCommentPosted: false,
    generatedBy,
    generatedAt,
  };

  const escapeXml = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const controlsHtml = assessment.mappedControls
    .map(
      (c) =>
        `<tr><td><strong>${escapeXml(c.id)}</strong></td><td>${escapeXml(c.framework)} (${escapeXml(c.clause)})</td><td>${escapeXml(c.title)}</td></tr>`
    )
    .join('');

  const evidenceHtml = assessment.evidenceItems
    .map(
      (e) =>
        `<tr><td>${escapeXml(e.evidenceType)}</td><td>${escapeXml(e.title)}</td><td>${escapeXml(e.summary)}</td><td><code>${escapeXml(e.sha256.slice(0, 16))}…</code></td></tr>`
    )
    .join('');

  const confluenceStorageXhtml = [
    `<h1>TraceGate Audit Evidence Dossier — ${escapeXml(assessment.issue.key)}</h1>`,
    `<p><strong>Issue:</strong> ${escapeXml(assessment.issue.key)} — ${escapeXml(assessment.issue.summary)}</p>`,
    `<p><strong>Dossier ID:</strong> <code>${escapeXml(dossierId)}</code> | <strong>Verdict:</strong> <strong>${escapeXml(assessment.verdict)}</strong> | <strong>Audit Readiness:</strong> ${assessment.readinessScore}/100</p>`,
    `<p><strong>Generated At:</strong> ${escapeXml(generatedAt)} by ${escapeXml(generatedBy)}</p>`,
    `<h2>1. Tamper-Evident SHA-256 Hash Chain (Verifiable)</h2>`,
    `<p><em>Note: Confluence pages are editable; integrity is verified by recomputing the SHA-256 digest of the canonical evidence payload stored in TraceGate and checking linkage to the previous dossier digest.</em></p>`,
    `<ul><li><strong>Dossier Digest (SHA-256):</strong> <code>${escapeXml(sha256Digest)}</code></li><li><strong>Previous Chain Digest:</strong> <code>${escapeXml(previousDigest)}</code></li></ul>`,
    `<h2>2. FMEA Risk Assessment</h2>`,
    assessment.fmea
      ? `<p><strong>RPN:</strong> ${assessment.fmea.rpn} (${escapeXml(assessment.fmea.riskTier)}) — Severity ${assessment.fmea.severity} × Occurrence ${assessment.fmea.occurrence} × Detection ${assessment.fmea.detection}</p><p><strong>Mitigation Plan:</strong> ${escapeXml(assessment.fmea.mitigationPlan || 'None documented')}</p>`
      : `<p><em>No FMEA assessment recorded.</em></p>`,
    `<h2>3. Segregation of Duties (${escapeXml(assessment.sod.verificationSource)})</h2>`,
    `<p><strong>Status:</strong> ${escapeXml(assessment.sod.status)} — ${escapeXml(assessment.sod.summary)}</p>`,
    `<h2>4. Regulatory Control Traceability</h2>`,
    `<table><thead><tr><th>Control ID</th><th>Framework</th><th>Title</th></tr></thead><tbody>${controlsHtml || '<tr><td colspan="3">None mapped</td></tr>'}</tbody></table>`,
    `<h2>5. Validation Evidence Artifacts</h2>`,
    `<table><thead><tr><th>Type</th><th>Title</th><th>Summary</th><th>SHA-256</th></tr></thead><tbody>${evidenceHtml || '<tr><td colspan="4">No logged evidence items</td></tr>'}</tbody></table>`,
    `<hr/><p><em>${escapeXml(READINESS_DISCLAIMER)}</em></p>`,
  ].join('\n');

  const markdownSummary = [
    `TraceGate Audit Evidence Dossier (${dossierId})`,
    `Issue: ${assessment.issue.key} — ${assessment.issue.summary}`,
    `Verdict: ${assessment.verdict} (${assessment.readinessScore}/100)`,
    `SoD Status: ${assessment.sod.status} [${assessment.sod.verificationSource}]`,
    `FMEA: ${assessment.fmea ? `RPN ${assessment.fmea.rpn} (${assessment.fmea.riskTier})` : 'Not assessed'}`,
    `Controls: ${dossier.controlIds.join(', ') || 'None'}`,
    `Evidence Count: ${dossier.evidenceCount}`,
    `Tamper-Evident SHA-256 Digest: ${sha256Digest}`,
    `Prev Chain Digest: ${previousDigest}`,
    `Disclaimer: ${READINESS_DISCLAIMER}`,
  ].join('\n');

  return { dossier, confluenceStorageXhtml, markdownSummary };
}

export function verifyDossierChain(dossiers: AuditDossierRecord[], now = new Date()): DossierChainVerification {
  const ordered = [...dossiers].sort((a, b) => a.generatedAt.localeCompare(b.generatedAt));
  let expectedPrev = GENESIS_DIGEST;
  const brokenDossierIds: string[] = [];
  const reasons: string[] = [];

  for (const item of ordered) {
    let itemBroken = false;
    if (item.previousDigest !== expectedPrev) {
      itemBroken = true;
      reasons.push(`${item.dossierId}: previousDigest mismatch`);
    }
    if (!/^[a-f0-9]{64}$/.test(item.sha256Digest)) {
      itemBroken = true;
      reasons.push(`${item.dossierId}: malformed sha256Digest`);
    }
    if (item.canonicalPayloadJson) {
      const recomputed = computeSha256(item.canonicalPayloadJson);
      if (recomputed !== item.sha256Digest) {
        itemBroken = true;
        reasons.push(`${item.dossierId}: SHA-256 payload digest mismatch (tampered record)`);
      }
      try {
        const parsed = JSON.parse(item.canonicalPayloadJson) as { previousDigest?: string };
        if (parsed.previousDigest !== item.previousDigest) {
          itemBroken = true;
          reasons.push(`${item.dossierId}: canonical payload previousDigest diverged from record`);
        }
      } catch {
        itemBroken = true;
        reasons.push(`${item.dossierId}: invalid canonicalPayloadJson`);
      }
    }
    if (itemBroken) {
      brokenDossierIds.push(item.dossierId);
    }
    expectedPrev = item.sha256Digest;
  }

  const valid = brokenDossierIds.length === 0;
  return {
    valid,
    checkedCount: ordered.length,
    brokenDossierIds,
    details: valid
      ? ordered.length === 0
        ? 'No dossiers published yet; genesis chain clean.'
        : `Verified all ${ordered.length} dossier(s): SHA-256 payload digests and hash-chain links intact.`
      : `Chain integrity failure in ${brokenDossierIds.length} dossier(s): ${reasons.join('; ')}`,
    verifiedAt: now.toISOString(),
  };
}

export function buildProjectAuditMatrix(params: {
  projectKey: string;
  industryProfile: IndustryProfileId;
  assessments: ChangeControlAssessment[];
  projectSops: SopControlRegistration[];
  dossiers: AuditDossierRecord[];
  now?: Date;
}): ProjectAuditMatrix {
  const { projectKey, industryProfile, assessments, projectSops, dossiers, now = new Date() } = params;
  const profile = getIndustryProfile(industryProfile);

  const totalIssuesAudited = assessments.length;
  const averageReadinessScore =
    totalIssuesAudited > 0
      ? Math.round(assessments.reduce((sum, a) => sum + a.readinessScore, 0) / totalIssuesAudited)
      : 0;

  let readyCount = 0;
  let conditionalCount = 0;
  let blockedCount = 0;
  let sodViolationCount = 0;
  let sopDriftCount = 0;

  for (const a of assessments) {
    if (a.verdict === 'READY_FOR_RELEASE') readyCount++;
    else if (a.verdict === 'CONDITIONAL') conditionalCount++;
    else blockedCount++;
    if (a.sod.status === 'SELF_APPROVAL_VIOLATION') sodViolationCount++;
    sopDriftCount += a.sopDriftWarnings.length;
  }

  const controlRows: ControlMatrixRow[] = profile.controls.map((control) => {
    const matching = assessments.filter((a) => a.mappedControls.some((c) => c.id === control.id));
    const readyIssues = matching.filter((a) => a.verdict === 'READY_FOR_RELEASE').length;
    const blockedIssues = matching.filter((a) => a.verdict === 'BLOCKED').length;
    const linkedSopCount = projectSops.filter((s) =>
      s.controlIds.some((cid) => cid.toUpperCase() === control.id)
    ).length;

    let coverageStatus: ControlMatrixRow['coverageStatus'] = 'UNMAPPED';
    if (matching.length > 0) {
      if (blockedIssues > 0) coverageStatus = 'AT_RISK';
      else if (readyIssues === matching.length) coverageStatus = 'COVERED_READY';
      else coverageStatus = 'IN_PROGRESS';
    }

    return {
      control,
      linkedIssueKeys: matching.map((a) => a.issue.key),
      readyIssueCount: readyIssues,
      blockedIssueCount: blockedIssues,
      linkedSopCount,
      coverageStatus,
    };
  });

  const issueSummaries = assessments.map((a) => ({
    issueKey: a.issue.key,
    summary: a.issue.summary,
    status: a.issue.status,
    readinessScore: a.readinessScore,
    verdict: a.verdict,
    rpn: a.fmea?.rpn,
    riskTier: a.fmea?.riskTier,
    sodStatus: a.sod.status,
    controlIds: a.mappedControls.map((c) => c.id),
    blockerCount: a.blockers.length,
  }));

  const recentDossiers = [...dossiers]
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
    .slice(0, 20);

  const chainVerification = verifyDossierChain(dossiers, now);

  return {
    projectKey,
    industryProfile,
    totalIssuesAudited,
    averageReadinessScore,
    readyCount,
    conditionalCount,
    blockedCount,
    sodViolationCount,
    sopDriftCount,
    controlRows,
    issueSummaries,
    recentDossiers,
    chainIntegrityValid: chainVerification.valid,
    chainVerification,
    disclaimer: READINESS_DISCLAIMER,
    generatedAt: now.toISOString(),
  };
}
