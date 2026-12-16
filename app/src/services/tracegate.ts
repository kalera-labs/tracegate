// TraceGate core service: Jira + Confluence + Storage + Teamwork Graph -> domain engine.
// Every product dependency is injected, so tests can run without Forge.
import {
  buildAuditDossier,
  buildProjectAuditMatrix,
  calculateFmea,
  computeSha256,
  evaluateChangeControl,
  evaluateSegregationOfDuties,
  GENESIS_DIGEST,
  verifyDossierChain,
} from '../domain/engine';
import { getAllControls, getIndustryProfile, INDUSTRY_PROFILES } from '../domain/frameworks';
import type { TraceGateResolverContract as C } from '../domain/contracts';
import type {
  ChangeControlAssessment,
  IndustryProfileId,
  IssueComplianceRecord,
  JiraIssueSnapshot,
  TwgContextSnapshot,
  ValidationEvidenceItem,
} from '../domain/types';
import type { JiraService } from './jira';
import type { ConfluenceService } from './confluence';
import { MAX_DOSSIERS_PER_CHAIN, projectKeyFromIssueKey, normalizeKey, type StorageService } from './storage';
import { fetchTwgContext, type GraphRequester } from './twg';

export interface Actor {
  accountId: string;
  displayName?: string;
}

export interface TraceGateDeps {
  jira: Pick<JiraService, 'getIssue' | 'getUser' | 'addComment' | 'searchKeys'> &
    Partial<Pick<JiraService, 'getProject' | 'getStandardIssueTypeId' | 'createIssue' | 'hasProjectPermission'>>;
  confluence: Pick<ConfluenceService, 'listSpaces' | 'getPage' | 'createPage'>;
  storage: StorageService;
  /** Teamwork Graph context. Defaults to fetchTwgContext; tests inject a stub. */
  twg?: (p: { issue: JiraIssueSnapshot; approverAccountId?: string; sopPageIds?: string[] }) => Promise<TwgContextSnapshot>;
  /** Site cloudId from Forge context; needed to build issue/page ARIs for Teamwork Graph. */
  cloudId?: string;
  graphRequest?: GraphRequester;
  twgEnabled?: boolean;
  now?: () => Date;
  newId?: () => string;
}

const EVIDENCE_TYPES = new Set(['IQ_TEST', 'OQ_TEST', 'PQ_TEST', 'CI_PR_CHECK', 'SECURITY_SCAN', 'QA_REVIEW', 'SOP_TRAINING']);
const PROFILE_IDS = new Set(Object.keys(INDUSTRY_PROFILES));
const MAX_TEXT = 4000;
const DEMO_LABEL = 'tracegate-demo';
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

export class TraceGateInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TraceGateInputError';
  }
}

function requireIssueKey(raw: unknown): string {
  const key = String(raw ?? '').trim().toUpperCase();
  if (!ISSUE_KEY_RE.test(key)) throw new TraceGateInputError(`Invalid issue key: ${String(raw)}`);
  return key;
}

function requireProjectKey(raw: unknown): string {
  const key = normalizeKey(String(raw ?? ''));
  if (!/^[A-Z][A-Z0-9_]+$/.test(key)) throw new TraceGateInputError(`Invalid project key: ${String(raw)}`);
  return key;
}

function text(raw: unknown, field: string, required = true): string {
  const v = String(raw ?? '').trim();
  if (required && !v) throw new TraceGateInputError(`${field} is required`);
  return v.slice(0, MAX_TEXT);
}

function safeUrl(raw: unknown): string | undefined {
  const v = String(raw ?? '').trim();
  if (!v) return undefined;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('scheme');
    return u.toString();
  } catch {
    throw new TraceGateInputError(`referenceUrl must be an http(s) URL`);
  }
}

function profileId(raw: unknown, fallback: IndustryProfileId): IndustryProfileId {
  if (raw == null || raw === '') return fallback;
  const v = String(raw);
  if (!PROFILE_IDS.has(v)) throw new TraceGateInputError(`Unknown industry profile: ${v}`);
  return v as IndustryProfileId;
}

export class TraceGateService {
  private readonly d: TraceGateDeps;
  constructor(deps: TraceGateDeps) {
    this.d = deps;
  }

  private now(): Date {
    return this.d.now ? this.d.now() : new Date();
  }

  private newId(): string {
    if (this.d.newId) return this.d.newId();
    return `ev-${this.now().getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  private async twgFor(issue: JiraIssueSnapshot, approverAccountId: string | undefined, sopPageIds: string[]) {
    if (this.d.twg) return this.d.twg({ issue, approverAccountId, sopPageIds });
    return fetchTwgContext({ issue, approverAccountId, sopPageIds, cloudId: this.d.cloudId, request: this.d.graphRequest, enabled: this.d.twgEnabled ?? true });
  }

  /** Load everything needed for one issue and run the engine. */
  async assess(issueKeyRaw: string, overrides?: { record?: IssueComplianceRecord; approverAccountId?: string }) {
    const issueKey = requireIssueKey(issueKeyRaw);
    const issue = await this.d.jira.getIssue(issueKey);
    const projectKey = issue.projectKey || projectKeyFromIssueKey(issueKey);
    const [config, storedRecord, projectSops] = await Promise.all([
      this.d.storage.getProjectConfig(projectKey),
      overrides?.record ? Promise.resolve(overrides.record) : this.d.storage.getIssueRecord(issueKey),
      this.d.storage.listProjectSops(projectKey),
    ]);
    const record = storedRecord;
    const approver = overrides?.approverAccountId ?? record.approval?.approverAccountId;
    const twgContext = await this.twgFor(issue, approver, record.linkedSopPageIds);
    const assessment = evaluateChangeControl({
      issue,
      record,
      industryProfile: config.industryProfile,
      projectSops,
      twgContext,
      now: this.now(),
    });
    return { issue, projectKey, config, record, projectSops, twgContext, assessment };
  }

  // ---------------- resolvers ----------------

  async getIssueAssessment(req: C['getIssueAssessment']['req']): Promise<C['getIssueAssessment']['res']> {
    const { projectKey, config, assessment } = await this.assess(req.issueKey);
    const allDossiers = await this.d.storage.listDossiers(projectKey);
    const dossiers = allDossiers.filter((x) => x.issueKey === assessment.issue.key);
    return {
      assessment,
      profile: getIndustryProfile(config.industryProfile),
      projectConfig: config,
      availableControls: getAllControls(config.industryProfile),
      dossiers,
      chainVerification: verifyDossierChain(allDossiers, this.now()),
    };
  }

  async saveIssueControlsAndFmea(
    req: C['saveIssueControlsAndFmea']['req'],
    actor: Actor
  ): Promise<C['saveIssueControlsAndFmea']['res']> {
    const issueKey = requireIssueKey(req.issueKey);
    const issue = await this.d.jira.getIssue(issueKey); // also proves the caller can see the issue
    const config = await this.d.storage.getProjectConfig(issue.projectKey);
    const known = new Set(getAllControls(config.industryProfile).map((c) => c.id));
    const controlIds = Array.from(new Set((req.controlIds ?? []).map((c) => String(c).toUpperCase())));
    const unknown = controlIds.filter((c) => !known.has(c));
    if (unknown.length) throw new TraceGateInputError(`Unknown control(s) for ${config.industryProfile}: ${unknown.join(', ')}`);
    for (const [k, v] of Object.entries({ severity: req.severity, occurrence: req.occurrence, detection: req.detection })) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 5) throw new TraceGateInputError(`${k} must be an integer 1-5`);
    }
    const record = await this.d.storage.getIssueRecord(issueKey);
    const nowIso = this.now().toISOString();
    const fmea = calculateFmea(
      Number(req.severity),
      Number(req.occurrence),
      Number(req.detection),
      text(req.mitigationPlan, 'mitigationPlan', false),
      actor.accountId,
      nowIso
    );
    const next: IssueComplianceRecord = { ...record, projectKey: issue.projectKey, controlIds, fmea, updatedAt: nowIso };
    // A change to risk/controls after sign-off invalidates the sign-off.
    if (record.approval && (record.fmea?.rpn !== fmea.rpn || record.controlIds.join() !== controlIds.join())) {
      delete next.approval;
    }
    await this.d.storage.saveIssueRecord(next);
    const { assessment } = await this.assess(issueKey, { record: next });
    return { assessment };
  }

  async attachValidationEvidence(
    req: C['attachValidationEvidence']['req'],
    actor: Actor
  ): Promise<C['attachValidationEvidence']['res']> {
    const issueKey = requireIssueKey(req.issueKey);
    const evidenceType = String(req.evidenceType ?? '');
    if (!EVIDENCE_TYPES.has(evidenceType)) throw new TraceGateInputError(`Unknown evidence type: ${evidenceType}`);
    // Validate all user input before allocating an id or reading storage.
    const title = text(req.title, 'title').slice(0, 255);
    const referenceUrl = safeUrl(req.referenceUrl);
    const summary = text(req.summary, 'summary');
    const issue = await this.d.jira.getIssue(issueKey);
    const record = await this.d.storage.getIssueRecord(issueKey);
    const recordedAt = this.now().toISOString();
    const base = {
      id: this.newId(),
      evidenceType: evidenceType as ValidationEvidenceItem['evidenceType'],
      title,
      referenceUrl,
      summary,
      recordedBy: actor.accountId,
      recordedAt,
    };
    const evidenceItem: ValidationEvidenceItem = { ...base, sha256: computeSha256({ issueKey, ...base }) };
    const next: IssueComplianceRecord = {
      ...record,
      projectKey: issue.projectKey,
      evidenceItems: [...record.evidenceItems, evidenceItem],
      updatedAt: recordedAt,
    };
    await this.d.storage.saveIssueRecord(next);
    const { assessment } = await this.assess(issueKey, { record: next });
    return { assessment, evidenceItem };
  }

  /**
   * Verify Segregation of Duties for a proposed approver (or recorded approver,
   * defaulting to the invoking user when neither is specified). Used by the
   * Rovo/MCP `verify-segregation-of-duties` action.
   */
  async verifySegregationOfDuties(
    req: { issueKey: string; approverAccountId?: string },
    actor: Actor
  ) {
    const issueKey = requireIssueKey(req.issueKey);
    const issue = await this.d.jira.getIssue(issueKey);
    const record = await this.d.storage.getIssueRecord(issueKey);
    const proposed = String(req.approverAccountId ?? '').trim();
    const targetAccountId = proposed || record.approval?.approverAccountId || actor.accountId;

    let displayName: string | undefined;
    if (!proposed && record.approval?.approverAccountId === targetAccountId) {
      displayName = record.approval.approverDisplayName;
    } else if (targetAccountId === actor.accountId && actor.displayName) {
      displayName = actor.displayName;
    } else {
      try {
        displayName = (await this.d.jira.getUser(targetAccountId)).displayName;
      } catch {
        displayName = targetAccountId;
      }
    }

    const twgContext = await this.twgFor(issue, targetAccountId, record.linkedSopPageIds);
    const sod = evaluateSegregationOfDuties({
      issue,
      approverAccountId: targetAccountId,
      approverDisplayName: displayName,
      authorTeams: twgContext.authorTeams,
      approverTeams: twgContext.approverTeams,
      riskTier: record.fmea?.riskTier,
    });
    return { issueKey: issue.key, sod, twgSource: twgContext.source };
  }

  private async resolveActorDisplayName(actor: Actor): Promise<string> {
    if (actor.displayName?.trim()) return actor.displayName.trim();
    try {
      const user = await this.d.jira.getUser(actor.accountId);
      if (user.displayName?.trim()) return user.displayName.trim();
    } catch {
      // Fall back to accountId if Jira user lookup fails or lacks permission.
    }
    return actor.accountId;
  }

  /**
   * Change-control sign-off. The approver is always the calling user (never taken
   * from the request). SoD is checked against the prospective approver before
   * anything is stored.
   */
  async approveChangeControl(
    req: C['approveChangeControl']['req'],
    actor: Actor
  ): Promise<C['approveChangeControl']['res']> {
    const issueKey = requireIssueKey(req.issueKey);
    const reviewerRole = text(req.reviewerRole, 'reviewerRole').slice(0, 120);
    const rationale = text(req.rationale, 'rationale');
    const { issue, config, record, twgContext, assessment } = await this.assess(issueKey, {
      approverAccountId: actor.accountId,
    });

    const displayName = await this.resolveActorDisplayName(actor);

    const sod = evaluateSegregationOfDuties({
      issue,
      approverAccountId: actor.accountId,
      approverDisplayName: displayName,
      authorTeams: twgContext.authorTeams,
      approverTeams: twgContext.approverTeams,
      riskTier: record.fmea?.riskTier,
    });

    const highRisk = record.fmea?.riskTier === 'HIGH' || record.fmea?.riskTier === 'CRITICAL';
    let error: string | undefined;
    if (sod.hardBlocker || sod.status === 'SELF_APPROVAL_VIOLATION') {
      error = `Sign-off blocked: ${sod.summary}`;
    } else if (config.strictSodEnabled && highRisk && sod.status === 'SAME_TEAM_WARNING') {
      error = `Strict SoD: ${record.fmea?.riskTier} change requires an approver from an independent team. ${sod.summary}`;
    } else if (!record.fmea) {
      error = 'Record an FMEA risk assessment before sign-off.';
    }
    if (error) return { ok: false, error, assessment };

    const approvedAt = this.now().toISOString();
    const next: IssueComplianceRecord = {
      ...record,
      approval: {
        approverAccountId: actor.accountId,
        approverDisplayName: displayName ?? actor.accountId,
        reviewerRole,
        rationale,
        approvedAt,
        sodStatusAtApproval: sod.status,
      },
      updatedAt: approvedAt,
    };
    await this.d.storage.saveIssueRecord(next);
    const after = await this.assess(issueKey, { record: next });
    return { ok: true, assessment: after.assessment };
  }

  async generateAuditDossier(
    req: C['generateAuditDossier']['req'],
    actor: Actor
  ): Promise<C['generateAuditDossier']['res']> {
    const { projectKey, config, assessment } = await this.assess(req.issueKey);
    const chain = await this.d.storage.listDossiers(projectKey);
    if (chain.length >= MAX_DOSSIERS_PER_CHAIN) {
      // Check before creating the Confluence page so a full chain doesn't leave orphaned pages.
      throw new TraceGateInputError(`Dossier chain for ${projectKey} is full (${MAX_DOSSIERS_PER_CHAIN}); archive it first.`);
    }
    // NOTE: KVS has no compare-and-set here; two concurrent generations can fork the
    // chain. verifyDossierChain will then flag the second one, so it is detectable, not silent.
    const previousDigest = chain.length ? chain[chain.length - 1].sha256Digest : GENESIS_DIGEST;
    const generatedBy = await this.resolveActorDisplayName(actor);
    const built = buildAuditDossier({
      assessment,
      previousDigest,
      generatedBy,
      generatedAt: this.now().toISOString(),
    });
    const dossier = { ...built.dossier };

    const spaceId = String(req.confluenceSpaceId ?? config.defaultConfluenceSpaceId ?? '').trim();
    if (spaceId) {
      if (!/^\d+$/.test(spaceId)) throw new TraceGateInputError('confluenceSpaceId must be a numeric space id');
      const page = await this.d.confluence.createPage({
        spaceId,
        title: `TraceGate Dossier ${dossier.dossierId}`,
        storageXhtml: built.confluenceStorageXhtml,
      });
      dossier.confluencePageId = page.id;
      dossier.confluencePageUrl = page.url;
    }
    if (req.postJiraComment) {
      const link = dossier.confluencePageUrl ? `\nDossier: ${dossier.confluencePageUrl}` : '';
      await this.d.jira.addComment(assessment.issue.key, `${built.markdownSummary}${link}`);
      dossier.jiraCommentPosted = true;
    }
    // Page/comment fields sit outside canonicalPayloadJson, so the digest stays valid.
    const updated = await this.d.storage.appendDossier(dossier);
    return { dossier, assessment, chainVerification: verifyDossierChain(updated, this.now()) };
  }

  async verifyProjectDossierChain(req: C['verifyProjectDossierChain']['req']): Promise<C['verifyProjectDossierChain']['res']> {
    const projectKey = requireProjectKey(req.projectKey);
    const dossiers = await this.d.storage.listDossiers(projectKey);
    return { chainVerification: verifyDossierChain(dossiers, this.now()), dossiers };
  }

  async getProjectAuditCenter(req: C['getProjectAuditCenter']['req']): Promise<C['getProjectAuditCenter']['res']> {
    const projectKey = requireProjectKey(req.projectKey);
    const [projectConfig, issueKeys, projectSops, dossiers, spaces] = await Promise.all([
      this.d.storage.getProjectConfig(projectKey),
      this.d.storage.listProjectIssueKeys(projectKey),
      this.d.storage.listProjectSops(projectKey),
      this.d.storage.listDossiers(projectKey),
      this.d.confluence.listSpaces().catch(() => []),
    ]);
    const settled = await Promise.allSettled(issueKeys.slice(0, 50).map((k) => this.assess(k)));
    const assessments: ChangeControlAssessment[] = settled
      .filter((s): s is PromiseFulfilledResult<Awaited<ReturnType<TraceGateService['assess']>>> => s.status === 'fulfilled')
      .map((s) => s.value.assessment);
    const matrix = buildProjectAuditMatrix({
      projectKey,
      industryProfile: projectConfig.industryProfile,
      assessments,
      projectSops,
      dossiers,
      now: this.now(),
    });
    return { matrix, projectConfig, availableProfiles: Object.values(INDUSTRY_PROFILES), spaces };
  }

  /**
   * Project-wide settings and demo seeding change what every user sees, so they
   * need Jira project admin. Fails closed if the permission check is unavailable.
   */
  private async requireProjectAdmin(projectKey: string): Promise<void> {
    const check = this.d.jira.hasProjectPermission;
    const ok = check ? await check.call(this.d.jira, projectKey, 'ADMINISTER_PROJECTS,ADMINISTER').catch(() => false) : false;
    if (!ok) throw new TraceGateInputError(`Project admin permission on ${projectKey} is required`);
  }

  async updateProjectConfig(req: C['updateProjectConfig']['req']): Promise<C['updateProjectConfig']['res']> {
    const projectKey = requireProjectKey(req.projectKey);
    await this.requireProjectAdmin(projectKey);
    const current = await this.d.storage.getProjectConfig(projectKey);
    const space = req.defaultConfluenceSpaceId == null ? current.defaultConfluenceSpaceId : String(req.defaultConfluenceSpaceId).trim();
    if (space && !/^\d+$/.test(space)) throw new TraceGateInputError('defaultConfluenceSpaceId must be a numeric space id');
    const projectConfig = await this.d.storage.saveProjectConfig({
      ...current,
      industryProfile: profileId(req.industryProfile, current.industryProfile),
      defaultConfluenceSpaceId: space || undefined,
      strictSodEnabled: req.strictSodEnabled ?? current.strictSodEnabled,
      updatedAt: this.now().toISOString(),
    });
    return { projectConfig };
  }

  async getConfluenceSopStatus(req: C['getConfluenceSopStatus']['req']): Promise<C['getConfluenceSopStatus']['res']> {
    const pageId = String(req.pageId ?? '').trim();
    if (!/^\d+$/.test(pageId)) throw new TraceGateInputError('pageId must be numeric');
    const registration = await this.d.storage.getSopByPageId(pageId);
    if (!registration) {
      return { registration: null, availableControls: getAllControls(), driftSummary: 'Not registered as a controlled SOP.' };
    }
    const config = await this.d.storage.getProjectConfig(registration.projectKey);
    const days = Math.floor((this.now().getTime() - Date.parse(registration.lastReviewedAt)) / 86_400_000);
    const driftSummary =
      days > registration.reviewCycleDays
        ? `Review overdue: last reviewed ${days} days ago (cycle ${registration.reviewCycleDays} days).`
        : `Within review cycle: last reviewed ${days} days ago (cycle ${registration.reviewCycleDays} days).`;
    return { registration, availableControls: getAllControls(config.industryProfile), driftSummary };
  }

  async registerConfluenceSop(
    req: C['registerConfluenceSop']['req'],
    actor: Actor
  ): Promise<C['registerConfluenceSop']['res']> {
    const pageId = String(req.pageId ?? '').trim();
    if (!/^\d+$/.test(pageId)) throw new TraceGateInputError('pageId must be numeric');
    const projectKey = requireProjectKey(req.projectKey);
    const page = await this.d.confluence.getPage(pageId); // caller must be able to see the page
    if (!page) throw new TraceGateInputError(`Confluence page ${pageId} not found or not visible`);
    const config = await this.d.storage.getProjectConfig(projectKey);
    const known = new Set(getAllControls(config.industryProfile).map((c) => c.id));
    const controlIds = Array.from(new Set((req.controlIds ?? []).map((c) => String(c).toUpperCase())));
    const unknown = controlIds.filter((c) => !known.has(c));
    if (unknown.length) throw new TraceGateInputError(`Unknown control(s) for ${projectKey} (${config.industryProfile}): ${unknown.join(', ')}`);
    const cycle = req.reviewCycleDays == null ? 365 : Number(req.reviewCycleDays);
    if (!Number.isInteger(cycle) || cycle < 1 || cycle > 3650) throw new TraceGateInputError('reviewCycleDays must be 1-3650');
    const nowIso = this.now().toISOString();
    const registration = await this.d.storage.upsertSop({
      pageId,
      pageTitle: text(page.title || req.pageTitle, 'pageTitle').slice(0, 255),
      pageUrl: page.url,
      projectKey,
      controlIds,
      reviewCycleDays: cycle,
      lastReviewedAt: page.lastModifiedAt ?? nowIso,
      registeredBy: actor.accountId,
      registeredAt: nowIso,
    });
    return { registration };
  }

  /**
   * Idempotent demo seed: creates three labelled issues showing a ready change,
   * a high-risk change missing mitigation/evidence, and an unassessed change.
   */
  async seedDemoWorkspace(req: C['seedDemoWorkspace']['req'], actor: Actor): Promise<C['seedDemoWorkspace']['res']> {
    const projectKey = requireProjectKey(req.projectKey);
    await this.requireProjectAdmin(projectKey);
    const { getProject, getStandardIssueTypeId, createIssue } = this.d.jira;
    if (!getProject || !getStandardIssueTypeId || !createIssue) throw new Error('Jira service lacks issue creation');
    const existing = await this.d.jira.searchKeys(`project = "${projectKey}" AND labels = "${DEMO_LABEL}" ORDER BY key ASC`, 10);
    if (existing.length) {
      return { seededIssueKeys: existing, summary: `Demo already seeded in ${projectKey} (${existing.length} issues); nothing created.` };
    }
    const current = await this.d.storage.getProjectConfig(projectKey);
    const industryProfile = profileId(req.industryProfile, current.industryProfile);
    const nowIso = this.now().toISOString();
    if (industryProfile !== current.industryProfile) {
      await this.d.storage.saveProjectConfig({ ...current, industryProfile, updatedAt: nowIso });
    }
    const project = await getProject.call(this.d.jira, projectKey);
    const issueTypeId = await getStandardIssueTypeId.call(this.d.jira, project.id);
    const controls = getAllControls(industryProfile).map((c) => c.id);
    const scenarios = [
      { summary: '[TraceGate demo] Validated: FMEA & evidence complete (awaiting independent sign-off)', s: 2, o: 2, d: 2, plan: 'Rollback via feature flag; monitored for 24h.', evidence: true },
      { summary: '[TraceGate demo] Blocked: high-risk change missing mitigation and evidence', s: 5, o: 4, d: 3, plan: '', evidence: false },
      { summary: '[TraceGate demo] Unassessed: new change awaiting FMEA and control mapping', s: 0, o: 0, d: 0, plan: '', evidence: false },
    ];
    const keysOut: string[] = [];
    for (const sc of scenarios) {
      const created = await createIssue.call(this.d.jira, {
        projectId: project.id,
        issueTypeId,
        summary: sc.summary,
        description: 'Seeded by TraceGate for demonstration. Safe to delete.',
        labels: [DEMO_LABEL],
      });
      keysOut.push(created.key);
      const record = await this.d.storage.getIssueRecord(created.key);
      if (!sc.s) {
        await this.d.storage.saveIssueRecord({ ...record, projectKey, updatedAt: nowIso });
        continue;
      }
      const next: IssueComplianceRecord = {
        ...record,
        projectKey,
        controlIds: controls.slice(0, 2),
        fmea: calculateFmea(sc.s, sc.o, sc.d, sc.plan, actor.accountId, nowIso),
        updatedAt: nowIso,
      };
      if (sc.evidence) {
        const oqBase = {
          id: this.newId(),
          evidenceType: 'OQ_TEST' as ValidationEvidenceItem['evidenceType'],
          title: 'OQ test run (demo)',
          summary: '42/42 operational qualification checks passed (demo data).',
          recordedBy: actor.accountId,
          recordedAt: nowIso,
        };
        const ciBase = {
          id: this.newId(),
          evidenceType: 'CI_PR_CHECK' as ValidationEvidenceItem['evidenceType'],
          title: 'Automated CI/PR regression suite (demo)',
          summary: 'Unit, integration, and SAST gates passed on release commit (demo data).',
          recordedBy: actor.accountId,
          recordedAt: nowIso,
        };
        next.evidenceItems = [
          ...record.evidenceItems,
          { ...oqBase, sha256: computeSha256({ issueKey: created.key, ...oqBase }) },
          { ...ciBase, sha256: computeSha256({ issueKey: created.key, ...ciBase }) },
        ];
      }
      await this.d.storage.saveIssueRecord(next);
    }
    return { seededIssueKeys: keysOut, summary: `Seeded ${keysOut.length} demo issues in ${projectKey} (${industryProfile}).` };
  }
}
