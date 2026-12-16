import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Checkbox,
  Heading,
  Inline,
  Label,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tag,
  TagGroup,
  Text,
  Textfield,
  useProductContext,
} from '@forge/react';
import type { RegulatoryControl, SopControlRegistration } from '../domain/types';
import { callResolver, getErrorMessage } from './api';
import {
  cardStyle,
  extractTargetChecked,
  extractTargetValue,
  formatIsoDate,
  subtleCardStyle,
} from './ui-helpers';

const REVIEW_CYCLE_OPTIONS = [
  { label: '90 Days (High-Risk Clinical / Payment SOP)', value: 90 },
  { label: '180 Days (Standard Regulated SOP)', value: 180 },
  { label: '365 Days (Annual Policy / Quality Manual)', value: 365 },
];

interface SopBylineState {
  registration: SopControlRegistration | null;
  availableControls: RegulatoryControl[];
  driftSummary: string;
}

const ConfluenceBylineApp = () => {
  const context = useProductContext();
  const contentExt = context?.extension?.content as { id?: string; title?: string } | undefined;
  const pageId = contentExt?.id;
  const initialPageTitle = contentExt?.title ?? '';

  const [data, setData] = useState<SopBylineState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    title: string;
    message: string;
  } | null>(null);

  const [pageTitle, setPageTitle] = useState<string>(initialPageTitle);
  const [projectKey, setProjectKey] = useState<string>('');
  const [reviewCycleDays, setReviewCycleDays] = useState<number>(180);
  const [selectedControlIds, setSelectedControlIds] = useState<string[]>([]);
  const [saving, setSaving] = useState<boolean>(false);

  const loadSopStatus = useCallback(async () => {
    if (!pageId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callResolver('getConfluenceSopStatus', {
        pageId,
        pageTitle: initialPageTitle || undefined,
      });
      setData(res);
      if (res.registration) {
        setPageTitle(res.registration.pageTitle);
        setProjectKey(res.registration.projectKey);
        setReviewCycleDays(res.registration.reviewCycleDays);
        setSelectedControlIds(res.registration.controlIds);
      } else if (initialPageTitle) {
        setPageTitle(initialPageTitle);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [pageId, initialPageTitle]);

  useEffect(() => {
    if (pageId) {
      void loadSopStatus();
    }
  }, [pageId, loadSopStatus]);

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
      if (checked) return prev.includes(controlId) ? prev : [...prev, controlId];
      return prev.filter((id) => id !== controlId);
    });
  };

  const handleSave = async () => {
    if (!pageId) return;
    const trimmedProject = projectKey.trim().toUpperCase();
    if (!trimmedProject) {
      setFeedback({
        tone: 'error',
        title: 'Jira Project Key Required',
        message: 'Enter the Jira Project Key (e.g., MED or FIN) governed by this SOP.',
      });
      return;
    }
    if (selectedControlIds.length === 0) {
      setFeedback({
        tone: 'error',
        title: 'Select at Least One Control',
        message: 'Map this SOP page to one or more regulatory controls to enable SOP Drift detection.',
      });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await callResolver('registerConfluenceSop', {
        pageId,
        pageTitle: pageTitle.trim() || `Confluence SOP ${pageId}`,
        projectKey: trimmedProject,
        controlIds: selectedControlIds,
        reviewCycleDays,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              registration: res.registration,
              driftSummary: `SOP "${res.registration.pageTitle}" is registered to Jira project ${res.registration.projectKey} (${res.registration.controlIds.length} controls, ${res.registration.reviewCycleDays}-day review cycle).`,
            }
          : prev,
      );
      setFeedback({
        tone: 'success',
        title: 'Confluence SOP Registered',
        message: `Linked to Jira project ${res.registration.projectKey} across ${res.registration.controlIds.length} regulatory control(s).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        title: 'Failed to Register SOP Control',
        message: getErrorMessage(err),
      });
    } finally {
      setSaving(false);
    }
  };

  if (!pageId || loading) {
    return (
      <Box xcss={cardStyle}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text>Loading TraceGate SOP Control status…</Text>
        </Inline>
      </Box>
    );
  }

  if (error || !data) {
    return (
      <SectionMessage appearance="error" title="Unable to load TraceGate SOP status">
        <Stack space="space.100">
          <Text>{error ?? 'No SOP status returned.'}</Text>
          <Button appearance="primary" onClick={() => void loadSopStatus()}>
            Retry
          </Button>
        </Stack>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Heading as="h3" size="small">
              TraceGate SOP Control Registry
            </Heading>
            <Lozenge appearance={data.registration ? 'success' : 'default'}>
              {data.registration ? 'REGISTERED SOP' : 'UNREGISTERED PAGE'}
            </Lozenge>
          </Inline>

          <SectionMessage
            appearance={data.registration ? 'information' : 'warning'}
            title={data.registration ? 'Active SOP Drift Monitoring' : 'Not Yet Monitored for SOP Drift'}
          >
            <Text size="small">{data.driftSummary}</Text>
          </SectionMessage>

          {data.registration ? (
            <Box xcss={subtleCardStyle}>
              <Stack space="space.075">
                <Text size="small">
                  <Text as="strong">Linked Jira Project:</Text> {data.registration.projectKey}
                </Text>
                <Text size="small">
                  <Text as="strong">Review Cycle:</Text> Every {data.registration.reviewCycleDays} days
                </Text>
                <Text size="small">
                  <Text as="strong">Last Reviewed:</Text> {formatIsoDate(data.registration.lastReviewedAt)}
                </Text>
                <TagGroup>
                  {data.registration.controlIds.map((cid) => (
                    <Tag key={cid} text={cid} color="blueLight" />
                  ))}
                </TagGroup>
              </Stack>
            </Box>
          ) : null}
        </Stack>
      </Box>

      {feedback ? (
        <SectionMessage appearance={feedback.tone} title={feedback.title}>
          <Text>{feedback.message}</Text>
        </SectionMessage>
      ) : null}

      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h4" size="xsmall">
            Register / Update SOP Control Mapping
          </Heading>

          <Stack space="space.100">
            <Label labelFor="sop-title">SOP Page Title</Label>
            <Textfield
              id="sop-title"
              placeholder="e.g., SOP-QA-014 Software Change Control & Validation Protocol"
              value={pageTitle}
              onChange={(e) => setPageTitle(extractTargetValue(e))}
            />

            <Label labelFor="sop-project">Linked Jira Project Key</Label>
            <Textfield
              id="sop-project"
              placeholder="e.g., MED or FIN"
              value={projectKey}
              onChange={(e) => setProjectKey(extractTargetValue(e))}
            />

            <Label labelFor="sop-cycle">Mandatory SOP Review Cycle</Label>
            <Select
              inputId="sop-cycle"
              options={REVIEW_CYCLE_OPTIONS}
              value={REVIEW_CYCLE_OPTIONS.find((o) => o.value === reviewCycleDays)}
              onChange={(opt) => {
                const val = Number((opt as { value?: number } | null)?.value);
                if (val > 0) setReviewCycleDays(val);
              }}
            />
          </Stack>

          <Stack space="space.100">
            <Text weight="semibold" size="small">
              Governed Regulatory Controls ({selectedControlIds.length} selected)
            </Text>
            <Text size="small" color="color.text.subtle">
              Match the Jira project&apos;s active compliance profile (Healthcare/MedTech: FDA/ISO/HIPAA; Financial Services: SOX/PCI-DSS/DORA).
            </Text>
            {controlsByFramework.map(([framework, controls]) => (
              <Box key={framework} xcss={subtleCardStyle}>
                <Stack space="space.075">
                  <Text weight="bold" size="small">
                    {framework}
                  </Text>
                  {controls.map((ctrl) => (
                    <Checkbox
                      key={ctrl.id}
                      name={`sop-ctrl-${ctrl.id}`}
                      value={ctrl.id}
                      isChecked={selectedControlIds.includes(ctrl.id)}
                      label={`${ctrl.id} — ${ctrl.title}`}
                      onChange={(e) => toggleControl(ctrl.id, extractTargetChecked(e))}
                    />
                  ))}
                </Stack>
              </Box>
            ))}
          </Stack>

          <Inline>
            <LoadingButton
              appearance="primary"
              isLoading={saving}
              onClick={() => void handleSave()}
            >
              Save SOP Control Registration
            </LoadingButton>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ConfluenceBylineApp />
  </React.StrictMode>,
);
