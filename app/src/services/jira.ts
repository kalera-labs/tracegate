import type { GraphRelatedItem, HistoricalContributor, JiraIssueSnapshot } from '../domain/types';
import { enc, requestJson, type ProductRequester } from './http';

const ISSUE_FIELDS = 'summary,issuetype,status,priority,updated,creator,reporter,assignee,labels,issuelinks,project';

export interface JiraUser {
  accountId: string;
  displayName: string;
}

/** Map a Jira REST v3 issue (with `expand=changelog`) to the engine snapshot. */
export function toIssueSnapshot(raw: any): JiraIssueSnapshot {
  const f = raw?.fields ?? {};
  const creator = f.creator ?? f.reporter;
  const assigneeId: string | undefined = f.assignee?.accountId;

  // Every account that was ever assignee (except the current one) counts as an implementer.
  const historical = new Map<string, HistoricalContributor>();
  for (const history of raw?.changelog?.histories ?? []) {
    for (const item of history?.items ?? []) {
      if (item?.field !== 'assignee' && item?.fieldId !== 'assignee') continue;
      const candidates: Array<[string | undefined, string | undefined]> = [
        [item.from, item.fromString],
        [item.to, item.toString],
      ];
      for (const [id, name] of candidates) {
        if (!id || id === assigneeId || historical.has(id)) continue;
        historical.set(id, { accountId: id, displayName: name ?? undefined, role: 'PREVIOUS_ASSIGNEE' });
      }
    }
  }

  const linkedIssues: GraphRelatedItem[] = [];
  for (const link of f.issuelinks ?? []) {
    const other = link.outwardIssue ?? link.inwardIssue;
    if (!other) continue;
    linkedIssues.push({
      id: String(other.id),
      key: other.key,
      title: other.fields?.summary ?? other.key,
      relationship: link.outwardIssue ? link.type?.outward ?? 'relates to' : link.type?.inward ?? 'relates to',
      status: other.fields?.status?.name,
    });
  }

  const key = String(raw?.key ?? '');
  return {
    id: String(raw?.id ?? ''),
    key,
    projectId: String(f.project?.id ?? ''),
    projectKey: f.project?.key ?? key.slice(0, Math.max(0, key.lastIndexOf('-'))),
    summary: f.summary ?? '',
    issueType: f.issuetype?.name ?? 'Task',
    status: f.status?.name ?? 'Unknown',
    priority: f.priority?.name,
    updatedAt: f.updated ? new Date(f.updated).toISOString() : new Date(0).toISOString(),
    creatorAccountId: creator?.accountId,
    creatorDisplayName: creator?.displayName,
    assigneeAccountId: assigneeId,
    assigneeDisplayName: f.assignee?.displayName,
    historicalAssignees: [...historical.values()],
    labels: Array.isArray(f.labels) ? f.labels : [],
    linkedIssues,
  };
}

/** Atlassian Document Format: plain paragraphs, one per line. */
export function toAdf(text: string): any {
  const lines = String(text ?? '').split('\n');
  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) =>
      line.length > 0
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph', content: [] }
    ),
  };
}

export class JiraService {
  private readonly request: ProductRequester;

  constructor(request: ProductRequester) {
    this.request = request;
  }

  async getIssue(issueKey: string): Promise<JiraIssueSnapshot> {
    const raw = await requestJson(
      this.request,
      `/rest/api/3/issue/${enc(issueKey)}?fields=${ISSUE_FIELDS}&expand=changelog`,
      undefined,
      'Jira'
    );
    // Changelog in the issue payload is capped (~100 entries); page the rest if needed.
    const cl = raw?.changelog;
    if (cl && typeof cl.total === 'number' && Array.isArray(cl.histories) && cl.histories.length < cl.total) {
      raw.changelog.histories = await this.getFullChangelog(issueKey, cl.total);
    }
    return toIssueSnapshot(raw);
  }

  private async getFullChangelog(issueKey: string, total: number): Promise<any[]> {
    const histories: any[] = [];
    let startAt = 0;
    while (startAt < total && startAt < 1000) {
      const page = await requestJson(
        this.request,
        `/rest/api/3/issue/${enc(issueKey)}/changelog?startAt=${startAt}&maxResults=100`,
        undefined,
        'Jira'
      );
      const values: any[] = page?.values ?? [];
      histories.push(...values);
      if (values.length === 0 || page?.isLast) break;
      startAt += values.length;
    }
    return histories;
  }

  async getCurrentUser(): Promise<JiraUser> {
    const me = await requestJson(this.request, '/rest/api/3/myself', undefined, 'Jira');
    return { accountId: me.accountId, displayName: me.displayName ?? me.accountId };
  }

  async getUser(accountId: string): Promise<JiraUser> {
    try {
      const u = await requestJson(this.request, `/rest/api/3/user?accountId=${enc(accountId)}`, undefined, 'Jira');
      return { accountId, displayName: u?.displayName ?? accountId };
    } catch {
      return { accountId, displayName: accountId };
    }
  }

  async addComment(issueKey: string, text: string): Promise<string | undefined> {
    const res = await requestJson(
      this.request,
      `/rest/api/3/issue/${enc(issueKey)}/comment`,
      { method: 'POST', body: JSON.stringify({ body: toAdf(text) }) },
      'Jira'
    );
    return res?.id;
  }

  async getProject(projectKeyOrId: string): Promise<{ id: string; key: string; name: string }> {
    const p = await requestJson(this.request, `/rest/api/3/project/${enc(projectKeyOrId)}`, undefined, 'Jira');
    return { id: String(p.id), key: p.key, name: p.name };
  }

  /** Issue type ids available to a project, preferring standard (non-subtask) types. */
  async getStandardIssueTypeId(projectId: string, preferred: string[] = ['Task', 'Story', 'Bug']): Promise<string> {
    const types: any[] = await requestJson(
      this.request,
      `/rest/api/3/issuetype/project?projectId=${enc(projectId)}`,
      undefined,
      'Jira'
    );
    const standard = (types ?? []).filter((t) => !t.subtask);
    for (const name of preferred) {
      const match = standard.find((t) => String(t.name).toLowerCase() === name.toLowerCase());
      if (match) return String(match.id);
    }
    if (standard[0]) return String(standard[0].id);
    throw new Error(`Project ${projectId} has no standard issue types`);
  }

  async createIssue(params: {
    projectId: string;
    issueTypeId: string;
    summary: string;
    description?: string;
    labels?: string[];
  }): Promise<{ id: string; key: string }> {
    const fields: Record<string, unknown> = {
      project: { id: params.projectId },
      issuetype: { id: params.issueTypeId },
      summary: params.summary,
    };
    if (params.description) fields.description = toAdf(params.description);
    if (params.labels?.length) fields.labels = params.labels;
    const res = await requestJson(
      this.request,
      '/rest/api/3/issue',
      { method: 'POST', body: JSON.stringify({ fields }) },
      'Jira'
    );
    return { id: String(res.id), key: res.key };
  }

  /** True if the calling user holds any of the listed permissions (e.g. "ADMINISTER_PROJECTS,ADMINISTER"). */
  async hasProjectPermission(projectKey: string, permission: string): Promise<boolean> {
    const perms = permission
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    if (perms.length === 0) return false;
    const res = await requestJson(
      this.request,
      `/rest/api/3/mypermissions?projectKey=${enc(projectKey)}&permissions=${enc(perms.join(','))}`,
      undefined,
      'Jira'
    );
    return perms.some((perm) => Boolean(res?.permissions?.[perm]?.havePermission));
  }

  /** Issues carrying a label in a project (used to find previously seeded demo issues). */
  async searchKeys(jql: string, max = 50): Promise<string[]> {
    const res = await requestJson(
      this.request,
      '/rest/api/3/search/jql',
      { method: 'POST', body: JSON.stringify({ jql, maxResults: max, fields: ['summary'] }) },
      'Jira'
    );
    return (res?.issues ?? []).map((i: any) => i.key as string);
  }
}
