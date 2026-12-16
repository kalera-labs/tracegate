// Forge entry point. Handlers named in manifest.yml `function:` entries.
import Resolver from '@forge/resolver';
import { forgeConfluenceRequester, forgeJiraRequester } from './services/http';
import { JiraService } from './services/jira';
import { ConfluenceService } from './services/confluence';
import { StorageService, createForgeKv } from './services/storage';
import { forgeGraphRequester } from './services/twg';
import { TraceGateService } from './services/tracegate';
import { buildResolvers, RESOLVER_NAMES, type ServiceFactory } from './resolvers/index';
import { buildActions } from './actions/index';

// All product calls run asUser so Jira/Confluence permissions of the invoking user apply.
export const makeService: ServiceFactory = ({ cloudId }) =>
  new TraceGateService({
    jira: new JiraService(forgeJiraRequester(false)),
    confluence: new ConfluenceService(forgeConfluenceRequester(false)),
    storage: new StorageService(createForgeKv()),
    graphRequest: forgeGraphRequester(),
    cloudId,
  });

const handlers = buildResolvers(makeService);
const resolver = new Resolver();
for (const name of RESOLVER_NAMES) {
  resolver.define(name, (req: any) => (handlers[name] as any)(req.payload, req.context));
}
export const resolverHandler = resolver.getDefinitions();

const actions = buildActions(makeService);
export const assessChangeControlAction = actions.assessChangeControlAction;
export const verifySodAction = actions.verifySodAction;
export const getProjectAuditMatrixAction = actions.getProjectAuditMatrixAction;
export const recordFmeaAction = actions.recordFmeaAction;
export const attachEvidenceAction = actions.attachEvidenceAction;
export const approveChangeAction = actions.approveChangeAction;
export const generateDossierAction = actions.generateDossierAction;
export const registerSopAction = actions.registerSopAction;
