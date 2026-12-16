import api from '@forge/api';
import type {
  GraphDevArtifact,
  GraphGoal,
  GraphRelatedItem,
  JiraIssueSnapshot,
  TeamInfo,
  TwgContextSnapshot,
} from '../domain/types';
import type { HttpResponseLike } from './http';

/**
 * Teamwork Graph enrichment layer.
 *
 * Every query is optional. A failure (EAP scope missing, unindexed item, schema
 * drift) is recorded in `notes` and never reaches the caller. The REST snapshot
 * is still the primary source of truth for SoD.
 *
 * NOTE: the exact query text has to be confirmed against the live dev site
 * (luci's Day-1 spike). The queries are kept in one table (`TWG_QUERIES`), so
 * changing one means editing a string, not code. The response parsers are
 * deliberately tolerant: they walk `edges[].node` / `nodes[]` wherever those
 * appear in the payload.
 */

export type GraphRequester = (
  query: string,
  variables: Record<string, unknown>,
  operationName?: string
) => Promise<HttpResponseLike>;

export function forgeGraphRequester(): GraphRequester {
  return async (query, variables, operationName) =>
    (await api.asUser().requestTeamworkGraph(query, variables, operationName)) as unknown as HttpResponseLike;
}

export type TwgQueryName =
  | 'atlassianUserInTeams'
  | 'jiraWorkItemHierarchy'
  | 'jiraWorkItemDevelopmentArtifacts'
  | 'jiraWorkItemGoals'
  | 'confluencePageOwners'
  | 'confluencePageLinkedConfluencePages';

/** Query text verified against the live TWG SDL (/gateway/api/graphql/twg/schema), 2026-12-16. */
export const TWG_QUERIES: Record<TwgQueryName, string> = {
  atlassianUserInTeams: `query tracegate_atlassianUserInTeams($userId: ID!) {
  atlassianUserInTeams(userId: $userId, first: 25) {
    edges { node { __typename ... on AtlassianTeam { id displayName description } } }
  }
}`,
  jiraWorkItemHierarchy: `query tracegate_jiraWorkItemHierarchy($id: ID!) {
  jiraWorkItemHierarchy(id: $id, first: 25) {
    edges { node { __typename ... on JiraWorkItem { id issueId key summary webUrl status { name } } } }
  }
}`,
  jiraWorkItemDevelopmentArtifacts: `query tracegate_jiraWorkItemDevelopmentArtifacts($id: ID!) {
  jiraWorkItemDevelopmentArtifacts(id: $id, first: 25) {
    edges {
      node {
        __typename
        ... on ExternalPullRequest { id title displayName url status containerId }
        ... on ExternalCommit { id message displayName url containerId }
        ... on ExternalBranch { id name displayName url containerId }
        ... on ExternalBuild { id displayName state url containerId }
        ... on ExternalDeployment { id displayName label state url containerId }
        ... on ExternalDesign { id displayName status url }
        ... on ExternalRepository { id name displayName url }
      }
    }
  }
}`,
  jiraWorkItemGoals: `query tracegate_jiraWorkItemGoals($id: ID!) {
  jiraWorkItemGoals(id: $id, first: 25) {
    edges { node { __typename ... on AtlassianGoal { id key name url archived goalType { name } } } }
  }
}`,
  confluencePageOwners: `query tracegate_confluencePageOwners($id: ID!) {
  confluencePageOwners(id: $id, first: 25) {
    edges { node { __typename ... on AtlassianUser { id accountId name } } }
  }
}`,
  confluencePageLinkedConfluencePages: `query tracegate_confluencePageLinkedConfluencePages($id: ID!) {
  confluencePageLinkedConfluencePages(id: $id, first: 25) {
    edges { node { __typename ... on ConfluencePage { id pageId title webUrl } } }
  }
}`,
};

/** Variable name per query (atlassianUserInTeams takes `userId`, the rest `id`). */
export const TWG_VAR: Record<TwgQueryName, string> = {
  atlassianUserInTeams: 'userId',
  jiraWorkItemHierarchy: 'id',
  jiraWorkItemDevelopmentArtifacts: 'id',
  jiraWorkItemGoals: 'id',
  confluencePageOwners: 'id',
  confluencePageLinkedConfluencePages: 'id',
};

/** All TWG arguments are ARIs, not raw IDs. */
export const ari = {
  user: (accountId: string) => `ari:cloud:identity::user/${accountId}`,
  issue: (cloudId: string, issueId: string) => `ari:cloud:jira:${cloudId}:issue/${issueId}`,
  page: (cloudId: string, pageId: string) => `ari:cloud:confluence:${cloudId}:page/${pageId}`,
};

/** Extract the trailing resource id from an ARI (`.../page/123` -> `123`); returns input if not an ARI. */
export function ariTail(v: string | undefined): string | undefined {
  if (!v) return v;
  if (!v.startsWith('ari:')) return v;
  const i = v.lastIndexOf('/');
  return i >= 0 ? v.slice(i + 1) : v;
}

/** Collect node objects from any `edges[].node` / `nodes[]` array in a GraphQL payload. */
export function collectNodes(payload: unknown, maxDepth = 8): Array<Record<string, any>> {
  const out: Array<Record<string, any>> = [];
  const walk = (value: any, depth: number, edge?: Record<string, any>) => {
    if (value == null || depth > maxDepth || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const v of value) walk(v, depth + 1);
      return;
    }
    if (Array.isArray(value.edges)) {
      for (const e of value.edges) {
        if (e && typeof e === 'object' && e.node && typeof e.node === 'object') {
          out.push({ ...e.node, __edge: { ...e, node: undefined } });
        }
      }
      return;
    }
    if (Array.isArray(value.nodes)) {
      for (const n of value.nodes) if (n && typeof n === 'object') out.push(n);
      return;
    }
    for (const k of Object.keys(value)) walk(value[k], depth + 1, edge);
  };
  walk(payload, 0);
  return out;
}

const str = (v: unknown): string | undefined => (v == null || v === '' ? undefined : String(v));

const DEV_TYPES: GraphDevArtifact['type'][] = ['PULL_REQUEST', 'COMMIT', 'DEPLOYMENT', 'BUILD', 'DESIGN'];
export function normalizeDevType(raw: unknown): GraphDevArtifact['type'] {
  const t = String(raw ?? '')
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (DEV_TYPES.includes(t as GraphDevArtifact['type'])) return t as GraphDevArtifact['type'];
  if (t.includes('PULL') || t === 'PR') return 'PULL_REQUEST';
  if (t.includes('COMMIT')) return 'COMMIT';
  if (t.includes('DEPLOY')) return 'DEPLOYMENT';
  if (t.includes('BUILD') || t.includes('PIPELINE')) return 'BUILD';
  if (t.includes('DESIGN')) return 'DESIGN';
  return 'OTHER';
}

export const parseTeams = (payload: unknown): TeamInfo[] =>
  dedupe(
    collectNodes(payload)
      .map((n) => ({ ari: str(n.ari) ?? str(n.id) ?? '', name: str(n.displayName) ?? str(n.name) ?? 'Unnamed team' }))
      .filter((t) => t.ari),
    (t) => t.ari
  );

export const parseRelated = (payload: unknown): GraphRelatedItem[] =>
  dedupe(
    collectNodes(payload)
      .map((n) => ({
        id: str(n.issueId) ?? ariTail(str(n.id)) ?? '',
        key: str(n.key),
        title: str(n.title) ?? str(n.summary) ?? str(n.key) ?? str(n.id) ?? '',
        relationship: str(n.__edge?.relationship) ?? str(n.relationship) ?? 'hierarchy',
        status: str(typeof n.status === 'object' ? n.status?.name : n.status),
      }))
      .filter((r) => r.id),
    (r) => r.id
  );

export const parseGoals = (payload: unknown): GraphGoal[] =>
  dedupe(
    collectNodes(payload)
      .map((n) => ({
        id: str(n.id) ?? '',
        name: str(n.name) ?? str(n.title) ?? 'Goal',
        status: str(n.status) ?? (n.archived === true ? 'ARCHIVED' : str(n.goalType?.name)),
      }))
      .filter((g) => g.id),
    (g) => g.id
  );

export const parseDevArtifacts = (payload: unknown): GraphDevArtifact[] =>
  dedupe(
    collectNodes(payload)
      .map((n) => ({
        id: str(n.id) ?? '',
        type: normalizeDevType(n.type ?? n.__typename),
        title: str(n.title) ?? str(n.displayName) ?? str(n.name) ?? str(n.message) ?? str(n.label) ?? str(n.id) ?? '',
        url: str(n.url),
        state: str(n.state) ?? str(n.status),
      }))
      .filter((d) => d.id),
    (d) => d.id
  );

function dedupe<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Map<string, T>();
  for (const item of items) if (!seen.has(key(item))) seen.set(key(item), item);
  return [...seen.values()];
}

export interface TwgRunner {
  executed: number;
  withData: number;
  notes: string[];
  run<T>(name: TwgQueryName, id: string, parse: (data: unknown) => T[]): Promise<T[]>;
}

export function createRunner(request: GraphRequester, timeoutMs = 4000): TwgRunner {
  const runner: TwgRunner = {
    executed: 0,
    withData: 0,
    notes: [],
    async run(name, id, parse) {
      runner.executed += 1;
      try {
        const res = await withTimeout(request(TWG_QUERIES[name], { [TWG_VAR[name]]: id }, `tracegate_${name}`), timeoutMs);
        if (!res.ok) {
          runner.notes.push(`${name}: HTTP ${res.status}`);
          return [];
        }
        const body = await res.json();
        if (Array.isArray(body?.errors) && body.errors.length > 0) {
          const msg = String(body.errors[0]?.message ?? 'error').slice(0, 160);
          runner.notes.push(`${name}: ${msg}`);
          if (!body.data) return [];
        }
        const items = parse(body?.data);
        if (items.length > 0) runner.withData += 1;
        return items;
      } catch (err) {
        runner.notes.push(`${name}: ${String((err as Error)?.message ?? err).slice(0, 160)}`);
        return [];
      }
    },
  };
  return runner;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

export function emptyTwgContext(note?: string): TwgContextSnapshot {
  return {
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
    notes: note ? [note] : [],
  };
}

export interface FetchTwgParams {
  issue: JiraIssueSnapshot;
  /** Approver to compare teams against (optional: panel views have no approver yet). */
  approverAccountId?: string;
  /** Confluence SOP page IDs linked to the change (optional). */
  sopPageIds?: string[];
  /** Site cloudId (Forge context.cloudId). Required for issue/page ARIs; without it only team queries run. */
  cloudId?: string;
  request?: GraphRequester;
  enabled?: boolean;
}

/**
 * Build the Teamwork Graph context for one change. Queries run in parallel and
 * each one fails on its own. `source`: 'teamwork-graph' when every query
 * returned data, 'hybrid-fallback' when only some did, 'rest-fallback' when none did.
 */
export async function fetchTwgContext(params: FetchTwgParams): Promise<TwgContextSnapshot> {
  const { issue, approverAccountId, sopPageIds = [], enabled = true, cloudId } = params;
  if (!enabled) return emptyTwgContext('Teamwork Graph enrichment disabled; REST changelog only.');
  let request = params.request;
  if (!request) {
    try {
      request = forgeGraphRequester();
    } catch (err) {
      return emptyTwgContext(`Teamwork Graph unavailable: ${String((err as Error)?.message ?? err)}`);
    }
  }
  const r = createRunner(request);
  const author = issue.creatorAccountId;
  const pages = cloudId ? sopPageIds.slice(0, 5) : [];
  const issueAri = cloudId && issue.id ? ari.issue(cloudId, issue.id) : undefined;

  const [authorTeams, approverTeams, related, devArtifacts, goals, ownersPerPage, linkedPerPage] = await Promise.all([
    author ? r.run('atlassianUserInTeams', ari.user(author), parseTeams) : Promise.resolve([] as TeamInfo[]),
    approverAccountId && approverAccountId !== author
      ? r.run('atlassianUserInTeams', ari.user(approverAccountId), parseTeams)
      : Promise.resolve([] as TeamInfo[]),
    issueAri ? r.run('jiraWorkItemHierarchy', issueAri, parseRelated) : Promise.resolve([]),
    issueAri ? r.run('jiraWorkItemDevelopmentArtifacts', issueAri, parseDevArtifacts) : Promise.resolve([]),
    issueAri ? r.run('jiraWorkItemGoals', issueAri, parseGoals) : Promise.resolve([]),
    Promise.all(
      pages.map(async (pageId) =>
        (
          await r.run('confluencePageOwners', ari.page(cloudId!, pageId), (d) =>
            collectNodes(d).map((n) => ({
              accountId: str(n.accountId) ?? ariTail(str(n.id)),
              displayName: str(n.displayName) ?? str(n.name) ?? 'Unknown owner',
              pageId,
            }))
          )
        )
      )
    ),
    Promise.all(
      pages.map((pageId) =>
        r.run('confluencePageLinkedConfluencePages', ari.page(cloudId!, pageId), (d) =>
          collectNodes(d)
            .map((n) => ({ pageId: str(n.pageId) ?? ariTail(str(n.id)) ?? '', title: str(n.title) ?? 'Untitled page' }))
            .filter((p) => p.pageId)
        )
      )
    ),
  ]);

  // Approver identical to author: SoD is decided by REST, so reuse the author's teams.
  const effectiveApproverTeams = approverAccountId && approverAccountId === author ? authorTeams : approverTeams;

  // Don't double-count work items REST already returned as issue links.
  const restIds = new Set(issue.linkedIssues.map((l) => l.id));
  const relatedWorkItems = related.filter((x) => !restIds.has(x.id) && x.id !== issue.id);

  const source: TwgContextSnapshot['source'] =
    r.executed > 0 && r.withData === r.executed ? 'teamwork-graph' : r.withData > 0 ? 'hybrid-fallback' : 'rest-fallback';

  const notes = [...r.notes];
  if (!cloudId) notes.push('No cloudId in context; Jira/Confluence graph queries skipped (team queries only).');
  if (source === 'rest-fallback') notes.push('No Teamwork Graph data returned; readiness uses Jira REST changelog only.');

  return {
    source,
    queriesExecuted: r.executed,
    queriesWithData: r.withData,
    authorTeams,
    approverTeams: effectiveApproverTeams,
    relatedWorkItems,
    linkedGoals: goals,
    developmentArtifacts: devArtifacts,
    sopOwners: dedupe(ownersPerPage.flat(), (o) => `${o.pageId}:${o.accountId ?? o.displayName}`),
    downstreamSopPages: dedupe(
      linkedPerPage.flat().filter((p) => !pages.includes(p.pageId)),
      (p) => p.pageId
    ),
    notes,
  };
}
