import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ari, ariTail, collectNodes, fetchTwgContext, normalizeDevType, TWG_QUERIES, type GraphRequester } from '../src/services/twg';

const CLOUD = 'c6400dbc-2f1f-4c32-be37-65cb43be0a9a';

const issue: any = {
  id: '10001',
  key: 'QA-1',
  projectId: '1',
  projectKey: 'QA',
  summary: 's',
  issueType: 'Task',
  status: 'Open',
  updatedAt: new Date(0).toISOString(),
  creatorAccountId: 'author',
  historicalAssignees: [],
  labels: [],
  linkedIssues: [{ id: '20', key: 'QA-20', title: 'rest link', relationship: 'blocks' }],
};

const ok = (body: any) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
// Live TWG shape: curated query is a root field, edges[].node is a union with __typename.
const edges = (op: string, nodes: any[]) => ({ [op.replace(/^tracegate_/, '')]: { edges: nodes.map((node) => ({ cursor: 'c', node })) } });

test('collectNodes walks edges and nodes', () => {
  const n = collectNodes({ a: { edges: [{ node: { id: 1 } }] }, b: { nodes: [{ id: 2 }] } });
  assert.deepEqual(n.map((x) => x.id).sort(), [1, 2]);
});

test('normalizeDevType', () => {
  assert.equal(normalizeDevType('pull-request'), 'PULL_REQUEST');
  assert.equal(normalizeDevType('DeploymentSummary'), 'DEPLOYMENT');
  assert.equal(normalizeDevType('weird'), 'OTHER');
});

test('full teamwork-graph context when every query returns data (live SDL shapes, ARI args)', async () => {
  const seen: Record<string, any> = {};
  const req: GraphRequester = async (_q, vars, op) => {
    seen[op! + (vars.userId ?? '')] = vars;
    switch (op) {
      case 'tracegate_atlassianUserInTeams': {
        const who = String(vars.userId).endsWith('/author') ? 'a' : 'b';
        return ok({ data: edges(op, [{ __typename: 'AtlassianTeam', id: `ari:cloud:identity::team/team-${who}`, displayName: `T-${who}` }]) });
      }
      case 'tracegate_jiraWorkItemHierarchy':
        assert.equal(vars.id, ari.issue(CLOUD, '10001'));
        return ok({
          data: edges(op, [
            { __typename: 'JiraWorkItem', id: ari.issue(CLOUD, '20'), issueId: '20', key: 'QA-20' },
            { __typename: 'JiraWorkItem', id: ari.issue(CLOUD, '30'), issueId: '30', key: 'QA-30', summary: 'child', status: { name: 'Open' } },
          ]),
        });
      case 'tracegate_jiraWorkItemDevelopmentArtifacts':
        return ok({ data: edges(op, [{ __typename: 'ExternalPullRequest', id: 'pr1', title: 'PR', status: 'MERGED', url: 'https://x' }, { __typename: 'ExternalCommit', id: 'c1', message: 'fix', displayName: 'abc123' }]) });
      case 'tracegate_jiraWorkItemGoals':
        return ok({ data: edges(op, [{ __typename: 'AtlassianGoal', id: 'g1', name: 'Goal', archived: false, goalType: { name: 'Goal' } }]) });
      case 'tracegate_confluencePageOwners':
        assert.equal(vars.id, ari.page(CLOUD, '555'));
        return ok({ data: edges(op, [{ __typename: 'AtlassianUser', id: ari.user('own1'), accountId: 'own1', name: 'Owner One' }]) });
      case 'tracegate_confluencePageLinkedConfluencePages':
        return ok({ data: edges(op, [{ __typename: 'ConfluencePage', id: ari.page(CLOUD, '777'), pageId: '777', title: 'Downstream SOP' }]) });
      default:
        return ok({ data: {} });
    }
  };
  const ctx = await fetchTwgContext({ issue, approverAccountId: 'qa', sopPageIds: ['555'], cloudId: CLOUD, request: req });
  assert.equal(ctx.source, 'teamwork-graph');
  assert.equal(ctx.queriesExecuted, 7);
  assert.ok(seen['tracegate_atlassianUserInTeamsari:cloud:identity::user/author']);
  assert.deepEqual(ctx.authorTeams.map((t) => t.name), ['T-a']);
  assert.deepEqual(ctx.approverTeams.map((t) => t.name), ['T-b']);
  assert.deepEqual(ctx.relatedWorkItems.map((r) => r.id), ['30']); // REST link 20 deduped
  assert.equal(ctx.relatedWorkItems[0].status, 'Open');
  assert.equal(ctx.developmentArtifacts[0].type, 'PULL_REQUEST');
  assert.equal(ctx.developmentArtifacts[0].state, 'MERGED');
  assert.equal(ctx.developmentArtifacts[1].type, 'COMMIT');
  assert.deepEqual(ctx.sopOwners, [{ accountId: 'own1', displayName: 'Owner One', pageId: '555' }]);
  assert.deepEqual(ctx.downstreamSopPages, [{ pageId: '777', title: 'Downstream SOP' }]);
});

test('query text matches live SDL rules (no graphStore wrapper, userId arg, union fragments)', () => {
  for (const q of Object.values(TWG_QUERIES)) {
    assert.ok(!q.includes('graphStore'));
    assert.ok(q.includes('__typename'));
    assert.ok(q.includes('first: 25'));
  }
  assert.ok(TWG_QUERIES.atlassianUserInTeams.includes('userId: $userId'));
  assert.equal(ariTail('ari:cloud:confluence:x:page/42'), '42');
  assert.equal(ariTail('42'), '42');
});

test('without cloudId only team queries run and a note explains why', async () => {
  const ops: string[] = [];
  const req: GraphRequester = async (_q, _v, op) => {
    ops.push(op!);
    return ok({ data: edges(op!, [{ __typename: 'AtlassianTeam', id: 't', displayName: 'T' }]) });
  };
  const ctx = await fetchTwgContext({ issue, sopPageIds: ['555'], request: req });
  assert.deepEqual(ops, ['tracegate_atlassianUserInTeams']);
  assert.ok(ctx.notes.some((n) => n.includes('cloudId')));
});

test('partial failure yields hybrid-fallback with notes', async () => {
  const req: GraphRequester = async (_q, _v, op) => {
    if (op === 'tracegate_jiraWorkItemGoals') throw new Error('boom');
    if (op === 'tracegate_jiraWorkItemHierarchy') return { ok: false, status: 403, json: async () => ({}), text: async () => '' };
    if (op === 'tracegate_atlassianUserInTeams') return ok({ errors: [{ message: 'scope missing' }] });
    return ok({ data: edges(op!, [{ __typename: 'ExternalBuild', id: 'd1', state: 'SUCCESSFUL' }]) });
  };
  const ctx = await fetchTwgContext({ issue, cloudId: CLOUD, request: req });
  assert.equal(ctx.source, 'hybrid-fallback');
  assert.equal(ctx.queriesWithData, 1);
  assert.ok(ctx.notes.some((n) => n.includes('boom')));
  assert.ok(ctx.notes.some((n) => n.includes('403')));
  assert.ok(ctx.notes.some((n) => n.includes('scope missing')));
});

test('all failing yields rest-fallback; disabled short-circuits', async () => {
  const req: GraphRequester = async () => {
    throw new Error('EAP');
  };
  const ctx = await fetchTwgContext({ issue, request: req });
  assert.equal(ctx.source, 'rest-fallback');
  assert.equal(ctx.relatedWorkItems.length, 0);
  const off = await fetchTwgContext({ issue, request: req, enabled: false });
  assert.equal(off.queriesExecuted, 0);
});

test('self-approver reuses author teams and skips second lookup', async () => {
  let calls = 0;
  const req: GraphRequester = async (_q, _v, op) => {
    if (op === 'tracegate_atlassianUserInTeams') calls++;
    return ok({ data: edges(op!, [{ __typename: 'AtlassianTeam', id: 'team-a', displayName: 'A' }]) });
  };
  const ctx = await fetchTwgContext({ issue, approverAccountId: 'author', cloudId: CLOUD, request: req });
  assert.equal(calls, 1);
  assert.deepEqual(ctx.approverTeams, ctx.authorTeams);
});
