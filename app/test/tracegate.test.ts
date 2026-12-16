import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TraceGateService, TraceGateInputError, type TraceGateDeps } from '../src/services/tracegate';
import { StorageService, createMemoryKv } from '../src/services/storage';
import { JiraService } from '../src/services/jira';

const NOW = new Date('2026-12-16T12:00:00Z');

function issue(key = 'QA-1', over: any = {}): any {
  return {
    id: '10001',
    key,
    projectId: '1',
    projectKey: key.split('-')[0],
    summary: 'Change X',
    issueType: 'Task',
    status: 'In Progress',
    updatedAt: NOW.toISOString(),
    creatorAccountId: 'author',
    creatorDisplayName: 'Author',
    assigneeAccountId: 'dev',
    historicalAssignees: [{ accountId: 'dev', displayName: 'Dev' }],
    labels: [],
    linkedIssues: [],
    ...over,
  };
}

const twgStub = (authorTeams: any[] = [], approverTeams: any[] = []) => async () => ({
  source: 'rest-fallback' as const,
  queriesExecuted: 0,
  queriesWithData: 0,
  authorTeams,
  approverTeams,
  relatedWorkItems: [],
  linkedGoals: [],
  developmentArtifacts: [],
  sopOwners: [],
  downstreamSopPages: [],
  notes: [],
});

function make(over: Partial<TraceGateDeps> = {}) {
  const calls: Record<string, any[]> = { createPage: [], addComment: [] };
  const storage = new StorageService(createMemoryKv());
  let n = 0;
  const deps: TraceGateDeps = {
    jira: {
      getIssue: async (k: string) => issue(k),
      getUser: async (id: string) => ({ accountId: id, displayName: `User ${id}` }) as any,
      addComment: async (k: string, body: string) => {
        calls.addComment.push({ k, body });
        return {} as any;
      },
      searchKeys: async () => [],
      hasProjectPermission: async () => true,
    } as any,
    confluence: {
      listSpaces: async () => [{ id: '42', key: 'QMS', name: 'QMS' }] as any,
      getPage: async (id: string) => ({ id, title: `Page ${id}`, url: `https://x/wiki/${id}`, lastModifiedAt: NOW.toISOString() }) as any,
      createPage: async (p: any) => {
        calls.createPage.push(p);
        return { id: '900', url: 'https://x/wiki/900' } as any;
      },
    } as any,
    storage,
    twg: twgStub(),
    now: () => NOW,
    newId: () => `ev-${++n}`,
    ...over,
  };
  return { svc: new TraceGateService(deps), storage, calls };
}

const actor = (accountId: string) => ({ accountId, displayName: accountId });

test('rejects malformed issue keys before touching Jira', async () => {
  let touched = false;
  const { svc } = make({ jira: { getIssue: async () => { touched = true; return issue(); } } as any });
  await assert.rejects(svc.getIssueAssessment({ issueKey: 'qa 1; drop' } as any), TraceGateInputError);
  assert.equal(touched, false);
});

test('getIssueAssessment on a fresh issue returns default config and empty chain', async () => {
  const { svc } = make();
  const res = await svc.getIssueAssessment({ issueKey: 'qa-1' } as any);
  assert.equal(res.assessment.issue.key, 'QA-1');
  assert.equal(res.projectConfig.industryProfile, 'MEDTECH_HEALTHCARE');
  assert.deepEqual(res.dossiers, []);
  assert.ok(res.availableControls.length > 0);
});

test('saveIssueControlsAndFmea validates controls and 1-5 scores', async () => {
  const { svc } = make();
  await assert.rejects(
    svc.saveIssueControlsAndFmea({ issueKey: 'QA-1', controlIds: ['NOPE-1'], severity: 3, occurrence: 3, detection: 3 } as any, actor('author')),
    /Unknown control/
  );
  await assert.rejects(
    svc.saveIssueControlsAndFmea({ issueKey: 'QA-1', controlIds: [], severity: 6, occurrence: 3, detection: 3 } as any, actor('author')),
    /severity/
  );
  const res = await svc.saveIssueControlsAndFmea(
    { issueKey: 'QA-1', controlIds: ['cfr-11.10e'], severity: 2, occurrence: 2, detection: 2, mitigationPlan: 'm' } as any,
    actor('author')
  );
  assert.equal(res.assessment.issue.key, 'QA-1');
});

test('attachValidationEvidence rejects bad URL schemes and hashes the item', async () => {
  const { svc, storage } = make();
  await assert.rejects(
    svc.attachValidationEvidence({ issueKey: 'QA-1', evidenceType: 'OQ_TEST', title: 't', summary: 's', referenceUrl: 'javascript:alert(1)' } as any, actor('dev')),
    /referenceUrl/
  );
  await assert.rejects(
    svc.attachValidationEvidence({ issueKey: 'QA-1', evidenceType: 'BOGUS', title: 't', summary: 's' } as any, actor('dev')),
    /evidence type/
  );
  const { evidenceItem } = await svc.attachValidationEvidence(
    { issueKey: 'QA-1', evidenceType: 'OQ_TEST', title: 't', summary: 's', referenceUrl: 'https://ci/run/1' } as any,
    actor('dev')
  );
  assert.equal(evidenceItem.id, 'ev-1');
  assert.equal(evidenceItem.recordedBy, 'dev');
  assert.match(evidenceItem.sha256, /^[0-9a-f]{64}$/);
  assert.equal((await storage.getIssueRecord('QA-1')).evidenceItems.length, 1);
});

test('approval: requires FMEA, blocks self-approval, uses caller as approver', async () => {
  const { svc, storage } = make();
  const base = { issueKey: 'QA-1', reviewerRole: 'QA', rationale: 'ok' } as any;
  // no FMEA yet
  let r = await svc.approveChangeControl(base, actor('qa-lead'));
  assert.equal(r.ok, false);
  assert.match(r.error!, /FMEA/);
  await svc.saveIssueControlsAndFmea({ issueKey: 'QA-1', controlIds: [], severity: 2, occurrence: 2, detection: 2 } as any, actor('author'));
  // author and historical implementer cannot sign
  r = await svc.approveChangeControl(base, actor('author'));
  assert.equal(r.ok, false);
  r = await svc.approveChangeControl(base, actor('dev'));
  assert.equal(r.ok, false);
  assert.equal((await storage.getIssueRecord('QA-1')).approval, undefined);
  // approverAccountId in the request is ignored
  r = await svc.approveChangeControl({ ...base, approverAccountId: 'author' }, actor('qa-lead'));
  assert.equal(r.ok, true, r.error);
  assert.equal((await storage.getIssueRecord('QA-1')).approval?.approverAccountId, 'qa-lead');
});

test('strict SoD blocks same-team approval of a HIGH/CRITICAL change', async () => {
  const team = [{ id: 'team-a', name: 'A' }];
  const { svc } = make({ twg: twgStub(team, team) });
  await svc.saveIssueControlsAndFmea({ issueKey: 'QA-1', controlIds: [], severity: 5, occurrence: 5, detection: 5 } as any, actor('author'));
  const r = await svc.approveChangeControl({ issueKey: 'QA-1', reviewerRole: 'QA', rationale: 'ok' } as any, actor('peer'));
  assert.equal(r.ok, false);
});

test('changing FMEA after sign-off drops the approval', async () => {
  const { svc, storage } = make();
  await svc.saveIssueControlsAndFmea({ issueKey: 'QA-1', controlIds: [], severity: 2, occurrence: 2, detection: 2 } as any, actor('author'));
  const r = await svc.approveChangeControl({ issueKey: 'QA-1', reviewerRole: 'QA', rationale: 'ok' } as any, actor('qa-lead'));
  assert.equal(r.ok, true, r.error);
  await svc.saveIssueControlsAndFmea({ issueKey: 'QA-1', controlIds: [], severity: 4, occurrence: 2, detection: 2 } as any, actor('author'));
  assert.equal((await storage.getIssueRecord('QA-1')).approval, undefined);
});

test('dossier chain links digests, creates page + comment, and verifies', async () => {
  const { svc, calls } = make();
  const a = await svc.generateAuditDossier({ issueKey: 'QA-1', confluenceSpaceId: '42', postJiraComment: true } as any, actor('qa-lead'));
  assert.equal(a.dossier.confluencePageId, '900');
  assert.equal(calls.createPage.length, 1);
  assert.equal(calls.addComment.length, 1);
  assert.match(calls.addComment[0].body, /wiki\/900/);
  const b = await svc.generateAuditDossier({ issueKey: 'QA-2' } as any, actor('qa-lead'));
  assert.equal(b.dossier.previousDigest, a.dossier.sha256Digest);
  assert.equal(calls.createPage.length, 1);
  const v = await svc.verifyProjectDossierChain({ projectKey: 'qa' } as any);
  assert.equal(v.dossiers.length, 2);
  assert.equal(v.chainVerification.valid, true, JSON.stringify(v.chainVerification));
});

test('tampering with a stored dossier breaks verification', async () => {
  const { svc, storage } = make();
  await svc.generateAuditDossier({ issueKey: 'QA-1' } as any, actor('qa-lead'));
  await svc.generateAuditDossier({ issueKey: 'QA-1' } as any, actor('qa-lead'));
  const chain = await storage.listDossiers('QA');
  chain[0] = { ...chain[0], canonicalPayloadJson: chain[0].canonicalPayloadJson.replace('QA-1', 'QA-9') };
  await storage.replaceDossierChain('QA', chain);
  const v = await svc.verifyProjectDossierChain({ projectKey: 'QA' } as any);
  assert.equal(v.chainVerification.valid, false);
});

test('generateAuditDossier rejects a non-numeric space id without creating a page', async () => {
  const { svc, calls, storage } = make();
  await assert.rejects(svc.generateAuditDossier({ issueKey: 'QA-1', confluenceSpaceId: '../x' } as any, actor('q')), /numeric/);
  assert.equal(calls.createPage.length, 0);
  assert.equal((await storage.listDossiers('QA')).length, 0);
});

test('project config + audit center + SOP registration', async () => {
  const { svc } = make();
  await assert.rejects(svc.updateProjectConfig({ projectKey: 'QA', industryProfile: 'NOPE' } as any), /profile/);
  await assert.rejects(svc.updateProjectConfig({ projectKey: 'QA', defaultConfluenceSpaceId: 'abc' } as any), /numeric/);
  const { projectConfig } = await svc.updateProjectConfig({ projectKey: 'qa', defaultConfluenceSpaceId: '42', strictSodEnabled: false } as any);
  assert.equal(projectConfig.projectKey, 'QA');
  assert.equal(projectConfig.strictSodEnabled, false);

  await assert.rejects(svc.registerConfluenceSop({ pageId: '7', projectKey: 'QA', controlIds: ['X'] } as any, actor('qa')), /Unknown control/);
  const { registration } = await svc.registerConfluenceSop({ pageId: '7', projectKey: 'QA', controlIds: ['CFR-11.10E'], reviewCycleDays: 30 } as any, actor('qa'));
  assert.equal(registration.pageTitle, 'Page 7');
  const st = await svc.getConfluenceSopStatus({ pageId: '7' } as any);
  assert.equal(st.registration?.pageId, '7');
  assert.match(st.driftSummary, /Within review cycle/);
  assert.equal((await svc.getConfluenceSopStatus({ pageId: '8' } as any)).registration, null);

  await svc.attachValidationEvidence({ issueKey: 'QA-3', evidenceType: 'QA_REVIEW', title: 't', summary: 's' } as any, actor('dev'));
  const center = await svc.getProjectAuditCenter({ projectKey: 'QA' } as any);
  assert.equal(center.projectConfig.defaultConfluenceSpaceId, '42');
  assert.equal(center.spaces.length, 1);
  assert.ok(center.matrix);
});

test('project config and seed require project admin (fail closed)', async () => {
  const base = make().svc;
  void base;
  const denied = make({ jira: { getIssue: async (k: string) => issue(k), searchKeys: async () => [], hasProjectPermission: async () => false } as any }).svc;
  await assert.rejects(denied.updateProjectConfig({ projectKey: 'QA', strictSodEnabled: false } as any), /admin/);
  await assert.rejects(denied.seedDemoWorkspace({ projectKey: 'QA' } as any, actor('x')), /admin/);
  const throwing = make({ jira: { searchKeys: async () => [], hasProjectPermission: async () => { throw new Error('403'); } } as any }).svc;
  await assert.rejects(throwing.updateProjectConfig({ projectKey: 'QA' } as any), /admin/);
  const missing = make({ jira: { searchKeys: async () => [] } as any }).svc;
  await assert.rejects(missing.updateProjectConfig({ projectKey: 'QA' } as any), /admin/);
});

test('seedDemoWorkspace creates three labelled issues once, then is idempotent', async () => {
  const created: any[] = [];
  let seeded: string[] = [];
  const jira: any = {
    getIssue: async (k: string) => issue(k),
    getUser: async (id: string) => ({ accountId: id, displayName: id }),
    addComment: async () => undefined,
    searchKeys: async (jql: string) => (jql.includes('labels = "tracegate-demo"') ? seeded : []),
    hasProjectPermission: async () => true,
    getProject: async () => ({ id: '1', key: 'QA', name: 'QA' }),
    getStandardIssueTypeId: async () => '10',
    createIssue: async (p: any) => {
      created.push(p);
      return { id: String(100 + created.length), key: `QA-${100 + created.length}` };
    },
  };
  const { svc, storage } = make({ jira });
  const res = await svc.seedDemoWorkspace({ projectKey: 'qa', industryProfile: 'FINANCIAL_SERVICES' } as any, actor('admin'));
  assert.deepEqual(res.seededIssueKeys, ['QA-101', 'QA-102', 'QA-103']);
  assert.ok(created.every((p) => p.labels.includes('tracegate-demo') && p.projectId === '1'));
  assert.equal((await storage.getProjectConfig('QA')).industryProfile, 'FINANCIAL_SERVICES');
  const ready = await storage.getIssueRecord('QA-101');
  assert.equal(ready.evidenceItems.length, 2);
  assert.deepEqual(ready.evidenceItems.map((e) => e.evidenceType), ['OQ_TEST', 'CI_PR_CHECK']);
  assert.ok(ready.evidenceItems.every((e) => /^[0-9a-f]{64}$/.test(e.sha256)));
  assert.ok(ready.fmea && ready.controlIds.length === 2);
  const blocked = await storage.getIssueRecord('QA-102');
  assert.equal(blocked.fmea?.rpn, 60);
  assert.equal((await storage.getIssueRecord('QA-103')).fmea, undefined);
  assert.deepEqual(await storage.listProjectIssueKeys('QA'), ['QA-101', 'QA-102', 'QA-103']);
  seeded = res.seededIssueKeys;
  const again = await svc.seedDemoWorkspace({ projectKey: 'QA' } as any, actor('admin'));
  assert.equal(created.length, 3);
  assert.match(again.summary, /already seeded/);
  await assert.rejects(svc.seedDemoWorkspace({ projectKey: 'QA" OR 1=1' } as any, actor('admin')), TraceGateInputError);
});

test('verifySegregationOfDuties defaults to actor or recorded approver and honors explicit approverAccountId', async () => {
  const { svc } = make();
  // Default to actor when unapproved: author self-check fails hard
  const selfCheck = await svc.verifySegregationOfDuties({ issueKey: 'QA-1' }, actor('author'));
  assert.equal(selfCheck.sod.status, 'SELF_APPROVAL_VIOLATION');
  assert.equal(selfCheck.sod.approverAccountId, 'author');

  // Explicit independent approver passes
  const extCheck = await svc.verifySegregationOfDuties({ issueKey: 'QA-1', approverAccountId: 'qa-lead' }, actor('author'));
  assert.equal(extCheck.sod.status, 'VERIFIED_INDEPENDENT');
  assert.equal(extCheck.sod.approverAccountId, 'qa-lead');

  // Once approved, omitting approverAccountId inspects the recorded approver
  await svc.saveIssueControlsAndFmea({ issueKey: 'QA-1', controlIds: [], severity: 2, occurrence: 2, detection: 2 } as any, actor('author'));
  await svc.approveChangeControl({ issueKey: 'QA-1', reviewerRole: 'QA', rationale: 'ok' } as any, actor('qa-lead'));
  const recordedCheck = await svc.verifySegregationOfDuties({ issueKey: 'QA-1' }, actor('author'));
  assert.equal(recordedCheck.sod.status, 'VERIFIED_INDEPENDENT');
  assert.equal(recordedCheck.sod.approverAccountId, 'qa-lead');
});

test('updateProjectConfig clears defaultConfluenceSpaceId with empty string and dossier honors explicit empty override', async () => {
  const { svc, calls } = make();
  await svc.updateProjectConfig({ projectKey: 'QA', defaultConfluenceSpaceId: '42' } as any);
  // Explicit empty string skips Confluence even when project default is set
  const kvsOnly = await svc.generateAuditDossier({ issueKey: 'QA-1', confluenceSpaceId: '' } as any, actor('qa-lead'));
  assert.equal(kvsOnly.dossier.confluencePageId, undefined);
  assert.equal(calls.createPage.length, 0);

  // Undefined falls back to project default
  const withDefault = await svc.generateAuditDossier({ issueKey: 'QA-1' } as any, actor('qa-lead'));
  assert.equal(withDefault.dossier.confluencePageId, '900');
  assert.equal(calls.createPage.length, 1);

  // Clearing defaultConfluenceSpaceId with empty string persists undefined
  const cleared = await svc.updateProjectConfig({ projectKey: 'QA', defaultConfluenceSpaceId: '' } as any);
  assert.equal(cleared.projectConfig.defaultConfluenceSpaceId, undefined);
});

test('JiraService.hasProjectPermission accepts any granted permission in comma-separated list', async () => {
  const seenUrls: string[] = [];
  const req = async (url: any) => {
    seenUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          permissions: {
            ADMINISTER_PROJECTS: { havePermission: false },
            ADMINISTER: { havePermission: true },
          },
        }),
    } as any;
  };
  const jira = new JiraService(req);
  assert.equal(await jira.hasProjectPermission('QA', 'ADMINISTER_PROJECTS,ADMINISTER'), true);
  assert.equal(await jira.hasProjectPermission('QA', 'ADMINISTER_PROJECTS'), false);
  assert.equal(seenUrls.length, 2);
});
