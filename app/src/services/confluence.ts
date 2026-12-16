import type { ConfluenceSpaceSummary } from '../domain/contracts';
import { enc, requestJson, type ProductRequester } from './http';

export interface ConfluencePageRef {
  id: string;
  title: string;
  url?: string;
  version?: number;
  lastModifiedAt?: string;
  ownerAccountId?: string;
}

function pageUrl(raw: any): string | undefined {
  const base = raw?._links?.base;
  const webui = raw?._links?.webui;
  if (!webui) return undefined;
  return base ? `${base}${webui}` : webui;
}

function toPageRef(raw: any): ConfluencePageRef {
  return {
    id: String(raw?.id ?? ''),
    title: raw?.title ?? '',
    url: pageUrl(raw),
    version: raw?.version?.number,
    lastModifiedAt: raw?.version?.createdAt,
    ownerAccountId: raw?.ownerId ?? raw?.authorId,
  };
}

export class ConfluenceService {
  private readonly request: ProductRequester;

  constructor(request: ProductRequester) {
    this.request = request;
  }

  async listSpaces(limit = 50): Promise<ConfluenceSpaceSummary[]> {
    const res = await requestJson(
      this.request,
      `/wiki/api/v2/spaces?limit=${limit}&status=current`,
      undefined,
      'Confluence'
    );
    return (res?.results ?? []).map((s: any) => ({ id: String(s.id), key: s.key, name: s.name }));
  }

  async getPage(pageId: string): Promise<ConfluencePageRef | null> {
    try {
      const raw = await requestJson(this.request, `/wiki/api/v2/pages/${enc(pageId)}`, undefined, 'Confluence');
      return toPageRef(raw);
    } catch (err: any) {
      if (err?.status === 404) return null;
      throw err;
    }
  }

  async createPage(params: { spaceId: string; title: string; storageXhtml: string; parentId?: string }): Promise<ConfluencePageRef> {
    const body: Record<string, unknown> = {
      spaceId: params.spaceId,
      status: 'current',
      title: params.title,
      body: { representation: 'storage', value: params.storageXhtml },
    };
    if (params.parentId) body.parentId = params.parentId;
    const raw = await requestJson(
      this.request,
      '/wiki/api/v2/pages',
      { method: 'POST', body: JSON.stringify(body) },
      'Confluence'
    );
    return toPageRef(raw);
  }
}
