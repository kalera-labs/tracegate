import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuditDossier,
  buildProjectAuditMatrix,
  calculateFmea,
  canonicalStringify,
  classifyRiskTier,
  computeSha256,
  detectSopDrift,
  evaluateChangeControl,
  evaluateSegregationOfDuties,
  GENESIS_DIGEST,
  verifyDossierChain,
} from '../src/domain/engine';
import { getAllControls, getIndustryProfile, INDUSTRY_PROFILES, resolveControls } from '../src/domain/frameworks';
import type {
  IssueComplianceRecord,
  JiraIssueSnapshot,
  SopControlRegistration,
  TwgContextSnapshot,
} from '../src/domain/types';

const NOW = new Date('2026-12-16T12:00:00.000Z');

function makeIssue(overrides: Partial<JiraIssueSnapshot> = {}): JiraIssueSnapshot {
  return {
    id: '10001',
    key: 'MED-101',
    projectId: '10000',
    projectKey: 'MED',
    summary: 'Update infusion pump bolus rate firmware parameter',
    issueType: 'Story',
    status: 'In Review',
    priority: 'High',
    updatedAt: '2026-12-16T10:00:00.000Z',
    creatorAccountId: 'acct-alice',
    creatorDisplayName: 'Alice Chen',
    assigneeAccountId: 'acct-bob',
    assigneeDisplayName: 'Bob Patel',
    historicalAssignees: [
      { accountId: 'acct-charlie', displayName: 'Charlie Kim', role: 'PREVIOUS_ASSIGNEE' },
    ],
    labels: ['change-control'],
    linkedIssues: [],
    ...overrides,
  };
}

function makeTwg(overrides: Partial<TwgContextSnapshot> = {}): TwgContextSnapshot {
  return {
    source: 'teamwork-graph',
    queriesExecuted: 6,
    queriesWithData: 6,
    authorTeams: [{ ari: 'ari:cloud:identity::team/eng-fw', name: 'Firmware Engineering' }],
    approverTeams: [{ ari: 'ari:cloud:identity::team/qa-reg', name: 'Regulatory QA' }],
    relatedWorkItems: [],
    linkedGoals: [{ id: 'goal-1', name: 'Q4 FDA 510(k) Submission Readiness' }],
    developmentArtifacts: [
      { id: 'pr-42', type: 'PULL_REQUEST', title: 'PR #42: Bolus clamp bounds', state: 'MERGED' },
    ],
    sopOwners: [],
    downstreamSopPages: [],
    notes: [],
    ...overrides,
  };
}

function makeRecord(overrides: Partial<IssueComplianceRecord> = {}): IssueComplianceRecord {
  return {
    issueKey: 'MED-101',
    projectKey: 'MED',
    controlIds: ['CFR-11.10E', 'ISO-13485-7.3.9'],
    fmea: calculateFmea(4, 3, 3, 'Automated hardware clamp + 100% benchtop OQ suite + rollback firmware image', 'acct-alice', NOW.toISOString()),
    evidenceItems: [
      {
        id: 'ev-1',
        evidenceType: 'OQ_TEST',
        title: 'Benchtop OQ Protocol Run #18',
        summary: '128/128 test cases passed with zero bolus overshoot.',
        recordedBy: 'acct-bob',
        recordedAt: NOW.toISOString(),
        sha256: computeSha256({ id: 'ev-1', pass: true }),
      },
      {
        id: 'ev-2',
        evidenceType: 'QA_REVIEW',
        title: 'Independent QA Design History Review',
        summary: 'Verified traceability to DHF-2026-04.',
        recordedBy: 'acct-dana',
        recordedAt: NOW.toISOString(),
        sha256: computeSha256({ id: 'ev-2', pass: true }),
      },
    ],
    approval: {
      approverAccountId: 'acct-dana',
      approverDisplayName: 'Dana Brooks',
      reviewerRole: 'QA_LEAD',
      rationale: 'OQ suite and DHF trace verified independently.',
      approvedAt: NOW.toISOString(),
      sodStatusAtApproval: 'VERIFIED_INDEPENDENT',
    },
    linkedSopPageIds: ['9001'],
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeSop(overrides: Partial<SopControlRegistration> = {}): SopControlRegistration {
  return {
    pageId: '9001',
    pageTitle: 'SOP-042 Firmware Change Control & Validation',
    pageUrl: 'https://example.atlassian.net/wiki/pages/9001',
    projectKey: 'MED',
    controlIds: ['CFR-11.10E', 'ISO-13485-7.3.9'],
    reviewCycleDays: 180,
    lastReviewedAt: '2026-12-10T00:00:00.000Z',
    registeredBy: 'acct-dana',
    registeredAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('domain/frameworks', () => {
  it('exposes both regulated industry profiles with controls and custom fallback', () => {
    const ids = Object.keys(INDUSTRY_PROFILES) as Array<keyof typeof INDUSTRY_PROFILES>;
    assert.deepEqual(ids.sort(), ['FINANCIAL_SERVICES', 'MEDTECH_HEALTHCARE']);
    for (const id of ids) {
      const profile = getIndustryProfile(id);
      const controls = getAllControls(id);
      assert.ok(profile.name.length > 0);
      assert.ok(controls.length >= 9, `expected >= 9 controls for ${id}`);
    }
    const resolved = resolveControls(['cfr-11.10e', 'CUSTOM-ORG-1', 'cfr-11.10e'], 'MEDTECH_HEALTHCARE');
    assert.equal(resolved.length, 2);
    assert.equal(resolved[0].id, 'CFR-11.10E');
    assert.equal(resolved[1].id, 'CUSTOM-ORG-1');
    assert.equal(resolved[1].clause, 'Custom');
  });
});

describe('domain/engine FMEA & canonical SHA-256', () => {
  it('clamps FMEA scores to 1..5 and classifies risk tiers accurately', () => {
    assert.equal(classifyRiskTier(15), 'LOW');
    assert.equal(classifyRiskTier(16), 'MODERATE');
    assert.equal(classifyRiskTier(35), 'MODERATE');
    assert.equal(classifyRiskTier(36), 'HIGH');
    assert.equal(classifyRiskTier(63), 'HIGH');
    assert.equal(classifyRiskTier(64), 'CRITICAL');

    const fmea = calculateFmea(9, -2, 4, '  clamp test  ', 'acct-1', NOW.toISOString());
    assert.equal(fmea.severity, 5);
    assert.equal(fmea.occurrence, 1);
    assert.equal(fmea.detection, 4);
    assert.equal(fmea.rpn, 20);
    assert.equal(fmea.riskTier, 'MODERATE');
    assert.equal(fmea.mitigationPlan, 'clamp test');
  });

  it('produces identical canonical JSON and SHA-256 regardless of key order', () => {
    const a = { z: 1, a: { c: 3, b: 2 }, u: undefined };
    const b = { a: { b: 2, c: 3 }, z: 1 };
    assert.equal(canonicalStringify(a), canonicalStringify(b));
    assert.equal(computeSha256(a), computeSha256(b));
    assert.equal(computeSha256(a).length, 64);
  });
});

describe('domain/engine Segregation of Duties (SoD)', () => {
  it('hard-blocks creator, current assignee, and historical changelog assignee', () => {
    const issue = makeIssue();
    for (const badApprover of ['acct-alice', 'acct-bob', 'acct-charlie']) {
      const sod = evaluateSegregationOfDuties({
        issue,
        approverAccountId: badApprover,
        authorTeams: [{ ari: 'ari:team/1', name: 'Eng' }],
        approverTeams: [{ ari: 'ari:team/2', name: 'QA' }],
        riskTier: 'HIGH',
      });
      assert.equal(sod.status, 'SELF_APPROVAL_VIOLATION');
      assert.equal(sod.hardBlocker, true);
    }
  });

  it('warns on same-team-only approver via Teamwork Graph', () => {
    const issue = makeIssue();
    const shared = [{ ari: 'ari:team/fw', name: 'Firmware' }];
    const sod = evaluateSegregationOfDuties({
      issue,
      approverAccountId: 'acct-eve',
      approverDisplayName: 'Eve Lin',
      authorTeams: shared,
      approverTeams: shared,
      riskTier: 'HIGH',
    });
    assert.equal(sod.status, 'SAME_TEAM_WARNING');
    assert.equal(sod.hardBlocker, false);
    assert.equal(sod.verificationSource, 'rest-changelog+teamwork-graph');
    assert.equal(sod.sharedTeams.length, 1);
  });

  it('verifies independent approver with TWG independent team enrichment', () => {
    const issue = makeIssue();
    const sod = evaluateSegregationOfDuties({
      issue,
      approverAccountId: 'acct-dana',
      approverDisplayName: 'Dana Brooks',
      authorTeams: [{ ari: 'ari:team/fw', name: 'Firmware' }],
      approverTeams: [{ ari: 'ari:team/qa', name: 'Regulatory QA' }],
      riskTier: 'HIGH',
    });
    assert.equal(sod.status, 'VERIFIED_INDEPENDENT');
    assert.equal(sod.hardBlocker, false);
    assert.equal(sod.independentTeams.length, 1);
  });
});

describe('domain/engine SOP drift & Change Control evaluation', () => {
  it('flags overdue SOP review cycles and changes newer than SOP review', () => {
    const issue = makeIssue();
    const overdueSop = makeSop({ lastReviewedAt: '2025-01-01T00:00:00.000Z', reviewCycleDays: 180 });
    const overdueWarnings = detectSopDrift({ issue, linkedSops: [overdueSop], now: NOW });
    assert.equal(overdueWarnings.length, 1);
    assert.equal(overdueWarnings[0].reason, 'REVIEW_OVERDUE');

    const olderSop = makeSop({ lastReviewedAt: '2026-10-01T00:00:00.000Z', reviewCycleDays: 180 });
    const driftWarnings = detectSopDrift({ issue, linkedSops: [olderSop], now: NOW });
    assert.equal(driftWarnings.length, 1);
    assert.equal(driftWarnings[0].reason, 'CHANGE_NEWER_THAN_SOP');
  });

  it('scores a fully evidenced, independent-approved change at 100/100 READY_FOR_RELEASE', () => {
    const assessment = evaluateChangeControl({
      issue: makeIssue(),
      record: makeRecord(),
      industryProfile: 'MEDTECH_HEALTHCARE',
      projectSops: [makeSop()],
      twgContext: makeTwg(),
      now: NOW,
    });
    assert.equal(assessment.readinessScore, 100);
    assert.equal(assessment.verdict, 'READY_FOR_RELEASE');
    assert.equal(assessment.blockers.length, 0);
  });

  it('blocks an unassessed change with self-approval attempt', () => {
    const assessment = evaluateChangeControl({
      issue: makeIssue(),
      record: makeRecord({
        controlIds: [],
        fmea: undefined,
        evidenceItems: [],
        approval: {
          approverAccountId: 'acct-alice',
          approverDisplayName: 'Alice Chen',
          reviewerRole: 'DEV',
          rationale: 'looks good to me',
          approvedAt: NOW.toISOString(),
          sodStatusAtApproval: 'SELF_APPROVAL_VIOLATION',
        },
      }),
      industryProfile: 'MEDTECH_HEALTHCARE',
      projectSops: [],
      twgContext: makeTwg({ developmentArtifacts: [] }),
      now: NOW,
    });
    assert.equal(assessment.verdict, 'BLOCKED');
    assert.ok(assessment.readinessScore < 50);
    assert.ok(assessment.blockers.some((b) => b.includes('HARD BLOCKER')));
  });
});

describe('domain/engine SHA-256 Audit Dossier chain & Project Matrix', () => {
  it('builds a linked SHA-256 dossier chain and detects payload and link tampering', () => {
    const assessment = evaluateChangeControl({
      issue: makeIssue(),
      record: makeRecord(),
      industryProfile: 'MEDTECH_HEALTHCARE',
      projectSops: [makeSop()],
      twgContext: makeTwg(),
      now: NOW,
    });

    const d1 = buildAuditDossier({
      assessment,
      previousDigest: GENESIS_DIGEST,
      generatedBy: 'acct-dana',
      generatedAt: '2026-12-16T12:00:00.000Z',
    });
    const d2 = buildAuditDossier({
      assessment,
      previousDigest: d1.dossier.sha256Digest,
      generatedBy: 'acct-dana',
      generatedAt: '2026-12-16T12:05:00.000Z',
    });

    assert.ok(d1.confluenceStorageXhtml.includes(d1.dossier.sha256Digest));
    assert.ok(d1.markdownSummary.includes(d1.dossier.dossierId));

    const valid = verifyDossierChain([d1.dossier, d2.dossier], NOW);
    assert.equal(valid.valid, true);
    assert.equal(valid.checkedCount, 2);

    // Tamper with canonical payload on d1 -> must fail SHA-256 digest check
    const tampered = {
      ...d1.dossier,
      canonicalPayloadJson: d1.dossier.canonicalPayloadJson.replace('READY_FOR_RELEASE', 'TAMPERED'),
    };
    const invalid = verifyDossierChain([tampered, d2.dossier], NOW);
    assert.equal(invalid.valid, false);
    assert.deepEqual(invalid.brokenDossierIds, [d1.dossier.dossierId]);

    // Break previousDigest link on d2 -> must fail linkage check
    const brokenLink = { ...d2.dossier, previousDigest: GENESIS_DIGEST };
    const invalidLink = verifyDossierChain([d1.dossier, brokenLink], NOW);
    assert.equal(invalidLink.valid, false);
    assert.deepEqual(invalidLink.brokenDossierIds, [d2.dossier.dossierId]);
  });

  it('aggregates project control traceability matrix cleanly', () => {
    const assessment = evaluateChangeControl({
      issue: makeIssue(),
      record: makeRecord(),
      industryProfile: 'MEDTECH_HEALTHCARE',
      projectSops: [makeSop()],
      twgContext: makeTwg(),
      now: NOW,
    });
    const d1 = buildAuditDossier({
      assessment,
      previousDigest: GENESIS_DIGEST,
      generatedBy: 'acct-dana',
      generatedAt: NOW.toISOString(),
    });
    const matrix = buildProjectAuditMatrix({
      projectKey: 'MED',
      industryProfile: 'MEDTECH_HEALTHCARE',
      assessments: [assessment],
      projectSops: [makeSop()],
      dossiers: [d1.dossier],
      now: NOW,
    });
    assert.equal(matrix.projectKey, 'MED');
    assert.equal(matrix.totalIssuesAudited, 1);
    assert.equal(matrix.readyCount, 1);
    assert.equal(matrix.sodViolationCount, 0);
    assert.equal(matrix.chainIntegrityValid, true);
    assert.equal(matrix.chainVerification.valid, true);
    assert.ok(
      matrix.controlRows.some(
        (r) => r.control.id === 'CFR-11.10E' && r.linkedIssueKeys.length === 1 && r.coverageStatus === 'COVERED_READY'
      )
    );
  });
});
