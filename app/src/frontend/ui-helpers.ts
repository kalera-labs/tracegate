import { xcss } from '@forge/react';
import type {
  ChangeControlAssessment,
  ControlMatrixRow,
  EvidenceType,
  RiskTier,
  SodStatus,
} from '../domain/types';

export type LozengeTone = 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success';

export const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.200',
});

export const subtleCardStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.100',
  padding: 'space.150',
});

export const kpiCardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius.200',
  padding: 'space.150',
  minWidth: '150px',
  flexGrow: 1,
});

export const EVIDENCE_TYPE_OPTIONS: Array<{ label: string; value: EvidenceType }> = [
  { label: 'IQ Test (Installation Qualification)', value: 'IQ_TEST' },
  { label: 'OQ Test (Operational Qualification)', value: 'OQ_TEST' },
  { label: 'PQ Test (Performance Qualification)', value: 'PQ_TEST' },
  { label: 'Automated CI / PR Check', value: 'CI_PR_CHECK' },
  { label: 'Security / SAST / Pentest Scan', value: 'SECURITY_SCAN' },
  { label: 'QA / Clinical Peer Review', value: 'QA_REVIEW' },
  { label: 'SOP Training & Rollout Sign-Off', value: 'SOP_TRAINING' },
];

export const REVIEWER_ROLE_OPTIONS: Array<{ label: string; value: string }> = [
  { label: 'QA Lead (Independent Quality Assurance)', value: 'QA_LEAD' },
  { label: 'Compliance Officer (Regulatory Affairs)', value: 'COMPLIANCE_OFFICER' },
  { label: 'CAB Approver (Change Advisory Board)', value: 'CAB_APPROVER' },
  { label: 'Security Reviewer (AppSec / InfoSec)', value: 'SECURITY_REVIEWER' },
  { label: 'Clinical Safety Officer', value: 'CLINICAL_SAFETY_OFFICER' },
];

export const FMEA_RATING_OPTIONS: Array<{ label: string; value: number }> = [
  { label: '1 — Minimal / Remote / Almost Certain Detection', value: 1 },
  { label: '2 — Low', value: 2 },
  { label: '3 — Moderate', value: 3 },
  { label: '4 — High', value: 4 },
  { label: '5 — Critical / Very High / Undetectable', value: 5 },
];

export function formatEvidenceType(type: EvidenceType): string {
  return EVIDENCE_TYPE_OPTIONS.find((opt) => opt.value === type)?.label ?? type;
}

export function verdictPresentation(verdict: ChangeControlAssessment['verdict']): {
  label: string;
  appearance: LozengeTone;
  progressAppearance: 'success' | 'default' | 'inverse';
} {
  switch (verdict) {
    case 'READY_FOR_RELEASE':
      return {
        label: 'READY FOR RELEASE',
        appearance: 'success',
        progressAppearance: 'success',
      };
    case 'CONDITIONAL':
      return {
        label: 'CONDITIONAL',
        appearance: 'moved',
        progressAppearance: 'default',
      };
    case 'BLOCKED':
      return {
        label: 'BLOCKED',
        appearance: 'removed',
        progressAppearance: 'default',
      };
  }
}

export function riskTierPresentation(tier: RiskTier): {
  label: string;
  appearance: LozengeTone;
} {
  switch (tier) {
    case 'LOW':
      return { label: 'LOW RISK', appearance: 'success' };
    case 'MODERATE':
      return { label: 'MODERATE RISK', appearance: 'moved' };
    case 'HIGH':
      return { label: 'HIGH RISK', appearance: 'removed' };
    case 'CRITICAL':
      return { label: 'CRITICAL RISK', appearance: 'removed' };
  }
}

export function sodPresentation(status: SodStatus): {
  label: string;
  appearance: LozengeTone;
} {
  switch (status) {
    case 'VERIFIED_INDEPENDENT':
      return { label: 'SoD VERIFIED INDEPENDENT', appearance: 'success' };
    case 'SAME_TEAM_WARNING':
      return { label: 'SAME-TEAM WARNING', appearance: 'moved' };
    case 'SELF_APPROVAL_VIOLATION':
      return { label: 'SoD SELF-APPROVAL BLOCKED', appearance: 'removed' };
    case 'PENDING_APPROVAL':
      return { label: 'PENDING SIGN-OFF', appearance: 'inprogress' };
  }
}

export function coveragePresentation(status: ControlMatrixRow['coverageStatus']): {
  label: string;
  appearance: LozengeTone;
} {
  switch (status) {
    case 'COVERED_READY':
      return { label: 'COVERED & READY', appearance: 'success' };
    case 'IN_PROGRESS':
      return { label: 'IN PROGRESS', appearance: 'inprogress' };
    case 'AT_RISK':
      return { label: 'AT RISK / BLOCKED', appearance: 'removed' };
    case 'UNMAPPED':
      return { label: 'UNMAPPED', appearance: 'default' };
  }
}

export function computeClientRiskTier(rpn: number): RiskTier {
  if (rpn >= 64) return 'CRITICAL';
  if (rpn >= 36) return 'HIGH';
  if (rpn >= 16) return 'MODERATE';
  return 'LOW';
}

export function shortDigest(digest: string | undefined): string {
  if (!digest) return '—';
  if (digest.length <= 16) return digest;
  return `${digest.slice(0, 12)}…${digest.slice(-6)}`;
}

export function formatIsoDate(iso: string | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function extractTargetValue(event: unknown): string {
  if (typeof event === 'string') return event;
  if (event && typeof event === 'object' && 'target' in event) {
    const target = (event as { target?: { value?: unknown } }).target;
    if (typeof target?.value === 'string') return target.value;
    if (typeof target?.value === 'number') return String(target.value);
  }
  return '';
}

export function extractTargetChecked(event: unknown): boolean {
  if (typeof event === 'boolean') return event;
  if (event && typeof event === 'object' && 'target' in event) {
    const target = (event as { target?: { checked?: unknown } }).target;
    if (typeof target?.checked === 'boolean') return target.checked;
  }
  return false;
}
