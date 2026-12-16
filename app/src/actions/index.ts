// Forge-free Rovo action layer. Rovo passes flat inputs (strings/integers/booleans) plus a
// `context` object; the invoking user comes from the Forge invocation context.
// Actions return plain objects; failures return { ok: false, error } so the agent can explain them.
import type { ServiceFactory } from '../resolvers/index';
import { actorFrom, publicError } from '../resolvers/index';
import { describeFmeaLabels, FMEA_SCALE_REFERENCE } from '../domain/fmea-scale';

export interface ActionPayload {
  context?: { cloudId?: string; accountId?: string; [k: string]: unknown };
  [input: string]: unknown;
}
export interface ActionRequestContext {
  principal?: { accountId?: string };
  accountId?: string;
  cloudId?: string;
  installContext?: string;
}

export function cloudIdOf(payload: ActionPayload | undefined, rc: ActionRequestContext | undefined): string | undefined {
  const fromInstall = typeof rc?.installContext === 'string' ? rc.installContext.match(/site\/([^/]+)/)?.[1] : undefined;
  return (payload?.context?.cloudId as string | undefined) ?? rc?.cloudId ?? fromInstall;
}

export function accountIdOf(payload: ActionPayload | undefined, rc: ActionRequestContext | undefined): string | undefined {
  return rc?.principal?.accountId ?? rc?.accountId ?? (payload?.context?.accountId as string | undefined);
}

/** Rovo passes list inputs as one string: "ISO13485-7.3, 21CFR11.10(e)" -> ["ISO13485-7.3", "21CFR11.10(e)"]. */
export function splitList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  return String(raw ?? '')
    .split(/[,;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function bool(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  if (raw == null || raw === '') return fallback;
  return /^(true|yes|1)$/i.test(String(raw).trim());
}

function optStr(raw: unknown): string | undefined {
  const v = raw == null ? '' : String(raw).trim();
  return v || undefined;
}

type ActionFn = (payload: ActionPayload, rc: ActionRequestContext) => Promise<Record<string, unknown>>;

export function buildActions(makeService: ServiceFactory) {
  const run =
    (name: string, body: (svc: ReturnType<ServiceFactory>, p: ActionPayload, actor: { accountId: string }) => Promise<Record<string, unknown>>): ActionFn =>
    async (payload, rc) => {
      const p = payload ?? {};
      try {
        const actor = actorFrom({ accountId: accountIdOf(p, rc) });
        const svc = makeService({ cloudId: cloudIdOf(p, rc) });
        return { ok: true, ...(await body(svc, p, actor)) };
      } catch (err) {
        return { ok: false, error: publicError(err, `action:${name}`).message };
      }
    };

  return {
    assessChangeControlAction: run('assess', async (svc, p) => {
      const { assessment, profile, dossiers, chainVerification } = await svc.getIssueAssessment({ issueKey: String(p.issueKey ?? '') });
      return {
        assessment,
        profileName: profile.name,
        dossierCount: dossiers.length,
        chainVerification,
        fmeaLabels: describeFmeaLabels(assessment.fmea),
        fmeaScale: FMEA_SCALE_REFERENCE,
      };
    }),

    verifySodAction: run('verifySod', async (svc, p, actor) =>
      svc.verifySegregationOfDuties(
        { issueKey: String(p.issueKey ?? ''), approverAccountId: optStr(p.approverAccountId) },
        actor
      )
    ),

    getProjectAuditMatrixAction: run('projectMatrix', async (svc, p) => {
      const { matrix, projectConfig } = await svc.getProjectAuditCenter({ projectKey: String(p.projectKey ?? '') });
      return { matrix, projectConfig };
    }),

    recordFmeaAction: run('recordFmea', async (svc, p, actor) => {
      const res = await svc.saveIssueControlsAndFmea(
        {
          issueKey: String(p.issueKey ?? ''),
          controlIds: splitList(p.controlIds),
          severity: Number(p.severity),
          occurrence: Number(p.occurrence),
          detection: Number(p.detection),
          mitigationPlan: String(p.mitigationPlan ?? ''),
        },
        actor
      );
      return {
        ...res,
        fmeaLabels: describeFmeaLabels(res.assessment?.fmea),
        fmeaScale: FMEA_SCALE_REFERENCE,
      };
    }),

    attachEvidenceAction: run('attachEvidence', async (svc, p, actor) =>
      svc.attachValidationEvidence(
        {
          issueKey: String(p.issueKey ?? ''),
          evidenceType: String(p.evidenceType ?? '').trim().toUpperCase() as any,
          title: String(p.title ?? ''),
          referenceUrl: optStr(p.referenceUrl),
          summary: String(p.summary ?? ''),
        },
        actor
      )
    ),

    approveChangeAction: run('approveChange', async (svc, p, actor) => {
      // Approver is always the invoking user; any approver id the agent supplies is ignored.
      const res = await svc.approveChangeControl(
        {
          issueKey: String(p.issueKey ?? ''),
          reviewerRole: optStr(p.reviewerRole) ?? 'Independent Reviewer',
          rationale: String(p.rationale ?? ''),
        },
        actor
      );
      return { ...res, ok: res.ok };
    }),

    generateDossierAction: run('generateDossier', async (svc, p, actor) =>
      svc.generateAuditDossier(
        {
          issueKey: String(p.issueKey ?? ''),
          confluenceSpaceId: optStr(p.confluenceSpaceId),
          postJiraComment: bool(p.postJiraComment, true),
        },
        actor
      )
    ),

    registerSopAction: run('registerSop', async (svc, p, actor) =>
      svc.registerConfluenceSop(
        {
          pageId: String(p.pageId ?? ''),
          pageTitle: String(p.pageTitle ?? ''),
          projectKey: String(p.projectKey ?? ''),
          controlIds: splitList(p.controlIds),
          reviewCycleDays: p.reviewCycleDays == null || p.reviewCycleDays === '' ? undefined : Number(p.reviewCycleDays),
        },
        actor
      )
    ),
  };
}
