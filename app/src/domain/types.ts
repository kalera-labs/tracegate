export type IndustryProfileId = 'MEDTECH_HEALTHCARE' | 'FINANCIAL_SERVICES';

export type RiskTier = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';

export type EvidenceType =
  | 'IQ_TEST'
  | 'OQ_TEST'
  | 'PQ_TEST'
  | 'CI_PR_CHECK'
  | 'SECURITY_SCAN'
  | 'QA_REVIEW'
  | 'SOP_TRAINING';

export type SodStatus =
  | 'VERIFIED_INDEPENDENT'
  | 'SAME_TEAM_WARNING'
  | 'SELF_APPROVAL_VIOLATION'
  | 'PENDING_APPROVAL';

export interface RegulatoryControl {
  id: string;
  framework: string;
  title: string;
  clause: string;
  description: string;
  industry: IndustryProfileId;
  requiresIndependentSod: boolean;
  minimumEvidenceCount: number;
}

export interface IndustryProfile {
  id: IndustryProfileId;
  name: string;
  tagline: string;
  frameworks: string[];
  controls: RegulatoryControl[];
}

export interface ProjectComplianceConfig {
  projectKey: string;
  industryProfile: IndustryProfileId;
  defaultConfluenceSpaceId?: string;
  strictSodEnabled: boolean;
  updatedAt: string;
}

export interface FmeaAssessment {
  severity: number; // 1-5
  occurrence: number; // 1-5
  detection: number; // 1-5
  rpn: number; // 1-125
  riskTier: RiskTier;
  mitigationPlan: string;
  assessedBy?: string;
  assessedAt: string;
}

export interface ValidationEvidenceItem {
  id: string;
  evidenceType: EvidenceType;
  title: string;
  referenceUrl?: string;
  summary: string;
  recordedBy: string;
  recordedAt: string;
  sha256: string;
}

export interface ComplianceApproval {
  approverAccountId: string;
  approverDisplayName: string;
  reviewerRole: string;
  rationale: string;
  approvedAt: string;
  sodStatusAtApproval: SodStatus;
}

export interface IssueComplianceRecord {
  issueKey: string;
  projectKey: string;
  controlIds: string[];
  fmea?: FmeaAssessment;
  evidenceItems: ValidationEvidenceItem[];
  approval?: ComplianceApproval;
  linkedSopPageIds: string[];
  updatedAt: string;
}

export interface SopControlRegistration {
  pageId: string;
  pageTitle: string;
  pageUrl?: string;
  projectKey: string;
  controlIds: string[];
  reviewCycleDays: number;
  lastReviewedAt: string;
  registeredBy: string;
  registeredAt: string;
}

export interface TeamInfo {
  ari: string;
  name: string;
}

export interface GraphRelatedItem {
  id: string;
  key?: string;
  title: string;
  relationship: string;
  status?: string;
}

export interface GraphGoal {
  id: string;
  name: string;
  status?: string;
}

export interface GraphDevArtifact {
  id: string;
  type: 'PULL_REQUEST' | 'COMMIT' | 'DEPLOYMENT' | 'BUILD' | 'DESIGN' | 'OTHER';
  title: string;
  url?: string;
  state?: string;
}

export interface TwgContextSnapshot {
  source: 'teamwork-graph' | 'hybrid-fallback' | 'rest-fallback';
  queriesExecuted: number;
  queriesWithData: number;
  authorTeams: TeamInfo[];
  approverTeams: TeamInfo[];
  relatedWorkItems: GraphRelatedItem[];
  linkedGoals: GraphGoal[];
  developmentArtifacts: GraphDevArtifact[];
  sopOwners: Array<{ accountId?: string; displayName: string; pageId: string }>;
  downstreamSopPages: Array<{ pageId: string; title: string }>;
  notes: string[];
}

export interface SodEvaluation {
  status: SodStatus;
  hardBlocker: boolean;
  authorAccountId?: string;
  authorDisplayName?: string;
  assigneeAccountId?: string;
  assigneeDisplayName?: string;
  historicalAssigneeIds: string[];
  approverAccountId?: string;
  approverDisplayName?: string;
  authorTeams: TeamInfo[];
  approverTeams: TeamInfo[];
  sharedTeams: TeamInfo[];
  independentTeams: TeamInfo[];
  verificationSource: 'rest-changelog' | 'rest-changelog+teamwork-graph';
  summary: string;
  recommendation: string;
}

export interface SopDriftWarning {
  pageId: string;
  pageTitle: string;
  reason: 'REVIEW_OVERDUE' | 'CHANGE_NEWER_THAN_SOP' | 'UNLINKED_CONTROL_SOP';
  details: string;
  daysSinceReview: number;
}

export interface PillarBreakdown {
  controlMapping: { score: number; max: 20; detail: string };
  fmeaRisk: { score: number; max: 20; detail: string };
  segregationOfDuties: { score: number; max: 25; detail: string };
  sopAndCapaTraceability: { score: number; max: 15; detail: string };
  validationEvidence: { score: number; max: 20; detail: string };
}

export interface HistoricalContributor {
  accountId: string;
  displayName?: string;
  role?: 'PREVIOUS_ASSIGNEE' | 'IMPLEMENTER';
}

export interface JiraIssueSnapshot {
  id: string;
  key: string;
  projectId: string;
  projectKey: string;
  summary: string;
  issueType: string;
  status: string;
  priority?: string;
  updatedAt: string;
  creatorAccountId?: string;
  creatorDisplayName?: string;
  assigneeAccountId?: string;
  assigneeDisplayName?: string;
  historicalAssignees?: HistoricalContributor[];
  labels: string[];
  linkedIssues: GraphRelatedItem[];
}

export interface ChangeControlAssessment {
  issue: JiraIssueSnapshot;
  industryProfile: IndustryProfileId;
  readinessScore: number;
  verdict: 'READY_FOR_RELEASE' | 'CONDITIONAL' | 'BLOCKED';
  pillars: PillarBreakdown;
  mappedControls: RegulatoryControl[];
  fmea?: FmeaAssessment;
  sod: SodEvaluation;
  evidenceItems: ValidationEvidenceItem[];
  linkedSops: SopControlRegistration[];
  sopDriftWarnings: SopDriftWarning[];
  twgContext: TwgContextSnapshot;
  blockers: string[];
  recommendations: string[];
  disclaimer: string;
  assessedAt: string;
}

export interface AuditDossierRecord {
  dossierId: string;
  issueKey: string;
  projectKey: string;
  industryProfile: IndustryProfileId;
  readinessScore: number;
  verdict: ChangeControlAssessment['verdict'];
  rpn?: number;
  riskTier?: RiskTier;
  sodStatus: SodStatus;
  controlIds: string[];
  evidenceCount: number;
  previousDigest: string;
  sha256Digest: string;
  canonicalPayloadJson: string;
  confluencePageId?: string;
  confluencePageUrl?: string;
  jiraCommentPosted: boolean;
  generatedBy: string;
  generatedAt: string;
}

export interface DossierChainVerification {
  valid: boolean;
  checkedCount: number;
  brokenDossierIds: string[];
  details: string;
  verifiedAt: string;
}

export interface ControlMatrixRow {
  control: RegulatoryControl;
  linkedIssueKeys: string[];
  readyIssueCount: number;
  blockedIssueCount: number;
  linkedSopCount: number;
  coverageStatus: 'COVERED_READY' | 'IN_PROGRESS' | 'AT_RISK' | 'UNMAPPED';
}

export interface ProjectAuditMatrix {
  projectKey: string;
  industryProfile: IndustryProfileId;
  totalIssuesAudited: number;
  averageReadinessScore: number;
  readyCount: number;
  conditionalCount: number;
  blockedCount: number;
  sodViolationCount: number;
  sopDriftCount: number;
  controlRows: ControlMatrixRow[];
  issueSummaries: Array<{
    issueKey: string;
    summary: string;
    status: string;
    readinessScore: number;
    verdict: ChangeControlAssessment['verdict'];
    rpn?: number;
    riskTier?: RiskTier;
    sodStatus: SodStatus;
    controlIds: string[];
    blockerCount: number;
  }>;
  recentDossiers: AuditDossierRecord[];
  chainIntegrityValid: boolean;
  chainVerification: DossierChainVerification;
  disclaimer: string;
  generatedAt: string;
}
