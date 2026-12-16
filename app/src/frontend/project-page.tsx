import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Code,
  DynamicTable,
  EmptyState,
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
  Toggle,
  useProductContext,
} from '@forge/react';
import type { ConfluenceSpaceSummary } from '../domain/contracts';
import type {
  IndustryProfile,
  IndustryProfileId,
  ProjectAuditMatrix,
  ProjectComplianceConfig,
} from '../domain/types';
import { callResolver, getErrorMessage } from './api';
import {
  cardStyle,
  coveragePresentation,
  extractTargetChecked,
  formatIsoDate,
  formatReadinessScoreLabel,
  formatRpnLabel,
  isValidRpn,
  kpiCardStyle,
  riskTierPresentation,
  rpnLozengeAppearance,
  shortDigest,
  sodPresentation,
  subtleCardStyle,
  verdictPresentation,
} from './ui-helpers';

interface ProjectCenterState {
  matrix: ProjectAuditMatrix;
  projectConfig: ProjectComplianceConfig;
  availableProfiles: IndustryProfile[];
  spaces: ConfluenceSpaceSummary[];
}

const ProjectPageApp = () => {
  const context = useProductContext();
  const projectExt = context?.extension?.project as { key?: string; id?: string } | undefined;
  const projectKey = projectExt?.key;
  const projectId = projectExt?.id;

  const [data, setData] = useState<ProjectCenterState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'information';
    title: string;
    message: string;
  } | null>(null);

  const [selectedProfile, setSelectedProfile] = useState<IndustryProfileId>('MEDTECH_HEALTHCARE');
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>('');
  const [strictSodEnabled, setStrictSodEnabled] = useState<boolean>(true);

  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [seedingDemo, setSeedingDemo] = useState<boolean>(false);
  const [verifyingChain, setVerifyingChain] = useState<boolean>(false);

  const loadCenter = useCallback(async () => {
    if (!projectKey) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callResolver('getProjectAuditCenter', { projectKey });
      setData(res);
      setSelectedProfile(res.projectConfig.industryProfile);
      setSelectedSpaceId(res.projectConfig.defaultConfluenceSpaceId ?? '');
      setStrictSodEnabled(res.projectConfig.strictSodEnabled);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [projectKey]);

  useEffect(() => {
    if (projectKey) {
      void loadCenter();
    }
  }, [projectKey, loadCenter]);

  const handleSaveConfig = async () => {
    if (!projectKey) return;
    setSavingConfig(true);
    setFeedback(null);
    try {
      await callResolver('updateProjectConfig', {
        projectKey,
        industryProfile: selectedProfile,
        defaultConfluenceSpaceId: selectedSpaceId,
        strictSodEnabled,
      });
      await loadCenter();
      setFeedback({
        tone: 'success',
        title: 'Project Readiness Configuration Updated',
        message: `Switched ${projectKey} regulatory preset to ${selectedProfile} (Strict SoD: ${strictSodEnabled ? 'ON' : 'OFF'}).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Failed to Update Project Configuration',
        message: getErrorMessage(err),
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!projectKey) return;
    setSeedingDemo(true);
    setFeedback(null);
    try {
      const res = await callResolver('seedDemoWorkspace', {
        projectKey,
        projectId,
        industryProfile: selectedProfile,
      });
      await loadCenter();
      setFeedback({
        tone: 'success',
        title: `Seeded ${res.seededIssueKeys.length} Regulated Demo Issues`,
        message: `${res.summary} Created: ${res.seededIssueKeys.join(', ')}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Demo Workspace Seeding Failed',
        message: getErrorMessage(err),
      });
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleVerifyChain = async () => {
    if (!projectKey) return;
    setVerifyingChain(true);
    setFeedback(null);
    try {
      const res = await callResolver('verifyProjectDossierChain', { projectKey });
      setData((prev) =>
        prev
          ? {
              ...prev,
              matrix: {
                ...prev.matrix,
                chainIntegrityValid: res.chainVerification.valid,
                chainVerification: res.chainVerification,
                recentDossiers: res.dossiers,
              },
            }
          : prev,
      );
      setFeedback({
        tone: res.chainVerification.valid ? 'success' : 'error',
        title: res.chainVerification.valid
          ? 'Cryptographic SHA-256 Chain Verified'
          : 'Tampering / Broken Chain Link Detected',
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

  if (!projectKey || loading) {
    return (
      <Box xcss={cardStyle}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text>Loading TraceGate Project Audit Center…</Text>
        </Inline>
      </Box>
    );
  }

  if (error || !data) {
    return (
      <SectionMessage appearance="error" title="Unable to load TraceGate Audit Center">
        <Stack space="space.100">
          <Text>{error ?? 'No audit matrix returned from Forge resolver.'}</Text>
          <Button appearance="primary" onClick={() => void loadCenter()}>
            Retry
          </Button>
        </Stack>
      </SectionMessage>
    );
  }

  const { matrix, availableProfiles, spaces } = data;
  const activeProfile =
    availableProfiles.find((p) => p.id === matrix.industryProfile) ?? availableProfiles[0];

  const profileOptions = availableProfiles.map((p) => ({
    label: `${p.name} (${p.frameworks.join(', ')})`,
    value: p.id,
  }));

  const spaceOptions = [
    { label: 'None — KVS hash chain only (no Confluence page)', value: '' },
    ...spaces.map((s) => ({
      label: `${s.name} (${s.key})`,
      value: s.id,
    })),
  ];

  const controlRows = matrix.controlRows.map((row) => {
    const covUi = coveragePresentation(row.coverageStatus);
    return {
      key: row.control.id,
      cells: [
        {
          key: 'control',
          content: (
            <Stack space="space.050">
              <Text weight="bold">{row.control.id}</Text>
              <Text size="small" color="color.text.subtlest">
                {row.control.clause}
              </Text>
            </Stack>
          ),
        },
        {
          key: 'framework',
          content: <Lozenge appearance="new">{row.control.framework}</Lozenge>,
        },
        {
          key: 'title',
          content: (
            <Stack space="space.050">
              <Text weight="semibold">{row.control.title}</Text>
              <Text size="small" color="color.text.subtle">
                {row.control.description}
              </Text>
            </Stack>
          ),
        },
        {
          key: 'issues',
          content:
            row.linkedIssueKeys.length > 0 ? (
              <TagGroup>
                {row.linkedIssueKeys.slice(0, 6).map((k) => (
                  <Tag key={`${row.control.id}-${k}`} text={k} color="standard" />
                ))}
              </TagGroup>
            ) : (
              <Text size="small" color="color.text.subtlest">
                None mapped
              </Text>
            ),
        },
        {
          key: 'counts',
          content: (
            <Text size="small">
              Ready: {row.readyIssueCount} | Blocked: {row.blockedIssueCount} | SOPs: {row.linkedSopCount}
            </Text>
          ),
        },
        {
          key: 'status',
          content: <Lozenge appearance={covUi.appearance}>{covUi.label}</Lozenge>,
        },
      ],
    };
  });

  const issueRows = matrix.issueSummaries.map((item) => {
    const vUi = verdictPresentation(item.verdict);
    const sUi = sodPresentation(item.sodStatus);
    const rUi = item.riskTier ? riskTierPresentation(item.riskTier) : null;
    return {
      key: item.issueKey,
      cells: [
        {
          key: 'key',
          content: <Text weight="bold">{item.issueKey}</Text>,
        },
        {
          key: 'summary',
          content: (
            <Stack space="space.050">
              <Text>{item.summary}</Text>
              <Text size="small" color="color.text.subtlest">
                Status: {item.status} • Controls: {item.controlIds.length > 0 ? item.controlIds.join(', ') : 'None'}
              </Text>
            </Stack>
          ),
        },
        {
          key: 'score',
          content: (
            <Stack space="space.050">
              <Inline space="space.075" alignBlock="center">
                <Lozenge appearance={item.readinessScore >= 85 ? 'success' : 'removed'}>
                  {formatReadinessScoreLabel(item.readinessScore)}
                </Lozenge>
                <Lozenge appearance={vUi.appearance}>{vUi.label}</Lozenge>
              </Inline>
              <ProgressBar
                ariaLabel={`${item.issueKey} readiness ${item.readinessScore}`}
                value={Math.max(0, Math.min(1, item.readinessScore / 100))}
                appearance={vUi.progressAppearance}
              />
            </Stack>
          ),
        },
        {
          key: 'fmea',
          content:
            isValidRpn(item.rpn) && rUi ? (
              <Inline space="space.075" alignBlock="center">
                <Lozenge appearance={rpnLozengeAppearance(item.rpn)}>
                  {formatRpnLabel(item.rpn)}
                </Lozenge>
                <Lozenge appearance={rUi.appearance}>{item.riskTier}</Lozenge>
              </Inline>
            ) : (
              <Lozenge appearance="default">UNSCORED</Lozenge>
            ),
        },
        {
          key: 'sod',
          content: <Lozenge appearance={sUi.appearance}>{sUi.label}</Lozenge>,
        },
        {
          key: 'blockers',
          content: (
            <Badge appearance={item.blockerCount > 0 ? 'important' : 'added'} max={false}>
              {item.blockerCount}
            </Badge>
          ),
        },
      ],
    };
  });

  const dossierRows = matrix.recentDossiers.map((d) => ({
    key: d.dossierId,
    cells: [
      {
        key: 'dossier',
        content: (
          <Stack space="space.050">
            <Text weight="bold">{d.dossierId}</Text>
            <Text size="small" color="color.text.subtlest">
              Issue: {d.issueKey} • {formatIsoDate(d.generatedAt)}
            </Text>
          </Stack>
        ),
      },
      {
        key: 'verdict',
        content: (
          <Inline space="space.075" alignBlock="center">
            <Badge appearance={d.readinessScore >= 85 ? 'added' : 'important'} max={false}>{d.readinessScore}</Badge>
            <Lozenge appearance={verdictPresentation(d.verdict).appearance}>
              {verdictPresentation(d.verdict).label}
            </Lozenge>
          </Inline>
        ),
      },
      {
        key: 'sod',
        content: (
          <Lozenge appearance={sodPresentation(d.sodStatus).appearance}>
            {sodPresentation(d.sodStatus).label}
          </Lozenge>
        ),
      },
      {
        key: 'hash',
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
            View Confluence Dossier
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
    <Stack space="space.250">
      {/* Header Command Bar */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Heading as="h1" size="medium">
                  TraceGate Audit Center — {projectKey}
                </Heading>
                <Lozenge appearance="new" isBold>
                  {activeProfile?.name ?? matrix.industryProfile}
                </Lozenge>
                <Lozenge appearance="success">Runs on Atlassian</Lozenge>
              </Inline>
              <Text size="small" color="color.text.subtle">
                {activeProfile?.tagline ??
                  'Deterministic regulatory change-control traceability, Segregation of Duties, FMEA risk scoring, and tamper-evident SHA-256 evidence dossiers.'}
              </Text>
            </Stack>

            <Inline space="space.100" shouldWrap>
              <LoadingButton
                appearance="primary"
                isLoading={seedingDemo}
                onClick={() => void handleSeedDemo()}
              >
                1-Click Seed Regulated Demo Workspace
              </LoadingButton>
              <Button appearance="default" onClick={() => void loadCenter()}>
                Refresh
              </Button>
            </Inline>
          </Inline>

          {/* Project Regulatory Preset & Confluence Space Config */}
          <Box xcss={subtleCardStyle}>
            <Stack space="space.150">
              <Text weight="semibold" size="small">
                Industry Preset & Evidence Export Configuration
              </Text>
              <Inline space="space.200" alignBlock="end" shouldWrap>
                <Stack space="space.050">
                  <Label labelFor="cfg-industry">Regulated Industry Profile</Label>
                  <Select
                    inputId="cfg-industry"
                    options={profileOptions}
                    value={profileOptions.find((o) => o.value === selectedProfile)}
                    onChange={(opt) => {
                      const val = (opt as { value?: IndustryProfileId } | null)?.value;
                      if (val) setSelectedProfile(val);
                    }}
                  />
                </Stack>

                <Stack space="space.050">
                  <Label labelFor="cfg-space">Default Confluence Dossier Space</Label>
                  <Select
                    inputId="cfg-space"
                    options={spaceOptions}
                    value={spaceOptions.find((o) => o.value === selectedSpaceId)}
                    onChange={(opt) => {
                      const val = (opt as { value?: string } | null)?.value;
                      setSelectedSpaceId(val ?? '');
                    }}
                  />
                </Stack>

                <Inline space="space.075" alignBlock="center">
                  <Toggle
                    id="cfg-strict-sod"
                    isChecked={strictSodEnabled}
                    onChange={(e) => setStrictSodEnabled(extractTargetChecked(e))}
                  />
                  <Label labelFor="cfg-strict-sod">Enforce Strict SoD</Label>
                </Inline>

                <LoadingButton
                  appearance="default"
                  isLoading={savingConfig}
                  onClick={() => void handleSaveConfig()}
                >
                  Save Preset
                </LoadingButton>
              </Inline>
            </Stack>
          </Box>
        </Stack>
      </Box>

      {/* Action Feedback */}
      {feedback ? (
        <SectionMessage appearance={feedback.tone} title={feedback.title}>
          <Text>{feedback.message}</Text>
        </SectionMessage>
      ) : null}

      {/* Executive KPI Strip */}
      <Inline space="space.150" shouldWrap>
        <Box xcss={kpiCardStyle}>
          <Stack space="space.050">
            <Text size="small" color="color.text.subtlest">
              AVG READINESS SCORE
            </Text>
            <Heading as="h2" size="large">
              {matrix.averageReadinessScore} / 100
            </Heading>
            <ProgressBar
              ariaLabel="Average readiness score"
              value={Math.max(0, Math.min(1, matrix.averageReadinessScore / 100))}
              appearance={matrix.averageReadinessScore >= 85 ? 'success' : 'default'}
            />
          </Stack>
        </Box>

        <Box xcss={kpiCardStyle}>
          <Stack space="space.050">
            <Text size="small" color="color.text.subtlest">
              AUDITED ISSUES
            </Text>
            <Heading as="h2" size="large">
              {matrix.totalIssuesAudited}
            </Heading>
            <Text size="small" color="color.text.subtle">
              Ready: {matrix.readyCount} • Cond: {matrix.conditionalCount} • Blocked: {matrix.blockedCount}
            </Text>
          </Stack>
        </Box>

        <Box xcss={kpiCardStyle}>
          <Stack space="space.050">
            <Text size="small" color="color.text.subtlest">
              SOD & SOP ALERTS
            </Text>
            <Heading as="h2" size="large">
              {matrix.sodViolationCount + matrix.sopDriftCount}
            </Heading>
            <Text size="small" color="color.text.subtle">
              SoD Violations: {matrix.sodViolationCount} • SOP Drift: {matrix.sopDriftCount}
            </Text>
          </Stack>
        </Box>

        <Box xcss={kpiCardStyle}>
          <Stack space="space.075">
            <Text size="small" color="color.text.subtlest">
              SHA-256 DOSSIER CHAIN
            </Text>
            <Lozenge appearance={matrix.chainIntegrityValid ? 'success' : 'removed'} isBold>
              {matrix.chainVerification.checkedCount === 0
                ? 'READY (0 DOSSIERS)'
                : matrix.chainIntegrityValid
                  ? `VERIFIED (${matrix.chainVerification.checkedCount})`
                  : 'INTEGRITY FAILURE'}
            </Lozenge>
            <LoadingButton
              appearance="subtle"
              isLoading={verifyingChain}
              onClick={() => void handleVerifyChain()}
            >
              Verify Chain Integrity
            </LoadingButton>
          </Stack>
        </Box>
      </Inline>

      {/* Main 3-Tab Command Center */}
      <Tabs id="tracegate-project-tabs">
        <TabList>
          <Tab>Control Traceability Matrix ({matrix.controlRows.length})</Tab>
          <Tab>Change Control Issues ({matrix.issueSummaries.length})</Tab>
          <Tab>Tamper-Evident Dossier Chain ({matrix.recentDossiers.length})</Tab>
        </TabList>

        {/* TAB 1: CONTROL TRACEABILITY MATRIX */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Box xcss={cardStyle}>
              <Stack space="space.150">
                <Heading as="h3" size="small">
                  Regulatory Control Traceability Matrix ({activeProfile?.frameworks.join(' • ')})
                </Heading>
                <DynamicTable
                  head={{
                    cells: [
                      { key: 'control', content: 'Control ID' },
                      { key: 'framework', content: 'Framework' },
                      { key: 'title', content: 'Requirement' },
                      { key: 'issues', content: 'Linked Jira Issues' },
                      { key: 'counts', content: 'Coverage' },
                      { key: 'status', content: 'Status' },
                    ],
                  }}
                  rows={controlRows}
                />
              </Stack>
            </Box>
          </Box>
        </TabPanel>

        {/* TAB 2: CHANGE CONTROL ISSUES */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Box xcss={cardStyle}>
              {matrix.issueSummaries.length === 0 ? (
                <EmptyState
                  header="No regulated issues audited in this project yet"
                  description="Click '1-Click Seed Regulated Demo Workspace' to create 3 regulated Change Control demo issues (Validated awaiting independent sign-off, Blocked with HIGH RPN 60, and Unassessed) for immediate evaluation."
                  primaryAction={
                    <LoadingButton
                      appearance="primary"
                      isLoading={seedingDemo}
                      onClick={() => void handleSeedDemo()}
                    >
                      Seed Regulated Demo Workspace
                    </LoadingButton>
                  }
                />
              ) : (
                <Stack space="space.150">
                  <Heading as="h3" size="small">
                    Project Change Control Readiness Register
                  </Heading>
                  <DynamicTable
                    head={{
                      cells: [
                        { key: 'key', content: 'Issue' },
                        { key: 'summary', content: 'Summary & Mapped Controls' },
                        { key: 'score', content: 'Audit Readiness' },
                        { key: 'fmea', content: 'FMEA Risk' },
                        { key: 'sod', content: 'Segregation of Duties' },
                        { key: 'blockers', content: 'Blockers' },
                      ],
                    }}
                    rows={issueRows}
                  />
                </Stack>
              )}
            </Box>
          </Box>
        </TabPanel>

        {/* TAB 3: TAMPER-EVIDENT DOSSIER CHAIN */}
        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.200">
              <SectionMessage
                appearance={matrix.chainIntegrityValid ? 'success' : 'error'}
                title={
                  matrix.chainIntegrityValid
                    ? `SHA-256 Hash Chain Verified (${matrix.chainVerification.checkedCount} dossier${matrix.chainVerification.checkedCount === 1 ? '' : 's'})`
                    : `Tampering Detected in ${matrix.chainVerification.brokenDossierIds.length} Dossier(s)`
                }
              >
                <Stack space="space.100">
                  <Text>{matrix.chainVerification.details}</Text>
                  <Text size="small" color="color.text.subtlest">
                    Last cryptographic re-verification: {formatIsoDate(matrix.chainVerification.verifiedAt)}
                  </Text>
                  <Inline>
                    <LoadingButton
                      appearance="primary"
                      isLoading={verifyingChain}
                      onClick={() => void handleVerifyChain()}
                    >
                      Re-Verify All SHA-256 Payload Digests
                    </LoadingButton>
                  </Inline>
                </Stack>
              </SectionMessage>

              <Box xcss={cardStyle}>
                <Stack space="space.150">
                  <Heading as="h3" size="small">
                    Published Audit Evidence Dossiers
                  </Heading>
                  {matrix.recentDossiers.length === 0 ? (
                    <Text color="color.text.subtle">
                      No Audit Evidence Dossiers have been generated yet. Open any Jira issue and click "Generate & Publish SHA-256 Dossier" in the TraceGate panel (or ask the TraceGate Rovo Agent).
                    </Text>
                  ) : (
                    <DynamicTable
                      head={{
                        cells: [
                          { key: 'dossier', content: 'Dossier ID & Issue' },
                          { key: 'verdict', content: 'Readiness Verdict' },
                          { key: 'sod', content: 'SoD Status' },
                          { key: 'hash', content: 'SHA-256 Hash Chain' },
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

      {/* Readiness Disclaimer */}
      <Text size="small" color="color.text.subtlest">
        {matrix.disclaimer}
      </Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectPageApp />
  </React.StrictMode>,
);
