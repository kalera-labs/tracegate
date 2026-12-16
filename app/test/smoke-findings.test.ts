import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  FMEA_RATING_OPTIONS,
  FMEA_SCALE_REFERENCE,
  describeFmeaLabels,
  formatFmeaDimensionRating,
  formatLiveRpnLabel,
  formatReadinessScoreLabel,
  formatRpnLabel,
  isValidRpn,
  rpnLozengeAppearance,
} from '../src/domain/fmea-scale';
import { evaluateChangeControl, buildProjectAuditMatrix } from '../src/domain/engine';
import { buildActions } from '../src/actions/index';
import { TraceGateService, type TraceGateDeps } from '../src/services/tracegate';
import { StorageService, createMemoryKv } from '../src/services/storage';
import type { JiraIssueSnapshot, TeamInfo, TwgContextSnapshot } from '../src/domain/types';

const APP_ROOT = resolve(import.meta.dirname, '..');
const NOW = new Date('2026-12-16T18:00:00Z');

const EMPTY_TWG: TwgContextSnapshot = {
  source: 'rest-fallback',
  queriesExecuted: 0,
  queriesWithData: 0,
  authorTeams: [],
  approverTeams: [],
  relatedWorkItems: [],
  linkedGoals: [],
  developmentArtifacts: [],
  sopOwners: [],
  downstreamSopPages: [],
  notes: [],
};

function makeIssue(key = 'TD-3'): JiraIssueSnapshot {
  return {
    id: '10003',
    key,
    projectId: '1',
    projectKey: key.split('-')[0],
    summary: 'Regulated change request',
    issueType: 'Task',
    status: 'In Progress',
    updatedAt: NOW.toISOString(),
    creatorAccountId: 'author-1',
    creatorDisplayName: 'Author One',
    assigneeAccountId: 'dev-1',
    historicalAssignees: [{ accountId: 'dev-1', displayName: 'Dev One' }],
    labels: [],
    linkedIssues: [],
  };
}

// --- #1: RPN formatting, null/empty safety, and frontend <Lozenge>/<Badge> verification ---

test('RPN formatters produce numeric strings for header, live lozenge, and register, and guard null/undefined/NaN', () => {
  assert.equal(formatRpnLabel(48), 'RPN 48');
  assert.equal(formatRpnLabel(125), 'RPN 125');
  assert.equal(formatLiveRpnLabel(48), 'Live RPN: 48');
  assert.equal(formatReadinessScoreLabel(60), '60/100');
  assert.equal(formatReadinessScoreLabel(100), '100/100');

  // Null / undefined / NaN must never produce an empty "RPN " string
  assert.equal(isValidRpn(null), false);
  assert.equal(isValidRpn(undefined), false);
  assert.equal(isValidRpn(Number.NaN), false);
  assert.equal(formatRpnLabel(null), null);
  assert.equal(formatRpnLabel(undefined), null);
  assert.equal(formatRpnLabel(Number.NaN), null);
  assert.equal(formatLiveRpnLabel(null), 'Live RPN: —');
  assert.equal(formatLiveRpnLabel(undefined), 'Live RPN: —');
  assert.equal(rpnLozengeAppearance(48), 'removed');
  assert.equal(rpnLozengeAppearance(12), 'inprogress');
});

test('project audit matrix register exposes numeric rpn whenever FMEA is scored and omits it when unscored', () => {
  const scored = evaluateChangeControl({
    issue: makeIssue('TD-3'),
    record: {
      issueKey: 'TD-3',
      projectKey: 'TD',
      controlIds: ['CFR-11.10E'],
      fmea: { severity: 4, occurrence: 3, detection: 4, rpn: 48, riskTier: 'HIGH', mitigationPlan: 'Rollback tested', assessedAt: NOW.toISOString() },
      evidenceItems: [],
      linkedSopPageIds: [],
      updatedAt: NOW.toISOString(),
    },
    industryProfile: 'MEDTECH_HEALTHCARE',
    twgContext: EMPTY_TWG,
    projectSops: [],
    now: NOW,
  });
  const unscored = evaluateChangeControl({
    issue: makeIssue('TD-4'),
    record: {
      issueKey: 'TD-4',
      projectKey: 'TD',
      controlIds: [],
      evidenceItems: [],
      linkedSopPageIds: [],
      updatedAt: NOW.toISOString(),
    },
    industryProfile: 'MEDTECH_HEALTHCARE',
    twgContext: EMPTY_TWG,
    projectSops: [],
    now: NOW,
  });

  const matrix = buildProjectAuditMatrix({
    projectKey: 'TD',
    industryProfile: 'MEDTECH_HEALTHCARE',
    assessments: [scored, unscored],
    projectSops: [],
    dossiers: [],
    now: NOW,
  });

  const td3 = matrix.issueSummaries.find((i) => i.issueKey === 'TD-3');
  const td4 = matrix.issueSummaries.find((i) => i.issueKey === 'TD-4');
  assert.equal(td3?.rpn, 48);
  assert.equal(formatRpnLabel(td3?.rpn), 'RPN 48');
  assert.equal(td4?.rpn, undefined);
  assert.equal(formatRpnLabel(td4?.rpn), null);
});

test('frontend uses <Lozenge> (never <Badge>) for header RPN, live RPN, register RPN, and /100 score; numeric <Badge> sets max={false}', () => {
  const issuePanel = readFileSync(resolve(APP_ROOT, 'src/frontend/issue-panel.tsx'), 'utf8');
  const projectPage = readFileSync(resolve(APP_ROOT, 'src/frontend/project-page.tsx'), 'utf8');

  // Header RPN, live RPN, and register RPN must all use <Lozenge> with the shared formatters
  assert.match(issuePanel, /<Lozenge[^>]*>[\s\S]*?formatRpnLabel\(assessment\.fmea\.rpn\)/);
  assert.match(issuePanel, /<Lozenge[^>]*>[\s\S]*?formatLiveRpnLabel\(previewRpn\)/);
  assert.match(projectPage, /<Lozenge[^>]*>[\s\S]*?formatRpnLabel\(item\.rpn\)/);
  assert.match(projectPage, /<Lozenge[^>]*>[\s\S]*?formatReadinessScoreLabel\(item\.readinessScore\)/);

  // No <Badge> may contain non-numeric text (RPN or /100), and every <Badge> must set max={false}
  const badgeRe = /<Badge\b((?:[^>{}]|\{[^}]*\})*)>([\s\S]*?)<\/Badge>/g;
  for (const [name, src] of [
    ['issue-panel.tsx', issuePanel],
    ['project-page.tsx', projectPage],
  ]) {
    const badges = [...src.matchAll(badgeRe)];
    assert.ok(badges.length > 0, `Expected numeric <Badge> elements in ${name}`);
    for (const [, attrs, body] of badges) {
      assert.doesNotMatch(body, /RPN|\/100/, `${name} must not put non-numeric text inside <Badge>: ${body}`);
      assert.match(attrs, /max=\{false\}/, `${name} <Badge> must set max={false} so 100 does not render as 99+`);
    }
  }
});

// --- #2: No non-disclaimer "compliance" copy across UI, prompts, manifest, actions ---

test('no non-disclaimer user-facing "compliance" wording remains in frontend, manifest copy, frameworks, or actions', () => {
  const uiFiles = [
    'src/frontend/issue-panel.tsx',
    'src/frontend/project-page.tsx',
    'src/frontend/confluence-byline.tsx',
    'src/domain/frameworks.ts',
    'src/actions/index.ts',
  ];
  for (const rel of uiFiles) {
    const src = readFileSync(resolve(APP_ROOT, rel), 'utf8');
    // Strip internal TypeScript type imports/annotations (`ProjectComplianceConfig`, `IssueComplianceRecord`, `ComplianceApproval`)
    const withoutInternalTypes = src.replace(/\b(ProjectComplianceConfig|IssueComplianceRecord|ComplianceApproval)\b/g, '');
    assert.doesNotMatch(
      withoutInternalTypes,
      /compliance/i,
      `Found unexpected "compliance" wording in ${rel}`
    );
  }

  const manifest = readFileSync(resolve(APP_ROOT, 'manifest.yml'), 'utf8');
  // Only the existing Forge module key `tracegate-compliance-agent` may contain "compliance"
  const manifestWithoutKey = manifest.replace(/key:\s*tracegate-compliance-agent/g, '');
  assert.doesNotMatch(manifestWithoutKey, /compliance/i, 'manifest.yml contains user-facing "compliance" wording');
});

// --- #3: Single FMEA severity label source shared across UI, Rovo actions, manifest, and skill ---

test('UI helpers re-export the exact FMEA_RATING_OPTIONS source without copying it', () => {
  const uiHelpersSrc = readFileSync(resolve(APP_ROOT, 'src/frontend/ui-helpers.ts'), 'utf8');
  assert.match(uiHelpersSrc, /from '\.\.\/domain\/fmea-scale'/);
  assert.doesNotMatch(uiHelpersSrc, /export const FMEA_RATING_OPTIONS/);

  assert.equal(formatFmeaDimensionRating('severity', 1), '1 — Minimal');
  assert.equal(formatFmeaDimensionRating('severity', 2), '2 — Low');
  assert.equal(formatFmeaDimensionRating('severity', 3), '3 — Moderate');
  assert.equal(formatFmeaDimensionRating('severity', 4), '4 — High');
  assert.equal(formatFmeaDimensionRating('severity', 5), '5 — Critical');
  assert.deepEqual(describeFmeaLabels({ severity: 4, occurrence: 3, detection: 5 }), {
    severityLabel: '4 — High',
    occurrenceLabel: '3 — Moderate',
    detectionLabel: '5 — Undetectable',
  });
});

test('Rovo actions return fmeaLabels and fmeaScale derived from FMEA_RATING_OPTIONS, matching manifest.yml and SKILL.md', async () => {
  const fmea = { severity: 4, occurrence: 3, detection: 4, rpn: 48, riskTier: 'HIGH' as const, mitigationPlan: 'Rollback' };
  const fakeSvc: any = {
    getIssueAssessment: async () => ({
      assessment: { issue: { key: 'TD-3' }, fmea },
      profile: { name: 'MedTech' },
      dossiers: [],
      chainVerification: { valid: true },
    }),
    saveIssueControlsAndFmea: async () => ({
      assessment: { issue: { key: 'TD-3' }, fmea },
    }),
  };
  const actions = buildActions(() => fakeSvc);
  const rc = { principal: { accountId: 'u-1' }, cloudId: 'c-1' };

  const assessed = await actions.assessChangeControlAction({ issueKey: 'TD-3' }, rc);
  assert.equal(assessed.ok, true);
  assert.deepEqual(assessed.fmeaLabels, {
    severityLabel: '4 — High',
    occurrenceLabel: '3 — Moderate',
    detectionLabel: '4 — High',
  });
  assert.deepEqual(assessed.fmeaScale, FMEA_SCALE_REFERENCE);

  const recorded = await actions.recordFmeaAction(
    { issueKey: 'TD-3', severity: 4, occurrence: 3, detection: 4, mitigationPlan: 'Rollback', controlIds: 'CFR-11.10E' },
    rc
  );
  assert.equal(recorded.ok, true);
  assert.equal((recorded.fmeaLabels as any).severityLabel, '4 — High');
  assert.deepEqual(recorded.fmeaScale, FMEA_SCALE_REFERENCE);

  // Verify manifest.yml and SKILL.md stay in sync with FMEA_RATING_OPTIONS
  const manifest = readFileSync(resolve(APP_ROOT, 'manifest.yml'), 'utf8');
  const auditSkill = readFileSync(resolve(APP_ROOT, 'skills/change-control-impact-audit/SKILL.md'), 'utf8');
  for (const opt of FMEA_RATING_OPTIONS) {
    assert.ok(
      manifest.includes(`${opt.value} = ${opt.severityLabel}`),
      `manifest.yml missing severity label "${opt.value} = ${opt.severityLabel}"`
    );
    assert.ok(
      auditSkill.includes(opt.label),
      `SKILL.md missing canonical FMEA option "${opt.label}"`
    );
  }
  assert.ok(manifest.includes(FMEA_SCALE_REFERENCE.severity));
  assert.ok(manifest.includes(FMEA_SCALE_REFERENCE.occurrence));
  assert.ok(manifest.includes(FMEA_SCALE_REFERENCE.detection));
});

// --- #6: MCP omits approve-change-control; Rovo approve enforces server-side accountId & SoD ---

test('manifest excludes approve-change-control from rovo:mcp and marks it actionVerb: UPDATE', () => {
  const manifest = readFileSync(resolve(APP_ROOT, 'manifest.yml'), 'utf8');
  const mcpBlock = manifest.match(/rovo:mcp:[\s\S]*?(?=\n\s{2}action:)/)?.[0] ?? '';
  assert.ok(mcpBlock.length > 0, 'rovo:mcp block not found');
  assert.doesNotMatch(mcpBlock, /approve-change-control/);
  assert.doesNotMatch(mcpBlock, /register-sop-control/);

  const approveActionBlock = manifest.match(/- key: approve-change-control[\s\S]*?(?=\n\s{2}- key:)/)?.[0] ?? '';
  assert.match(approveActionBlock, /actionVerb:\s*UPDATE/);
});

test('Rovo approveChangeAction enforces invoking accountId and server-side SoD (blocks self-approval, strict same-team, and anonymous calls)', async () => {
  const storage = new StorageService(createMemoryKv());
  await storage.saveIssueRecord({
    issueKey: 'TD-3',
    projectKey: 'TD',
    controlIds: ['CFR-11.10E'],
    fmea: { severity: 4, occurrence: 3, detection: 4, rpn: 48, riskTier: 'HIGH', mitigationPlan: 'Rollback plan tested', assessedAt: NOW.toISOString() },
    evidenceItems: [],
    linkedSopPageIds: [],
    updatedAt: NOW.toISOString(),
  });
  await storage.saveProjectConfig({
    projectKey: 'TD',
    industryProfile: 'MEDTECH_HEALTHCARE',
    strictSodEnabled: true,
    updatedAt: NOW.toISOString(),
  });

  const makeSvcWithTeams = (approverTeams: TeamInfo[]) => {
    const deps: TraceGateDeps = {
      jira: {
        getIssue: async (k: string) => makeIssue(k),
        getUser: async (id: string) => ({ accountId: id, displayName: `User ${id}` }),
        addComment: async () => ({}) as any,
        searchKeys: async () => [],
        hasProjectPermission: async () => true,
      } as any,
      confluence: {
        listSpaces: async () => [],
        getPage: async (id: string) => ({ id, title: `Page ${id}`, url: `https://x/${id}`, lastModifiedAt: NOW.toISOString() }) as any,
        createPage: async () => ({ id: '901', url: 'https://x/wiki/901' }) as any,
      } as any,
      storage,
      twg: async () => ({
        ...EMPTY_TWG,
        source: 'teamwork-graph',
        authorTeams: [{ ari: 'ari:cloud:identity::team/eng', name: 'Core Engineering' }],
        approverTeams,
      }),
      now: () => NOW,
      newId: () => 'ev-1',
    };
    return new TraceGateService(deps);
  };

  // Anonymous / unidentified invocation must fail closed
  const actionsEng = buildActions(() =>
    makeSvcWithTeams([{ ari: 'ari:cloud:identity::team/eng', name: 'Core Engineering' }])
  );
  const anon = await actionsEng.approveChangeAction(
    { issueKey: 'TD-3', rationale: 'Looks good', approverAccountId: 'qa-independent' },
    {}
  );
  assert.equal(anon.ok, false);
  assert.match(String(anon.error), /No signed-in Atlassian user/);

  // Self-approval by issue creator must be blocked server-side even if payload tries to spoof approverAccountId
  const selfAttempt = await actionsEng.approveChangeAction(
    { issueKey: 'TD-3', rationale: 'Self approving', approverAccountId: 'qa-independent' },
    { principal: { accountId: 'author-1' }, cloudId: 'c-1' }
  );
  assert.equal(selfAttempt.ok, false);
  assert.match(String(selfAttempt.error), /Sign-off blocked/);

  // Same-team approver on HIGH risk with strict SoD enabled must be blocked server-side
  const sameTeamAttempt = await actionsEng.approveChangeAction(
    { issueKey: 'TD-3', rationale: 'Teammate review' },
    { principal: { accountId: 'eng-peer-2' }, cloudId: 'c-1' }
  );
  assert.equal(sameTeamAttempt.ok, false);
  assert.match(String(sameTeamAttempt.error), /Strict SoD/);

  // Independent team reviewer succeeds and records invoking principal's accountId (ignoring spoofed payload id)
  const actionsQa = buildActions(() =>
    makeSvcWithTeams([{ ari: 'ari:cloud:identity::team/qa', name: 'Quality Assurance' }])
  );
  const independent = await actionsQa.approveChangeAction(
    { issueKey: 'TD-3', rationale: 'Independent QA verification complete', reviewerRole: 'QA_LEAD', approverAccountId: 'spoofed-id' },
    { principal: { accountId: 'qa-lead-1' }, cloudId: 'c-1' }
  );
  assert.equal(independent.ok, true);
  assert.equal((independent.assessment as any).sod?.approverAccountId, 'qa-lead-1');
  assert.equal((independent.assessment as any).sod?.approverDisplayName, 'User qa-lead-1');
  const saved = await storage.getIssueRecord('TD-3');
  assert.equal(saved.approval?.approverAccountId, 'qa-lead-1');
  assert.equal(saved.approval?.approverDisplayName, 'User qa-lead-1');
});

// --- #7: Confluence dossier generatedBy resolves displayName with fallback to accountId ---

test('generateAuditDossier resolves actor displayName via Jira getUser and falls back to accountId on error or blank name', async () => {
  const mkSvc = (getUser: (id: string) => Promise<{ accountId: string; displayName: string }>) => {
    const pages: Array<{ storageXhtml: string }> = [];
    const deps: TraceGateDeps = {
      jira: {
        getIssue: async (k: string) => makeIssue(k),
        getUser,
        addComment: async () => ({}) as any,
        searchKeys: async () => [],
        hasProjectPermission: async () => true,
      } as any,
      confluence: {
        listSpaces: async () => [],
        getPage: async (id: string) => ({ id, title: `Page ${id}`, url: `https://x/${id}`, lastModifiedAt: NOW.toISOString() }) as any,
        createPage: async (p: any) => {
          pages.push(p);
          return { id: '901', url: 'https://x/wiki/901' } as any;
        },
      } as any,
      storage: new StorageService(createMemoryKv()),
      twg: async () => EMPTY_TWG,
      now: () => NOW,
      newId: () => 'ev-1',
    };
    return { svc: new TraceGateService(deps), pages };
  };

  // Case A: Jira getUser resolves a human displayName
  const resolved = mkSvc(async (id) => ({ accountId: id, displayName: 'Kai Hoang' }));
  const resA = await resolved.svc.generateAuditDossier(
    { issueKey: 'TD-3', confluenceSpaceId: '42', postJiraComment: false },
    { accountId: '557058:804d0d55-aaaa-bbbb-cccc-111111111111' }
  );
  assert.equal(resA.dossier.generatedBy, 'Kai Hoang');
  assert.match(resolved.pages[0].storageXhtml, /by Kai Hoang/);
  assert.doesNotMatch(resolved.pages[0].storageXhtml, /557058:804d0d55/);

  // Case B: Jira getUser throws -> graceful fallback to accountId
  const failed = mkSvc(async () => {
    throw new Error('403 Forbidden');
  });
  const resB = await failed.svc.generateAuditDossier(
    { issueKey: 'TD-3', confluenceSpaceId: '42', postJiraComment: false },
    { accountId: '557058:fallback-user' }
  );
  assert.equal(resB.dossier.generatedBy, '557058:fallback-user');
  assert.match(failed.pages[0].storageXhtml, /by 557058:fallback-user/);

  // Case C: Jira getUser returns blank displayName -> graceful fallback to accountId
  const blank = mkSvc(async (id) => ({ accountId: id, displayName: '   ' }));
  const resC = await blank.svc.generateAuditDossier(
    { issueKey: 'TD-3', confluenceSpaceId: '42', postJiraComment: false },
    { accountId: '557058:blank-user' }
  );
  assert.equal(resC.dossier.generatedBy, '557058:blank-user');
});
