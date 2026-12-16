import { kvs } from '@forge/kvs';
import type {
  AuditDossierRecord,
  IndustryProfileId,
  IssueComplianceRecord,
  ProjectComplianceConfig,
  SopControlRegistration,
} from '../domain/types';

/**
 * Minimal key-value surface TraceGate needs. Production uses Forge KVS;
 * tests inject an in-memory implementation (see `createMemoryKv`).
 */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
}

export function createForgeKv(): KeyValueStore {
  return {
    async get<T>(key: string) {
      const value = await kvs.get<T>(key);
      return value === null ? undefined : (value as T | undefined);
    },
    async set<T>(key: string, value: T) {
      await kvs.set(key, value as never);
    },
    async delete(key: string) {
      await kvs.delete(key);
    },
  };
}

export function createMemoryKv(initial: Record<string, unknown> = {}): KeyValueStore & { dump(): Record<string, unknown> } {
  const map = new Map<string, unknown>(Object.entries(initial));
  const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
  return {
    async get<T>(key: string) {
      return clone(map.get(key) as T | undefined);
    },
    async set<T>(key: string, value: T) {
      map.set(key, clone(value));
    },
    async delete(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

// Forge KVS keys: max 500 chars, [a-zA-Z0-9:._\s-#] — Jira/Confluence keys/ids fit.
export const keys = {
  projectConfig: (projectKey: string) => `project-config:${projectKey}`,
  issueRecord: (issueKey: string) => `issue-record:${issueKey}`,
  projectIssues: (projectKey: string) => `project-issues:${projectKey}`,
  projectSops: (projectKey: string) => `project-sops:${projectKey}`,
  sopPage: (pageId: string) => `sop-page:${pageId}`,
  dossierChain: (projectKey: string) => `dossier-chain:${projectKey}`,
};

export const DEFAULT_INDUSTRY_PROFILE: IndustryProfileId = 'MEDTECH_HEALTHCARE';
export const MAX_DOSSIERS_PER_CHAIN = 200; // KVS value limit is 240 KiB; payloads are ~1-2 KiB each.

export function normalizeKey(value: string): string {
  return String(value ?? '').trim().toUpperCase();
}

export function projectKeyFromIssueKey(issueKey: string): string {
  const k = normalizeKey(issueKey);
  const idx = k.lastIndexOf('-');
  return idx > 0 ? k.slice(0, idx) : k;
}

export class StorageService {
  private readonly kv: KeyValueStore;

  constructor(kv: KeyValueStore) {
    this.kv = kv;
  }

  // ---------- Project config ----------
  async getProjectConfig(projectKey: string): Promise<ProjectComplianceConfig> {
    const pk = normalizeKey(projectKey);
    const stored = await this.kv.get<ProjectComplianceConfig>(keys.projectConfig(pk));
    if (stored) return stored;
    return {
      projectKey: pk,
      industryProfile: DEFAULT_INDUSTRY_PROFILE,
      strictSodEnabled: true,
      updatedAt: new Date(0).toISOString(),
    };
  }

  async saveProjectConfig(config: ProjectComplianceConfig): Promise<ProjectComplianceConfig> {
    const normalized = { ...config, projectKey: normalizeKey(config.projectKey) };
    await this.kv.set(keys.projectConfig(normalized.projectKey), normalized);
    return normalized;
  }

  // ---------- Issue records ----------
  async getIssueRecord(issueKey: string): Promise<IssueComplianceRecord> {
    const ik = normalizeKey(issueKey);
    const stored = await this.kv.get<IssueComplianceRecord>(keys.issueRecord(ik));
    if (stored) {
      return {
        ...stored,
        controlIds: stored.controlIds ?? [],
        evidenceItems: stored.evidenceItems ?? [],
        linkedSopPageIds: stored.linkedSopPageIds ?? [],
      };
    }
    return {
      issueKey: ik,
      projectKey: projectKeyFromIssueKey(ik),
      controlIds: [],
      evidenceItems: [],
      linkedSopPageIds: [],
      updatedAt: new Date(0).toISOString(),
    };
  }

  async saveIssueRecord(record: IssueComplianceRecord): Promise<IssueComplianceRecord> {
    const ik = normalizeKey(record.issueKey);
    const pk = normalizeKey(record.projectKey || projectKeyFromIssueKey(ik));
    const normalized: IssueComplianceRecord = {
      ...record,
      issueKey: ik,
      projectKey: pk,
      updatedAt: new Date().toISOString(),
    };
    await this.kv.set(keys.issueRecord(ik), normalized);
    await this.addProjectIssue(pk, ik);
    return normalized;
  }

  async listProjectIssueKeys(projectKey: string): Promise<string[]> {
    return (await this.kv.get<string[]>(keys.projectIssues(normalizeKey(projectKey)))) ?? [];
  }

  private async addProjectIssue(projectKey: string, issueKey: string): Promise<void> {
    const existing = await this.listProjectIssueKeys(projectKey);
    if (!existing.includes(issueKey)) {
      await this.kv.set(keys.projectIssues(projectKey), [...existing, issueKey]);
    }
  }

  // ---------- SOP registrations ----------
  async listProjectSops(projectKey: string): Promise<SopControlRegistration[]> {
    return (await this.kv.get<SopControlRegistration[]>(keys.projectSops(normalizeKey(projectKey)))) ?? [];
  }

  async getSopByPageId(pageId: string): Promise<SopControlRegistration | null> {
    const pointer = await this.kv.get<{ projectKey: string }>(keys.sopPage(String(pageId)));
    if (!pointer) return null;
    const sops = await this.listProjectSops(pointer.projectKey);
    return sops.find((s) => s.pageId === String(pageId)) ?? null;
  }

  async upsertSop(registration: SopControlRegistration): Promise<SopControlRegistration> {
    const pk = normalizeKey(registration.projectKey);
    const reg = { ...registration, projectKey: pk, pageId: String(registration.pageId) };
    // If the page was previously registered under another project, detach it there.
    const pointer = await this.kv.get<{ projectKey: string }>(keys.sopPage(reg.pageId));
    if (pointer && pointer.projectKey !== pk) {
      const old = await this.listProjectSops(pointer.projectKey);
      await this.kv.set(
        keys.projectSops(pointer.projectKey),
        old.filter((s) => s.pageId !== reg.pageId)
      );
    }
    const sops = await this.listProjectSops(pk);
    const next = [...sops.filter((s) => s.pageId !== reg.pageId), reg];
    await this.kv.set(keys.projectSops(pk), next);
    await this.kv.set(keys.sopPage(reg.pageId), { projectKey: pk });
    return reg;
  }

  // ---------- Dossier chain ----------
  async listDossiers(projectKey: string): Promise<AuditDossierRecord[]> {
    return (await this.kv.get<AuditDossierRecord[]>(keys.dossierChain(normalizeKey(projectKey)))) ?? [];
  }

  async appendDossier(dossier: AuditDossierRecord): Promise<AuditDossierRecord[]> {
    const pk = normalizeKey(dossier.projectKey);
    const chain = await this.listDossiers(pk);
    const next = [...chain, dossier];
    if (next.length > MAX_DOSSIERS_PER_CHAIN) {
      throw new Error(
        `Dossier chain for ${pk} reached ${MAX_DOSSIERS_PER_CHAIN} entries; archive the chain before generating more dossiers.`
      );
    }
    await this.kv.set(keys.dossierChain(pk), next);
    return next;
  }

  async replaceDossierChain(projectKey: string, dossiers: AuditDossierRecord[]): Promise<void> {
    await this.kv.set(keys.dossierChain(normalizeKey(projectKey)), dossiers);
  }
}
