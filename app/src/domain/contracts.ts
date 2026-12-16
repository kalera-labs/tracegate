import type {
  AuditDossierRecord,
  ChangeControlAssessment,
  DossierChainVerification,
  EvidenceType,
  IndustryProfile,
  IndustryProfileId,
  ProjectAuditMatrix,
  ProjectComplianceConfig,
  RegulatoryControl,
  SopControlRegistration,
  ValidationEvidenceItem,
} from './types';

export interface ConfluenceSpaceSummary {
  id: string;
  key: string;
  name: string;
}

/**
 * Shared Forge UI <-> Backend Resolver contract.
 * Frontends invoke these exact names via `@forge/bridge` `invoke(name, payload)`.
 */
export interface TraceGateResolverContract {
  getIssueAssessment: {
    req: { issueKey: string };
    res: {
      assessment: ChangeControlAssessment;
      profile: IndustryProfile;
      projectConfig: ProjectComplianceConfig;
      availableControls: RegulatoryControl[];
      dossiers: AuditDossierRecord[];
      chainVerification: DossierChainVerification;
    };
  };

  saveIssueControlsAndFmea: {
    req: {
      issueKey: string;
      controlIds: string[];
      severity: number;
      occurrence: number;
      detection: number;
      mitigationPlan: string;
    };
    res: {
      assessment: ChangeControlAssessment;
    };
  };

  attachValidationEvidence: {
    req: {
      issueKey: string;
      evidenceType: EvidenceType;
      title: string;
      referenceUrl?: string;
      summary: string;
    };
    res: {
      assessment: ChangeControlAssessment;
      evidenceItem: ValidationEvidenceItem;
    };
  };

  approveChangeControl: {
    req: {
      issueKey: string;
      reviewerRole: string;
      rationale: string;
    };
    res: {
      ok: boolean;
      error?: string;
      assessment: ChangeControlAssessment;
    };
  };

  generateAuditDossier: {
    req: {
      issueKey: string;
      confluenceSpaceId?: string;
      postJiraComment?: boolean;
    };
    res: {
      dossier: AuditDossierRecord;
      assessment: ChangeControlAssessment;
      chainVerification: DossierChainVerification;
    };
  };

  verifyProjectDossierChain: {
    req: { projectKey: string };
    res: {
      chainVerification: DossierChainVerification;
      dossiers: AuditDossierRecord[];
    };
  };

  getProjectAuditCenter: {
    req: { projectKey: string };
    res: {
      matrix: ProjectAuditMatrix;
      projectConfig: ProjectComplianceConfig;
      availableProfiles: IndustryProfile[];
      spaces: ConfluenceSpaceSummary[];
    };
  };

  updateProjectConfig: {
    req: {
      projectKey: string;
      industryProfile: IndustryProfileId;
      defaultConfluenceSpaceId?: string;
      strictSodEnabled?: boolean;
    };
    res: {
      projectConfig: ProjectComplianceConfig;
    };
  };

  seedDemoWorkspace: {
    req: {
      projectKey: string;
      projectId?: string;
      industryProfile?: IndustryProfileId;
    };
    res: {
      seededIssueKeys: string[];
      summary: string;
    };
  };

  getConfluenceSopStatus: {
    req: {
      pageId: string;
      pageTitle?: string;
    };
    res: {
      registration: SopControlRegistration | null;
      availableControls: RegulatoryControl[];
      driftSummary: string;
    };
  };

  registerConfluenceSop: {
    req: {
      pageId: string;
      pageTitle: string;
      projectKey: string;
      controlIds: string[];
      reviewCycleDays?: number;
    };
    res: {
      registration: SopControlRegistration;
    };
  };
}

export type ResolverName = keyof TraceGateResolverContract;
