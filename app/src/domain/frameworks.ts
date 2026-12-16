import type { IndustryProfile, IndustryProfileId, RegulatoryControl } from './types';

export const INDUSTRY_PROFILES: Record<IndustryProfileId, IndustryProfile> = {
  MEDTECH_HEALTHCARE: {
    id: 'MEDTECH_HEALTHCARE',
    name: 'Healthcare & MedTech (GxP / Clinical)',
    tagline: 'FDA 21 CFR Part 11, ISO 13485:2016, ISO 14971, and HIPAA Security Rule',
    frameworks: ['FDA 21 CFR Part 11', 'ISO 13485:2016', 'ISO 14971', 'HIPAA Security Rule'],
    controls: [
      {
        id: 'CFR-11.10E',
        framework: 'FDA 21 CFR Part 11',
        clause: '§11.10(e)',
        title: 'Time-Stamped Audit Trails',
        description:
          'Use of secure, computer-generated, time-stamped audit trails to independently record operator entries and changes.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'CFR-11.10G',
        framework: 'FDA 21 CFR Part 11',
        clause: '§11.10(g)',
        title: 'Authority & Segregation Checks',
        description:
          'Authority checks to ensure only authorized, independent individuals access, alter, or sign regulated electronic records.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'CFR-11.50',
        framework: 'FDA 21 CFR Part 11',
        clause: '§11.50',
        title: 'Electronic Signature Manifestation',
        description:
          'Signed electronic records must capture printed signer identity, timestamp, and compliance meaning of approval.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'ISO-13485-7.3.9',
        framework: 'ISO 13485:2016',
        clause: '§7.3.9',
        title: 'Control of Design & Development Changes',
        description:
          'Evaluate impact of changes on constituent parts, risk management, and verify/validate prior to implementation.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 2,
      },
      {
        id: 'ISO-13485-8.5.2',
        framework: 'ISO 13485:2016',
        clause: '§8.5.2',
        title: 'CAPA Traceability & Effectiveness',
        description:
          'Corrective and Preventive Actions must be linked to root cause, risk controls, and verified for effectiveness.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 2,
      },
      {
        id: 'ISO-14971-7',
        framework: 'ISO 14971',
        clause: '§7',
        title: 'FMEA Risk Control Analysis',
        description:
          'Quantify clinical/safety risk via FMEA (Severity × Occurrence × Detection) and verify residual risk mitigations.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'HIPAA-164.312A',
        framework: 'HIPAA Security Rule',
        clause: '§164.312(a)(1)',
        title: 'ePHI Technical Access Control',
        description:
          'Enforce unique user IDs, emergency access procedures, automatic session timeout, and encryption for ePHI.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'HIPAA-164.312B',
        framework: 'HIPAA Security Rule',
        clause: '§164.312(b)',
        title: 'ePHI Audit Controls',
        description:
          'Implement hardware, software, and procedural mechanisms that record and examine activity in ePHI systems.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: false,
        minimumEvidenceCount: 1,
      },
      {
        id: 'HIPAA-164.312E',
        framework: 'HIPAA Security Rule',
        clause: '§164.312(e)(1)',
        title: 'ePHI Transmission & Key Security',
        description:
          'Guard against unauthorized access to ePHI transmitted over electronic networks via validated encryption controls.',
        industry: 'MEDTECH_HEALTHCARE',
        requiresIndependentSod: true,
        minimumEvidenceCount: 2,
      },
    ],
  },

  FINANCIAL_SERVICES: {
    id: 'FINANCIAL_SERVICES',
    name: 'Financial Services & FinTech (SOX / PCI / DORA)',
    tagline: 'SOX 404 ITGC, PCI-DSS v4.0, and EU DORA Operational Resilience',
    frameworks: ['SOX 404 ITGC', 'PCI-DSS v4.0', 'EU DORA'],
    controls: [
      {
        id: 'SOX-404-CHG',
        framework: 'SOX 404 ITGC',
        clause: 'ITGC-CM1',
        title: 'Formal Change Authorization & Testing',
        description:
          'All changes to financially significant systems require documented risk assessment, testing, and formal approval.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: true,
        minimumEvidenceCount: 2,
      },
      {
        id: 'SOX-404-SOD',
        framework: 'SOX 404 ITGC',
        clause: 'ITGC-CM2',
        title: 'Segregation of Duties (Dev vs. Approver)',
        description:
          'Developers and change implementers must be strictly separated from production change approvers.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'SOX-404-EVID',
        framework: 'SOX 404 ITGC',
        clause: 'ITGC-CM3',
        title: 'Tamper-Evident Audit Retention',
        description:
          'Retain verifiable, time-stamped evidence of change tickets, test runs, and approvals for external audit.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: false,
        minimumEvidenceCount: 1,
      },
      {
        id: 'PCI-6.3.2',
        framework: 'PCI-DSS v4.0',
        clause: '§6.3.2',
        title: 'Bespoke Software Change & Vuln Control',
        description:
          'Track and review custom code changes with security scanning prior to cardholder-data environment release.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: true,
        minimumEvidenceCount: 2,
      },
      {
        id: 'PCI-6.5.1',
        framework: 'PCI-DSS v4.0',
        clause: '§6.5.1',
        title: 'Change Impact & Backout Procedures',
        description:
          'Document security impact, backout/rollback plans, and formal management sign-off for CDE changes.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'PCI-10.2.1',
        framework: 'PCI-DSS v4.0',
        clause: '§10.2.1',
        title: 'Automated Tamper-Protected Audit Logs',
        description:
          'Capture automated, protected audit trails for all administrative and regulated system modifications.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: false,
        minimumEvidenceCount: 1,
      },
      {
        id: 'DORA-ICT-9',
        framework: 'EU DORA',
        clause: 'Art. 9',
        title: 'ICT Change Risk & Resilience Testing',
        description:
          'Assess operational resilience risk and validate fault-tolerance before deploying changes to critical ICT functions.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: true,
        minimumEvidenceCount: 2,
      },
      {
        id: 'DORA-ICT-11',
        framework: 'EU DORA',
        clause: 'Art. 11',
        title: 'Recovery & Rollback Verification',
        description:
          'Validate recovery point/time objectives and rollback procedures for high-impact financial service changes.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      },
      {
        id: 'FIN-SOP-REV',
        framework: 'Financial Ops Governance',
        clause: 'SOP-GOV-1',
        title: 'Runbook & SOP Alignment',
        description:
          'Ensure operational runbooks and compliance SOPs in Confluence are updated alongside production changes.',
        industry: 'FINANCIAL_SERVICES',
        requiresIndependentSod: false,
        minimumEvidenceCount: 1,
      },
    ],
  },
};

export function getIndustryProfile(profileId: IndustryProfileId): IndustryProfile {
  return INDUSTRY_PROFILES[profileId] ?? INDUSTRY_PROFILES.MEDTECH_HEALTHCARE;
}

export function getAllControls(profileId?: IndustryProfileId): RegulatoryControl[] {
  if (profileId) {
    return getIndustryProfile(profileId).controls;
  }
  return [
    ...INDUSTRY_PROFILES.MEDTECH_HEALTHCARE.controls,
    ...INDUSTRY_PROFILES.FINANCIAL_SERVICES.controls,
  ];
}

export function resolveControls(
  controlIds: string[],
  profileId: IndustryProfileId
): RegulatoryControl[] {
  const byId = new Map<string, RegulatoryControl>();
  for (const c of getAllControls()) {
    byId.set(c.id.toUpperCase(), c);
  }
  const seen = new Set<string>();
  const resolved: RegulatoryControl[] = [];
  for (const rawId of controlIds) {
    const normalized = rawId.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    const match = byId.get(normalized);
    if (match) {
      resolved.push(match);
    } else {
      resolved.push({
        id: normalized,
        framework: getIndustryProfile(profileId).frameworks[0] ?? 'Custom Control',
        clause: 'Custom',
        title: `Custom Regulatory Control (${normalized})`,
        description: 'Organization-defined compliance control mapped to this change request.',
        industry: profileId,
        requiresIndependentSod: true,
        minimumEvidenceCount: 1,
      });
    }
  }
  return resolved;
}
