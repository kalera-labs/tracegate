import api, { assumeTrustedRoute } from '@forge/api';

export interface HttpInit {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: string;
  headers?: Record<string, string>;
}

export interface HttpResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}

/** Product REST requester. `path` must already have dynamic segments URI-encoded. */
export type ProductRequester = (path: string, init?: HttpInit) => Promise<HttpResponseLike>;

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

export function forgeJiraRequester(asApp = false): ProductRequester {
  return async (path, init = {}) => {
    const client = asApp ? api.asApp() : api.asUser();
    return client.requestJira(assumeTrustedRoute(path), {
      ...init,
      headers: { ...JSON_HEADERS, ...(init.headers ?? {}) },
    }) as unknown as HttpResponseLike;
  };
}

export function forgeConfluenceRequester(asApp = false): ProductRequester {
  return async (path, init = {}) => {
    const client = asApp ? api.asApp() : api.asUser();
    return client.requestConfluence(assumeTrustedRoute(path), {
      ...init,
      headers: { ...JSON_HEADERS, ...(init.headers ?? {}) },
    }) as unknown as HttpResponseLike;
  };
}

export class ProductApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ProductApiError';
    this.status = status;
  }
}

export async function requestJson<T = any>(
  requester: ProductRequester,
  path: string,
  init?: HttpInit,
  label = 'Atlassian API'
): Promise<T> {
  const res = await requester(path, init);
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 400);
    } catch {
      /* ignore */
    }
    throw new ProductApiError(`${label} ${init?.method ?? 'GET'} ${path.split('?')[0]} failed (${res.status}): ${detail}`, res.status);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const enc = (value: string | number) => encodeURIComponent(String(value));
