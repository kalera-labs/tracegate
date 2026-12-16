import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildResolvers, RESOLVER_NAMES, actorFrom, TraceGateAuthError } from '../src/resolvers/index';
import { buildActions, splitList, cloudIdOf, accountIdOf } from '../src/actions/index';
import { TraceGateInputError } from '../src/services/tracegate';

function fakeService(over: Record<string, any> = {}) {
  const calls: { method: string; args: any[]; cloudId?: string }[] = [];
  let lastCloud: string | undefined;
  const base: Record<string, any> = {
    getIssueAssessment: async () => ({ assessment: { issue: { key: 'QA-1' } }, profile: { name: 'Med' }, dossiers: [1, 2], chainVerification: { ok: true } }),
    assess: async () => ({ assessment: { issue: { key: 'QA-1' }, sod: { ok: true }, twgContext: { source: 'graph' } } }),
    verifySegregationOfDuties: async (req: any, act: any) => ({ issueKey: req.issueKey, sod: { status: 'PASS', approverAccountId: req.approverAccountId ?? act.accountId }, twgSource: 'graph' }),
    getProjectAuditCenter: async () => ({ matrix: [], projectConfig: {} }),
    saveIssueControlsAndFmea: async () => ({ rpn: 10 }),
    attachValidationEvidence: async () => ({ id: 'e1' }),
    approveChangeControl: async () => ({ ok: false, reason: 'SoD' }),
    generateAuditDossier: async () => ({ pageId: 'p1' }),
    verifyProjectDossierChain: async () => ({ ok: true }),
    updateProjectConfig: async () => ({ ok: true }),
    seedDemoWorkspace: async () => ({ created: 1 }),
    getConfluenceSopStatus: async () => ({ sops: [] }),
    registerConfluenceSop: async () => ({ ok: true }),
    ...over,
  };
  const svc: any = {};
  for (const [k, fn] of Object.entries(base)) {
    svc[k] = async (...args: any[]) => {
      calls.push({ method: k, args, cloudId: lastCloud });
      return fn(...args);
    };
  }
  const factory = ({ cloudId }: { cloudId?: string }) => {
    lastCloud = cloudId;
    return svc;
  };
  return { factory, calls };
}

const CTX = { accountId: 'u1', cloudId: 'cloud-1' };

test('RESOLVER_NAMES covers every handler', () => {
  const { factory } = fakeService();
  const h = buildResolvers(factory as any);
  assert.deepEqual(Object.keys(h).sort(), [...RESOLVER_NAMES].sort());
  assert.equal(RESOLVER_NAMES.length, 11);
});

test('actorFrom rejects anonymous and unidentified', () => {
  assert.throws(() => actorFrom(undefined), TraceGateAuthError);
  assert.throws(() => actorFrom({ accountId: 'unidentified' }), TraceGateAuthError);
  assert.deepEqual(actorFrom({ accountId: ' u1 ' }), { accountId: 'u1' });
});

test('every resolver requires a signed-in user and never calls the service otherwise', async () => {
  const { factory, calls } = fakeService();
  const h = buildResolvers(factory as any);
  for (const name of RESOLVER_NAMES) {
    await assert.rejects((h as any)[name]({}, { cloudId: 'c' }), /signed-in/);
  }
  assert.equal(calls.length, 0);
});

test('resolvers pass cloudId to the factory and actor to mutating methods', async () => {
  const { factory, calls } = fakeService();
  const h = buildResolvers(factory as any);
  await h.approveChangeControl({ issueKey: 'QA-1', reviewerRole: 'QA', rationale: 'ok' } as any, CTX);
  await h.getIssueAssessment(undefined as any, CTX);
  assert.equal(calls[0].cloudId, 'cloud-1');
  assert.deepEqual(calls[0].args[1], { accountId: 'u1' });
  assert.deepEqual(calls[1].args[0], {}); // undefined payload normalised
});

test('resolver errors: input errors verbatim, 403/404 mapped, internals hidden', async () => {
  const orig = console.error;
  console.error = () => {};
  try {
    const mk = (err: any) => buildResolvers(fakeService({ getIssueAssessment: async () => { throw err; } }).factory as any);
    await assert.rejects(mk(new TraceGateInputError('Bad issue key')).getIssueAssessment({} as any, CTX), /^Error: Bad issue key$/);
    await assert.rejects(mk(Object.assign(new Error('x'), { status: 403 })).getIssueAssessment({} as any, CTX), /permission/);
    await assert.rejects(mk(Object.assign(new Error('x'), { status: 404 })).getIssueAssessment({} as any, CTX), /not found/);
    await assert.rejects(mk(new Error('token=SECRET at /internal')).getIssueAssessment({} as any, CTX), (e: any) => !/SECRET/.test(e.message) && /retry/.test(e.message));
  } finally {
    console.error = orig;
  }
});

test('splitList / cloudIdOf / accountIdOf', () => {
  assert.deepEqual(splitList('ISO13485-7.3, 21CFR11.10(e);\nX'), ['ISO13485-7.3', '21CFR11.10(e)', 'X']);
  assert.deepEqual(splitList(['a', ' ', 'b']), ['a', 'b']);
  assert.deepEqual(splitList(undefined), []);
  assert.equal(cloudIdOf({ context: { cloudId: 'p' } }, { cloudId: 'r' }), 'p');
  assert.equal(cloudIdOf({}, { installContext: 'ari:cloud:jira::site/abc-123' }), 'abc-123');
  assert.equal(accountIdOf({ context: { accountId: 'spoof' } }, { principal: { accountId: 'real' } }), 'real');
});

test('actions: no user -> ok:false without calling service', async () => {
  const { factory, calls } = fakeService();
  const a = buildActions(factory as any);
  const res = await a.assessChangeControlAction({ issueKey: 'QA-1' }, {});
  assert.equal(res.ok, false);
  assert.match(String(res.error), /signed-in/);
  assert.equal(calls.length, 0);
});

test('actions: approver is always the invoking user, list inputs split', async () => {
  const { factory, calls } = fakeService();
  const a = buildActions(factory as any);
  const rc = { principal: { accountId: 'real' }, cloudId: 'c1' };
  const res = await a.approveChangeAction({ issueKey: 'QA-1', approverAccountId: 'someone-else', rationale: 'r' }, rc);
  assert.equal(res.ok, false); // service said SoD blocked; must not be overwritten by wrapper
  assert.deepEqual(calls[0].args[1], { accountId: 'real' });
  assert.equal(calls[0].cloudId, 'c1');
  await a.recordFmeaAction({ issueKey: 'QA-1', controlIds: 'A, B', severity: '5', occurrence: 2, detection: '3', mitigationPlan: 'm' }, rc);
  assert.deepEqual(calls[1].args[0].controlIds, ['A', 'B']);
  assert.equal(calls[1].args[0].severity, 5);
  await a.generateDossierAction({ issueKey: 'QA-1', postJiraComment: 'no' }, rc);
  assert.equal(calls[2].args[0].postJiraComment, false);
});

test('actions: assess returns summary fields', async () => {
  const { factory } = fakeService();
  const a = buildActions(factory as any);
  const res = await a.assessChangeControlAction({ issueKey: 'QA-1' }, { accountId: 'u' });
  assert.equal(res.ok, true);
  assert.equal(res.profileName, 'Med');
  assert.equal(res.dossierCount, 2);
});

test('actions: verifySodAction delegates to verifySegregationOfDuties with actor and optional approver', async () => {
  const { factory, calls } = fakeService();
  const a = buildActions(factory as any);
  const res = await a.verifySodAction({ issueKey: 'QA-1', approverAccountId: 'qa-2' }, { principal: { accountId: 'u1' }, cloudId: 'c1' });
  assert.equal(res.ok, true);
  assert.equal((res as any).sod.approverAccountId, 'qa-2');
  assert.equal(calls[0].method, 'verifySegregationOfDuties');
  assert.deepEqual(calls[0].args[1], { accountId: 'u1' });
});
