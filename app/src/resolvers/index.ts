// Forge-free resolver layer: maps UI `invoke(name, payload)` calls onto TraceGateService.
// src/index.ts wires these into @forge/resolver; tests call them directly.
import type { TraceGateResolverContract as C, ResolverName } from '../domain/contracts';
import { TraceGateInputError, type Actor, type TraceGateService } from '../services/tracegate';

/** Subset of the Forge resolver request we rely on. */
export interface InvocationContext {
  accountId?: string;
  cloudId?: string;
  localId?: string;
  extension?: Record<string, any>;
}

export type ServiceFactory = (ctx: { cloudId?: string }) => TraceGateService;

export class TraceGateAuthError extends Error {
  constructor(message = 'No signed-in Atlassian user on this request') {
    super(message);
    this.name = 'TraceGateAuthError';
  }
}

export function actorFrom(ctx: InvocationContext | undefined): Actor {
  const accountId = String(ctx?.accountId ?? '').trim();
  // Anonymous / app-only invocations never reach the service: every call is attributed to a user.
  if (!accountId || accountId === 'unidentified') throw new TraceGateAuthError();
  return { accountId };
}

/** Errors safe to show the user verbatim; everything else is logged and replaced with a generic message. */
export function publicError(err: unknown, where: string): Error {
  if (err instanceof TraceGateInputError || err instanceof TraceGateAuthError) return new Error(err.message);
  const e = err as any;
  const status = Number(e?.status ?? e?.statusCode);
  if (status === 403 || status === 401) return new Error('You do not have permission to perform this action');
  if (status === 404) return new Error('The requested Jira or Confluence item was not found or is not visible to you');
  console.error(`[tracegate] ${where} failed:`, e?.name ?? 'Error', e?.message ?? String(e));
  return new Error('TraceGate could not complete the request. Please retry.');
}

type Handler<N extends ResolverName> = (payload: C[N]['req'], ctx: InvocationContext) => Promise<C[N]['res']>;
export type ResolverHandlers = { [N in ResolverName]: Handler<N> };

export function buildResolvers(makeService: ServiceFactory): ResolverHandlers {
  const svc = (ctx: InvocationContext) => makeService({ cloudId: ctx?.cloudId });
  const p = <T>(payload: T): T => (payload ?? ({} as T));

  const handlers: ResolverHandlers = {
    getIssueAssessment: async (payload, ctx) => (actorFrom(ctx), svc(ctx).getIssueAssessment(p(payload))),
    saveIssueControlsAndFmea: async (payload, ctx) => svc(ctx).saveIssueControlsAndFmea(p(payload), actorFrom(ctx)),
    attachValidationEvidence: async (payload, ctx) => svc(ctx).attachValidationEvidence(p(payload), actorFrom(ctx)),
    approveChangeControl: async (payload, ctx) => svc(ctx).approveChangeControl(p(payload), actorFrom(ctx)),
    generateAuditDossier: async (payload, ctx) => svc(ctx).generateAuditDossier(p(payload), actorFrom(ctx)),
    verifyProjectDossierChain: async (payload, ctx) => (actorFrom(ctx), svc(ctx).verifyProjectDossierChain(p(payload))),
    getProjectAuditCenter: async (payload, ctx) => (actorFrom(ctx), svc(ctx).getProjectAuditCenter(p(payload))),
    updateProjectConfig: async (payload, ctx) => (actorFrom(ctx), svc(ctx).updateProjectConfig(p(payload))),
    seedDemoWorkspace: async (payload, ctx) => svc(ctx).seedDemoWorkspace(p(payload), actorFrom(ctx)),
    getConfluenceSopStatus: async (payload, ctx) => (actorFrom(ctx), svc(ctx).getConfluenceSopStatus(p(payload))),
    registerConfluenceSop: async (payload, ctx) => svc(ctx).registerConfluenceSop(p(payload), actorFrom(ctx)),
  };

  // Wrap every handler so non-input errors never leak internals to the UI.
  for (const name of Object.keys(handlers) as ResolverName[]) {
    const inner = handlers[name] as Handler<any>;
    (handlers as any)[name] = async (payload: any, ctx: InvocationContext) => {
      try {
        return await inner(payload, ctx);
      } catch (err) {
        throw publicError(err, name);
      }
    };
  }
  return handlers;
}

export const RESOLVER_NAMES: ResolverName[] = [
  'getIssueAssessment',
  'saveIssueControlsAndFmea',
  'attachValidationEvidence',
  'approveChangeControl',
  'generateAuditDossier',
  'verifyProjectDossierChain',
  'getProjectAuditCenter',
  'updateProjectConfig',
  'seedDemoWorkspace',
  'getConfluenceSopStatus',
  'registerConfluenceSop',
];
