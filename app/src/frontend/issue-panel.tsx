import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Checkbox,
  Code,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Tag,
  TagGroup,
  Text,
  TextArea,
  Textfield,
  Toggle,
  useProductContext,
} from '@forge/react';
import type {
  AuditDossierRecord,
  ChangeControlAssessment,
  DossierChainVerification,
  EvidenceType,
  IndustryProfile,
  ProjectComplianceConfig,
  RegulatoryControl,
} from '../domain/types';
import { callResolver, getErrorMessage } from './api';
import {
  cardStyle,
  computeClientRiskTier,
  EVIDENCE_TYPE_OPTIONS,
  extractTargetChecked,
  extractTargetValue,
  FMEA_RATING_OPTIONS,
  formatEvidenceType,
  formatIsoDate,
  formatLiveRpnLabel,
  formatRpnLabel,
  isValidRpn,
  REVIEWER_ROLE_OPTIONS,
  riskTierPresentation,
  rpnLozengeAppearance,
  shortDigest,
  sodPresentation,
  subtleCardStyle,
  verdictPresentation,
} from './ui-helpers';

interface IssuePanelState {
  assessment: ChangeControlAssessment;
  profile: IndustryProfile;
  projectConfig: ProjectComplianceConfig;
  availableControls: RegulatoryControl[];
  dossiers: AuditDossierRecord[];
  chainVerification: DossierChainVerification;
}

const IssuePanelApp = () => {
  const context = useProductContext();
  const issueKey = (context?.extension?.issue as { key?: string } | undefined)?.key;

  const [data, setData] = useState<IssuePanelState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'information';
    title: string;
    message: string;
  } | null>(null);

  // Controls & FMEA form state
  const [selectedControlIds, setSelectedControlIds] = useState<string[]>([]);
  const [severity, setSeverity] = useState<number>(3);
  const [occurrence, setOccurrence] = useState<number>(2);
  const [detection, setDetection] = useState<number>(2);
  const [mitigationPlan, setMitigationPlan] = useState<string>('');
  const [savingFmea, setSavingFmea] = useState<boolean>(false);

  // Evidence form state
  const [evidenceType, setEvidenceType] = useState<EvidenceType>('OQ_TEST');
  const [evidenceTitle, setEvidenceTitle] = useState<string>('');
  const [evidenceUrl, setEvidenceUrl] = useState<string>('');
  const [evidenceSummary, setEvidenceSummary] = useState<string>('');
  const [attachingEvidence, setAttachingEvidence] = useState<boolean>(false);

  // SoD Sign-Off form state
  const [reviewerRole, setReviewerRole] = useState<string>('QA_LEAD');
  const [approvalRationale, setApprovalRationale] = useState<string>('');
  const [approving, setApproving] = useState<boolean>(false);

  // Dossier state
  const [dossierSpaceId, setDossierSpaceId] = useState<string>('');
  const [postJiraComment, setPostJiraComment] = useState<boolean>(true);
  const [generatingDossier, setGeneratingDossier] = useState<boolean>(false);
  const [verifyingChain, setVerifyingChain] = useState<boolean>(false);

  const hydrateFormsFromAssessment = useCallback((assessment: ChangeControlAssessment) => {
    setSelectedControlIds(assessment.mappedControls.map((c) => c.id));
    if (assessment.fmea) {
      setSeverity(assessment.fmea.severity);
      setOccurrence(assessment.fmea.occurrence);
      setDetection(assessment.fmea.detection);
      setMitigationPlan(assessment.fmea.mitigationPlan ?? '');
    }
  }, []);

  const loadIssueData = useCallback(async () => {
    if (!issueKey) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callResolver('getIssueAssessment', { issueKey });
      setData(res);
      hydrateFormsFromAssessment(res.assessment);
      setDossierSpaceId(res.projectConfig.defaultConfluenceSpaceId ?? '');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [issueKey, hydrateFormsFromAssessment]);

  useEffect(() => {
    if (issueKey) {
      void loadIssueData();
    }
  }, [issueKey, loadIssueData]);

  const previewRpn = severity * occurrence * detection;
  const previewTier = computeClientRiskTier(previewRpn);
  const previewTierUi = riskTierPresentation(previewTier);

  const controlsByFramework = useMemo(() => {
    const groups = new Map<string, RegulatoryControl[]>();
    for (const control of data?.availableControls ?? []) {
      const list = groups.get(control.framework) ?? [];
      list.push(control);
      groups.set(control.framework, list);
    }
    return Array.from(groups.entries());
  }, [data?.availableControls]);

  const toggleControl = (controlId: string, checked: boolean) => {
    setSelectedControlIds((prev) => {
      if (checked) {
        return prev.includes(controlId) ? prev : [...prev, controlId];
      }
      return prev.filter((id) => id !== controlId);
    });
  };

  const handleSaveFmea = async () => {
    if (!issueKey) return;
    setSavingFmea(true);
    setFeedback(null);
    try {
      const res = await callResolver('saveIssueControlsAndFmea', {
        issueKey,
        controlIds: selectedControlIds,
        severity,
        occurrence,
        detection,
        mitigationPlan: mitigationPlan.trim(),
      });
      setData((prev) => (prev ? { ...prev, assessment: res.assessment } : prev));
      setFeedback({
        tone: 'success',
        title: 'Controls & FMEA Risk Assessment Saved',
        message: `Updated ${selectedControlIds.length} control(s) and FMEA RPN ${res.assessment.fmea?.rpn ?? previewRpn} (${res.assessment.fmea?.riskTier ?? previewTier}). New Readiness Score: ${res.assessment.readinessScore}/100.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Failed to Save Assessment',
        message: getErrorMessage(err),
      });
    } finally {
      setSavingFmea(false);
    }
  };

  const handleAttachEvidence = async () => {
    if (!issueKey) return;
    if (!evidenceTitle.trim() || !evidenceSummary.trim()) {
      setFeedback({
        tone: 'error',
        title: 'Missing Evidence Fields',
        message: 'Provide both an Evidence Title and an Objective Summary / Test Result before attaching.',
      });
      return;
    }
    setAttachingEvidence(true);
    setFeedback(null);
    try {
      const res = await callResolver('attachValidationEvidence', {
        issueKey,
        evidenceType,
        title: evidenceTitle.trim(),
        referenceUrl: evidenceUrl.trim() || undefined,
        summary: evidenceSummary.trim(),
      });
      setData((prev) => (prev ? { ...prev, assessment: res.assessment } : prev));
      setEvidenceTitle('');
      setEvidenceUrl('');
      setEvidenceSummary('');
      setFeedback({
        tone: 'success',
        title: 'SHA-256 Validation Evidence Attached',
        message: `Logged "${res.evidenceItem.title}" with digest ${shortDigest(res.evidenceItem.sha256)}. Readiness Score: ${res.assessment.readinessScore}/100.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Failed to Attach Evidence',
        message: getErrorMessage(err),
      });
    } finally {
      setAttachingEvidence(false);
    }
  };

  const handleApproveChange = async () => {
    if (!issueKey) return;
    if (approvalRationale.trim().length < 5) {
      setFeedback({
        tone: 'error',
        title: 'Rationale Required',
        message: 'Enter a brief formal review rationale (at least 5 characters) for the change-control audit log.',
      });
      return;
    }
    setApproving(true);
    setFeedback(null);
    try {
      const res = await callResolver('approveChangeControl', {
        issueKey,
        reviewerRole,
        rationale: approvalRationale.trim(),
      });
      setData((prev) => (prev ? { ...prev, assessment: res.assessment } : prev));
      if (!res.ok) {
        setFeedback({
          tone: 'error',
          title: 'Segregation of Duties (SoD) Blocked Sign-Off',
          message:
            res.error ??
            'Self-approval is blocked because the current user is the issue creator, current assignee, or historical implementer.',
        });
      } else {
        setApprovalRationale('');
        setFeedback({
          tone: 'success',
          title: 'Change-Control Sign-Off Recorded',
          message: `Approved under role ${reviewerRole}. SoD status: ${res.assessment.sod.status}. Readiness Score: ${res.assessment.readinessScore}/100.`,
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Approval Request Failed',
        message: getErrorMessage(err),
      });
    } finally {
      setApproving(false);
    }
  };

  const handleGenerateDossier = async () => {
    if (!issueKey) return;
    setGeneratingDossier(true);
    setFeedback(null);
    try {
      const res = await callResolver('generateAuditDossier', {
        issueKey,
        confluenceSpaceId: dossierSpaceId.trim(),
        postJiraComment,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              assessment: res.assessment,
              chainVerification: res.chainVerification,
              dossiers: [res.dossier, ...prev.dossiers.filter((d) => d.dossierId !== res.dossier.dossierId)],
            }
          : prev,
      );
      setFeedback({
        tone: 'success',
        title: 'Tamper-Evident SHA-256 Audit Dossier Generated',
        message: `Dossier ${res.dossier.dossierId} chained with SHA-256 ${shortDigest(res.dossier.sha256Digest)}${
          res.dossier.confluencePageId ? ' and published to Confluence.' : ' and persisted in Forge KVS.'
        }`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Failed to Generate Dossier',
        message: getErrorMessage(err),
      });
    } finally {
      setGeneratingDossier(false);
    }
  };

  const handleVerifyIntegrity = async () => {
    if (!data) return;
    setVerifyingChain(true);
    setFeedback(null);
    try {
      const res = await callResolver('verifyProjectDossierChain', {
        projectKey: data.assessment.issue.projectKey,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              chainVerification: res.chainVerification,
              dossiers: res.dossiers.filter((d) => d.issueKey === issueKey),
            }
          : prev,
      );
      setFeedback({
        tone: res.chainVerification.valid ? 'success' : 'error',
        title: res.chainVerification.valid
          ? 'Cryptographic Chain Integrity Verified'
          : 'Tampering / Broken Hash Link Detected',
        message: res.chainVerification.details,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Chain Verification Failed',
        message: getErrorMessage(err),
      });
    } finally {
      setVerifyingChain(false);
    }
  };

  if (!issueKey || loading) {
    return (
      <Box xcss={cardStyle}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text>Loading TraceGate regulatory readiness assessment…</Text>
        </Inline>
      </Box>
    );
  }

  if (error || !data) {
    return (
      <SectionMessage appearance="error" title="Unable to load TraceGate assessment">
        <Stack space="space.100">
          <Text>{error ?? 'No assessment payload returned from Forge resolver.'}</Text>
          <Button appearance="primary" onClick={() => void loadIssueData()}>
            Retry
          </Button>
        </Stack>
      </SectionMessage>
    );
  }

  const { assessment, profile, dossiers, chainVerification } = data;
  const verdictUi = verdictPresentation(assessment.verdict);
  const sodUi = sodPresentation(assessment.sod.status);
  const fmeaUi = assessment.fmea ? riskTierPresentation(assessment.fmea.riskTier) : null;

  const pillarRows = [
    { name: '1. Regulatory Control Mapping', ...assessment.pillars.controlMapping },
    { name: '2. FMEA Risk Assessment', ...assessment.pillars.fmeaRisk },
    { name: '3. Segregation of Duties (SoD)', ...assessment.pillars.segregationOfDuties },
    { name: '4. SOP & CAPA Traceability', ...assessment.pillars.sopAndCapaTraceability },
    { name: '5. Validation Evidence', ...assessment.pillars.validationEvidence },
  ];

  const evidenceRows = assessment.evidenceItems.map((item, idx) => ({
    key: item.id || `ev-${idx}`,
    cells: [
      { key: 'type', content: <Lozenge appearance="inprogress">{item.evidenceType}</Lozenge> },
      {
        key: 'title',
        content: (
          <Stack space="space.050">
            <Text weight="semibold">{item.title}</Text>
            <Text size="small" color="color.text.subtle">
              {item.summary}
            </Text>
            {item.referenceUrl ? (
              <Link href={item.referenceUrl} openNewTab>
                {item.referenceUrl}
              </Link>
            ) : null}
          </Stack>
        ),
      },
      {
        key: 'hash',
        content: (
          <Stack space="space.050">
            <Code>{shortDigest(item.sha256)}</Code>
            <Text size="small" color="color.text.subtlest">
              {item.recordedBy} • {formatIsoDate(item.recordedAt)}
            </Text>
          </Stack>
        ),
      },
    ],
  }));

  const dossierRows = dossiers.map((d) => ({
    key: d.dossierId,
    cells: [
      {
        key: 'id',
        content: (
          <Stack space="space.050">
            <Text weight="semibold">{d.dossierId}</Text>
            <Text size="small" color="color.text.subtlest">
              {formatIsoDate(d.generatedAt)}
            </Text>
          </Stack>
        ),
      },
      {
        key: 'score',
        content: (
          <Inline space="space.100" alignBlock="center">
            <Badge appearance={d.readinessScore >= 85 ? 'added' : 'important'} max={false}>{d.readinessScore}</Badge>
            <Lozenge appearance={verdictPresentation(d.verdict).appearance}>
              {verdictPresentation(d.verdict).label}
            </Lozenge>
          </Inline>
        ),
      },
      {
        key: 'digest',
        content: (
          <Stack space="space.050">
            <Code>{shortDigest(d.sha256Digest)}</Code>
            <Text size="small" color="color.text.subtlest">
              prev: {shortDigest(d.previousDigest)}
            </Text>
          </Stack>
        ),
      },
      {
        key: 'link',
        content: d.confluencePageUrl ? (
          <Link href={d.confluencePageUrl} openNewTab>
            Open Confluence Page
          </Link>
        ) : (
          <Text size="small" color="color.text.subtle">
            KVS Chain Only
          </Text>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.200">
      {/* Executive Readiness Header Card */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Heading as="h3" size="small">
                TraceGate Audit Readiness — {assessment.issue.key}
              </Heading>
              <Lozenge appearance={verdictUi.appearance} isBold>
                {verdictUi.label}
              </Lozenge>
              <Lozenge appearance="new">{profile.name}</Lozenge>
            </Inline>
            <Button appearance="subtle" onClick={() => void loadIssueData()}>
              Refresh
            </Button>
          </Inline>

          <Inline space="space.200" alignBlock="center" shouldWrap>
            <Stack space="space.050">
              <Text size="small" color="color.text.subtlest">
                READINESS SCORE
              </Text>
              <Heading as="h2" size="large">
                {assessment.readinessScore} / 100
              </Heading>
            </Stack>

            <Stack space="space.050">
              <Text size="small" color="color.text.subtlest">
                FMEA RISK
              </Text>
              {assessment.fmea && isValidRpn(assessment.fmea.rpn) && fmeaUi ? (
                <Inline space="space.075" alignBlock="center">
                  <Lozenge appearance={rpnLozengeAppearance(assessment.fmea.rpn)}>
                    {formatRpnLabel(assessment.fmea.rpn)}
                  </Lozenge>
                  <Lozenge appearance={fmeaUi.appearance}>{fmeaUi.label}</Lozenge>
                </Inline>
              ) : (
                <Lozenge appearance="default">UNSCORED</Lozenge>
              )}
            </Stack>

            <Stack space="space.050">
              <Text size="small" color="color.text.subtlest">
                SEGREGATION OF DUTIES
              </Text>
              <Lozenge appearance={sodUi.appearance}>{sodUi.label}</Lozenge>
            </Stack>

            <Stack space="space.050">
              <Text size="small" color="color.text.subtlest">
                DOSSIER CHAIN
              </Text>
              <Lozenge appearance={chainVerification.valid ? 'success' : 'removed'}>
                {chainVerification.checkedCount === 0
                  ? 'NO DOSSIERS YET'
                  : chainVerification.valid
                    ? `SHA-256 VERIFIED (${chainVerification.checkedCount})`
                    : 'CHAIN BROKEN'}
              </Lozenge>
            </Stack>
          </Inline>

          <ProgressBar
            ariaLabel={`Audit readiness score ${assessment.readinessScore} out of 100`}
            value={Math.max(0, Math.min(1, assessment.readinessScore / 100))}
            appearance={verdictUi.progressAppearance}
          />
        </Stack>
      </Box>

      {/* Action Feedback Banner */}
      {feedback ? (
        <SectionMessage appearance={feedback.tone} title={feedback.title}>
          <Text>{feedback.message}</Text>
        </SectionMessage>
      ) : null}

      {/* Active Blockers Alert */}
      {assessment.blockers.length > 0 ? (
        <SectionMessage
          appearance="error"
          title={`${assessment.blockers.length} Readiness Blocker${assessment.blockers.length === 1 ? '' : 's'} Must Be Resolved`}
        >
          <Stack space="space.050">
            {assessment.blockers.map((blocker, idx) => (
              <Text key={`blk-${idx}`}>• {blocker}</Text>
            ))}
          </Stack>
        </SectionMessage>
      ) : null}

      {/* Main 5-Tab Workspace */}
      <Tabs id="tracegate-issue-tabs">
        <TabList>
          <Tab>Overview & Pillars</Tab>
          <Tab>Controls & FMEA</Tab>
          <Tab>Evidence ({assessment.evidenceItems.length})</Tab>
          <Tab>SoD & Sign-Off</Tab>
          <Tab>Audit Dossier ({dossiers.length})</Tab>
        </TabList>

        {/* TAB 1: OVERVIEW & PILLARS */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.200">
              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Heading as="h4" size="xsmall">
                    Deterministic 5-Pillar Readiness Breakdown
                  </Heading>
                  {pillarRows.map((p) => (
                    <Stack key={p.name} space="space.050">
                      <Inline spread="space-between" alignBlock="center">
                        <Text weight="semibold">{p.name}</Text>
                        <Text weight="bold">
                          {p.score} / {p.max}
                        </Text>
                      </Inline>
                      <ProgressBar
                        ariaLabel={`${p.name} ${p.score} of ${p.max}`}
                        value={Math.max(0, Math.min(1, p.score / p.max))}
                        appearance={p.score === p.max ? 'success' : 'default'}
                      />
                      <Text size="small" color="color.text.subtle">
                        {p.detail}
                      </Text>
                    </Stack>
                  ))}
                </Stack>
              </Box>

              {/* Teamwork Graph & Cross-System Context */}
              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Inline spread="space-between" alignBlock="center" shouldWrap>
                    <Heading as="h4" size="xsmall">
                      Teamwork Graph & Cross-System Blast Radius
                    </Heading>
                    <Lozenge
                      appearance={
                        assessment.twgContext.source === 'teamwork-graph'
                          ? 'success'
                          : assessment.twgContext.source === 'hybrid-fallback'
                            ? 'inprogress'
                            : 'default'
                      }
                    >
                      Source: {assessment.twgContext.source}
                    </Lozenge>
                  </Inline>

                  <Inline space="space.200" shouldWrap>
                    <Box xcss={subtleCardStyle}>
                      <Stack space="space.050">
                        <Text size="small" weight="semibold">
                          Linked CAPAs / Issues ({assessment.issue.linkedIssues.length + assessment.twgContext.relatedWorkItems.length})
                        </Text>
                        {assessment.issue.linkedIssues.length === 0 &&
                        assessment.twgContext.relatedWorkItems.length === 0 ? (
                          <Text size="small" color="color.text.subtlest">
                            No blocking CAPAs or related work items linked.
                          </Text>
                        ) : (
                          [...assessment.issue.linkedIssues, ...assessment.twgContext.relatedWorkItems]
                            .slice(0, 6)
                            .map((item, idx) => (
                              <Text key={`rel-${idx}`} size="small">
                                • {item.key ?? item.id}: {item.title} ({item.relationship}
                                {item.status ? `, ${item.status}` : ''})
                              </Text>
                            ))
                        )}
                      </Stack>
                    </Box>

                    <Box xcss={subtleCardStyle}>
                      <Stack space="space.050">
                        <Text size="small" weight="semibold">
                          Linked Dev Artifacts ({assessment.twgContext.developmentArtifacts.length})
                        </Text>
                        {assessment.twgContext.developmentArtifacts.length === 0 ? (
                          <Text size="small" color="color.text.subtlest">
                            No PRs or CI builds discovered via Teamwork Graph yet.
                          </Text>
                        ) : (
                          assessment.twgContext.developmentArtifacts.slice(0, 5).map((art) => (
                            <Text key={art.id} size="small">
                              • [{art.type}] {art.title} {art.state ? `(${art.state})` : ''}
                            </Text>
                          ))
                        )}
                      </Stack>
                    </Box>
                  </Inline>

                  {assessment.sopDriftWarnings.length > 0 ? (
                    <SectionMessage appearance="warning" title="Confluence SOP Drift Warnings">
                      <Stack space="space.050">
                        {assessment.sopDriftWarnings.map((w) => (
                          <Text key={w.pageId} size="small">
                            • {w.pageTitle} ({w.reason}): {w.details}
                          </Text>
                        ))}
                      </Stack>
                    </SectionMessage>
                  ) : null}

                  {assessment.recommendations.length > 0 ? (
                    <SectionMessage appearance="information" title="Next Steps to Reach 100/100 Readiness">
                      <Stack space="space.050">
                        {assessment.recommendations.map((rec, idx) => (
                          <Text key={`rec-${idx}`} size="small">
                            • {rec}
                          </Text>
                        ))}
                      </Stack>
                    </SectionMessage>
                  ) : null}
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>

        {/* TAB 2: CONTROLS & FMEA */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.200">
              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Heading as="h4" size="xsmall">
                    1. Map Regulatory Controls ({profile.name})
                  </Heading>
                  <Text size="small" color="color.text.subtle">
                    Select all controls impacted by this change control or CAPA. Selected: {selectedControlIds.length}
                  </Text>
                  {controlsByFramework.map(([framework, controls]) => (
                    <Box key={framework} xcss={subtleCardStyle}>
                      <Stack space="space.100">
                        <Text weight="bold">{framework}</Text>
                        {controls.map((ctrl) => (
                          <Checkbox
                            key={ctrl.id}
                            name={`ctrl-${ctrl.id}`}
                            value={ctrl.id}
                            isChecked={selectedControlIds.includes(ctrl.id)}
                            label={`${ctrl.id} (${ctrl.clause}) — ${ctrl.title} [min ${ctrl.minimumEvidenceCount} evidence${ctrl.requiresIndependentSod ? ', Independent SoD' : ''}]`}
                            onChange={(e) => toggleControl(ctrl.id, extractTargetChecked(e))}
                          />
                        ))}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </Box>

              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Inline spread="space-between" alignBlock="center" shouldWrap>
                    <Heading as="h4" size="xsmall">
                      2. FMEA Risk Priority Calculator (S × O × D)
                    </Heading>
                    <Inline space="space.100" alignBlock="center">
                      <Lozenge appearance={rpnLozengeAppearance(previewRpn)}>
                        {formatLiveRpnLabel(previewRpn)}
                      </Lozenge>
                      <Lozenge appearance={previewTierUi.appearance}>{previewTierUi.label}</Lozenge>
                    </Inline>
                  </Inline>

                  <Stack space="space.100">
                    <Label labelFor="fmea-severity">Severity (1–5) — Clinical, Safety, or Financial Impact</Label>
                    <Select
                      inputId="fmea-severity"
                      options={FMEA_RATING_OPTIONS}
                      value={FMEA_RATING_OPTIONS.find((o) => o.value === severity)}
                      onChange={(opt) => {
                        const val = Number((opt as { value?: number } | null)?.value);
                        if (val >= 1 && val <= 5) setSeverity(val);
                      }}
                    />

                    <Label labelFor="fmea-occurrence">Occurrence (1–5) — Likelihood of Failure</Label>
                    <Select
                      inputId="fmea-occurrence"
                      options={FMEA_RATING_OPTIONS}
                      value={FMEA_RATING_OPTIONS.find((o) => o.value === occurrence)}
                      onChange={(opt) => {
                        const val = Number((opt as { value?: number } | null)?.value);
                        if (val >= 1 && val <= 5) setOccurrence(val);
                      }}
                    />

                    <Label labelFor="fmea-detection">Detection (1–5) — Difficulty of Pre-Release Detection</Label>
                    <Select
                      inputId="fmea-detection"
                      options={FMEA_RATING_OPTIONS}
                      value={FMEA_RATING_OPTIONS.find((o) => o.value === detection)}
                      onChange={(opt) => {
                        const val = Number((opt as { value?: number } | null)?.value);
                        if (val >= 1 && val <= 5) setDetection(val);
                      }}
                    />

                    <Label labelFor="fmea-mitigation">
                      Risk Mitigation & Rollback Plan {previewRpn >= 16 ? '(Mandatory for RPN >= 16)' : '(Optional for Low Risk)'}
                    </Label>
                    <TextArea
                      id="fmea-mitigation"
                      minimumRows={3}
                      placeholder="Describe verification gates, canary/rollback triggers, and clinical or financial failure controls..."
                      value={mitigationPlan}
                      onChange={(e) => setMitigationPlan(extractTargetValue(e))}
                    />
                  </Stack>

                  {previewRpn >= 16 && mitigationPlan.trim().length < 10 ? (
                    <SectionMessage appearance="warning" title="Mitigation Plan Required">
                      <Text>
                        RPN {previewRpn} ({previewTier}) requires a documented mitigation plan of at least 10 characters to earn full FMEA pillar credit.
                      </Text>
                    </SectionMessage>
                  ) : null}

                  <Inline>
                    <LoadingButton
                      appearance="primary"
                      isLoading={savingFmea}
                      onClick={() => void handleSaveFmea()}
                    >
                      Save Controls & FMEA Assessment
                    </LoadingButton>
                  </Inline>
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>

        {/* TAB 3: VALIDATION EVIDENCE */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.200">
              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Heading as="h4" size="xsmall">
                    Attach Verifiable Validation Evidence (SHA-256 Hashed)
                  </Heading>
                  <Stack space="space.100">
                    <Label labelFor="ev-type">Evidence Type</Label>
                    <Select
                      inputId="ev-type"
                      options={EVIDENCE_TYPE_OPTIONS}
                      value={EVIDENCE_TYPE_OPTIONS.find((o) => o.value === evidenceType)}
                      onChange={(opt) => {
                        const val = (opt as { value?: EvidenceType } | null)?.value;
                        if (val) setEvidenceType(val);
                      }}
                    />

                    <Label labelFor="ev-title">Evidence Title</Label>
                    <Textfield
                      id="ev-title"
                      placeholder="e.g., OQ-2026-041 Infusion Dosage Bounds Suite (142/142 Passed)"
                      value={evidenceTitle}
                      onChange={(e) => setEvidenceTitle(extractTargetValue(e))}
                    />

                    <Label labelFor="ev-url">Reference URL (Optional PR, CI Run, or Test Report)</Label>
                    <Textfield
                      id="ev-url"
                      placeholder="https://..."
                      value={evidenceUrl}
                      onChange={(e) => setEvidenceUrl(extractTargetValue(e))}
                    />

                    <Label labelFor="ev-summary">Objective Test Result / Verification Summary</Label>
                    <TextArea
                      id="ev-summary"
                      minimumRows={3}
                      placeholder="Record pass/fail counts, environment, version tag, and key observations..."
                      value={evidenceSummary}
                      onChange={(e) => setEvidenceSummary(extractTargetValue(e))}
                    />
                  </Stack>

                  <Inline>
                    <LoadingButton
                      appearance="primary"
                      isLoading={attachingEvidence}
                      onClick={() => void handleAttachEvidence()}
                    >
                      Attach SHA-256 Evidence
                    </LoadingButton>
                  </Inline>
                </Stack>
              </Box>

              <Box xcss={cardStyle}>
                <Stack space="space.100">
                  <Heading as="h4" size="xsmall">
                    Recorded Evidence Artifacts ({assessment.evidenceItems.length})
                  </Heading>
                  {assessment.evidenceItems.length === 0 ? (
                    <Text color="color.text.subtle">
                      No validation evidence logged yet. Attach IQ/OQ/PQ test runs, CI checks, security scans, or QA peer reviews above.
                    </Text>
                  ) : (
                    <DynamicTable
                      head={{
                        cells: [
                          { key: 'type', content: 'Type' },
                          { key: 'title', content: 'Artifact & Summary' },
                          { key: 'hash', content: 'SHA-256 Digest & Metadata' },
                        ],
                      }}
                      rows={evidenceRows}
                    />
                  )}
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>

        {/* TAB 4: SOD & CHANGE-CONTROL SIGN-OFF */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.200">
              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Inline spread="space-between" alignBlock="center" shouldWrap>
                    <Heading as="h4" size="xsmall">
                      Segregation of Duties (SoD) Telemetry
                    </Heading>
                    <Lozenge appearance="new">
                      {assessment.sod.verificationSource === 'rest-changelog+teamwork-graph'
                        ? 'REST Changelog + Teamwork Graph'
                        : 'REST Changelog Verified'}
                    </Lozenge>
                  </Inline>

                  <SectionMessage
                    appearance={
                      assessment.sod.status === 'SELF_APPROVAL_VIOLATION'
                        ? 'error'
                        : assessment.sod.status === 'SAME_TEAM_WARNING'
                          ? 'warning'
                          : assessment.sod.status === 'VERIFIED_INDEPENDENT'
                            ? 'success'
                            : 'information'
                    }
                    title={sodUi.label}
                  >
                    <Stack space="space.050">
                      <Text>{assessment.sod.summary}</Text>
                      <Text size="small" color="color.text.subtle">
                        {assessment.sod.recommendation}
                      </Text>
                    </Stack>
                  </SectionMessage>

                  <Box xcss={subtleCardStyle}>
                    <Stack space="space.075">
                      <Text size="small">
                        <Text as="strong">Issue Creator:</Text>{' '}
                        {assessment.sod.authorDisplayName ?? assessment.sod.authorAccountId ?? 'Unknown'}
                      </Text>
                      <Text size="small">
                        <Text as="strong">Current Assignee:</Text>{' '}
                        {assessment.sod.assigneeDisplayName ?? assessment.sod.assigneeAccountId ?? 'Unassigned'}
                      </Text>
                      <Text size="small">
                        <Text as="strong">Historical Changelog Assignees:</Text>{' '}
                        {assessment.sod.historicalAssigneeIds.length > 0
                          ? assessment.sod.historicalAssigneeIds.join(', ')
                          : 'None recorded in changelog'}
                      </Text>
                      <Text size="small">
                        <Text as="strong">Recorded Approver:</Text>{' '}
                        {assessment.sod.approverDisplayName ?? assessment.sod.approverAccountId ?? 'Pending sign-off'}
                      </Text>
                      <Text size="small">
                        <Text as="strong">Author Teams (Teamwork Graph):</Text>{' '}
                        {assessment.sod.authorTeams.length > 0
                          ? assessment.sod.authorTeams.map((t) => t.name).join(', ')
                          : 'No team graph memberships indexed'}
                      </Text>
                      <Text size="small">
                        <Text as="strong">Approver Teams (Teamwork Graph):</Text>{' '}
                        {assessment.sod.approverTeams.length > 0
                          ? assessment.sod.approverTeams.map((t) => t.name).join(', ')
                          : 'No team graph memberships indexed'}
                      </Text>
                    </Stack>
                  </Box>
                </Stack>
              </Box>

              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Heading as="h4" size="xsmall">
                    Record SoD-Enforced Change-Control Sign-Off
                  </Heading>
                  <Text size="small" color="color.text.subtle">
                    TraceGate checks Jira issue creator, current assignee, and full assignee changelog history before recording sign-off. Direct or historical self-approval is automatically blocked.
                  </Text>

                  <Stack space="space.100">
                    <Label labelFor="sod-role">Reviewer Role</Label>
                    <Select
                      inputId="sod-role"
                      options={REVIEWER_ROLE_OPTIONS}
                      value={REVIEWER_ROLE_OPTIONS.find((o) => o.value === reviewerRole)}
                      onChange={(opt) => {
                        const val = (opt as { value?: string } | null)?.value;
                        if (val) setReviewerRole(val);
                      }}
                    />

                    <Label labelFor="sod-rationale">Formal Change-Control Review Rationale</Label>
                    <TextArea
                      id="sod-rationale"
                      minimumRows={3}
                      placeholder="Confirm controls, FMEA mitigation, and validation evidence have been independently reviewed..."
                      value={approvalRationale}
                      onChange={(e) => setApprovalRationale(extractTargetValue(e))}
                    />
                  </Stack>

                  <Inline>
                    <LoadingButton
                      appearance="primary"
                      isLoading={approving}
                      onClick={() => void handleApproveChange()}
                    >
                      Approve Change Control (SoD Checked)
                    </LoadingButton>
                  </Inline>
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>

        {/* TAB 5: AUDIT DOSSIER */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.200">
              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Heading as="h4" size="xsmall">
                    Export Tamper-Evident SHA-256 Audit Evidence Dossier
                  </Heading>
                  <Text size="small" color="color.text.subtle">
                    Compiles mapped controls, FMEA risk scores, SoD telemetry, and SHA-256 evidence digests into a hash-chained record in Forge KVS, publishes a structured Confluence dossier page (when Confluence is available), and optionally posts the cryptographic digest to Jira comments.
                  </Text>

                  <Stack space="space.075">
                    <Label labelFor="dossier-space-id">
                      Confluence Space ID (Optional — leave blank for KVS hash chain only)
                    </Label>
                    <Textfield
                      id="dossier-space-id"
                      placeholder="Numeric Confluence Space ID (e.g., 2686984) — pre-filled from Audit Center default"
                      value={dossierSpaceId}
                      onChange={(e) => setDossierSpaceId(extractTargetValue(e))}
                    />
                  </Stack>

                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      id="toggle-jira-comment"
                      isChecked={postJiraComment}
                      onChange={(e) => setPostJiraComment(extractTargetChecked(e))}
                    />
                    <Label labelFor="toggle-jira-comment">
                      Post SHA-256 Digest Audit Comment to Jira Issue
                    </Label>
                  </Inline>

                  <Inline space="space.150" shouldWrap>
                    <LoadingButton
                      appearance="primary"
                      isLoading={generatingDossier}
                      onClick={() => void handleGenerateDossier()}
                    >
                      Generate & Publish SHA-256 Dossier
                    </LoadingButton>
                    <LoadingButton
                      appearance="default"
                      isLoading={verifyingChain}
                      onClick={() => void handleVerifyIntegrity()}
                    >
                      Verify Chain Integrity
                    </LoadingButton>
                  </Inline>

                  <SectionMessage
                    appearance={chainVerification.valid ? 'success' : 'error'}
                    title={
                      chainVerification.valid
                        ? `Project Dossier Chain Verified (${chainVerification.checkedCount} record${chainVerification.checkedCount === 1 ? '' : 's'})`
                        : 'Project Dossier Chain Integrity Failure'
                    }
                  >
                    <Text size="small">{chainVerification.details}</Text>
                  </SectionMessage>
                </Stack>
              </Box>

              <Box xcss={cardStyle}>
                <Stack space="space.100">
                  <Heading as="h4" size="xsmall">
                    Dossiers for {assessment.issue.key} ({dossiers.length})
                  </Heading>
                  {dossiers.length === 0 ? (
                    <Text color="color.text.subtle">
                      No Audit Evidence Dossiers generated for this issue yet.
                    </Text>
                  ) : (
                    <DynamicTable
                      head={{
                        cells: [
                          { key: 'id', content: 'Dossier ID & Timestamp' },
                          { key: 'score', content: 'Score & Verdict' },
                          { key: 'digest', content: 'SHA-256 Hash Chain' },
                          { key: 'link', content: 'Confluence Export' },
                        ],
                      }}
                      rows={dossierRows}
                    />
                  )}
                </Stack>
              </Box>
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>

      {/* Mapped Controls Tag Strip + Readiness Disclaimer */}
      {assessment.mappedControls.length > 0 ? (
        <TagGroup>
          {assessment.mappedControls.map((c) => (
            <Tag key={c.id} text={`${c.id} • ${c.framework}`} color="blueLight" />
          ))}
        </TagGroup>
      ) : null}

      <Text size="small" color="color.text.subtlest">
        {assessment.disclaimer}
      </Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>,
);
