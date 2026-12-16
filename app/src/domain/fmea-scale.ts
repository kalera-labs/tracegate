/**
 * Single source of truth for TraceGate FMEA 1–5 rating labels and RPN / score
 * display formatting, shared across the UI Kit 2 frontend, Rovo actions, and tests.
 */
export interface FmeaRatingOption {
  readonly value: 1 | 2 | 3 | 4 | 5;
  readonly severityLabel: string;
  readonly occurrenceLabel: string;
  readonly detectionLabel: string;
  readonly label: string;
}

export const FMEA_RATING_OPTIONS: ReadonlyArray<FmeaRatingOption> = [
  {
    value: 1,
    severityLabel: 'Minimal',
    occurrenceLabel: 'Remote',
    detectionLabel: 'Almost Certain Detection',
    label: '1 — Minimal / Remote / Almost Certain Detection',
  },
  {
    value: 2,
    severityLabel: 'Low',
    occurrenceLabel: 'Low',
    detectionLabel: 'Low',
    label: '2 — Low',
  },
  {
    value: 3,
    severityLabel: 'Moderate',
    occurrenceLabel: 'Moderate',
    detectionLabel: 'Moderate',
    label: '3 — Moderate',
  },
  {
    value: 4,
    severityLabel: 'High',
    occurrenceLabel: 'High',
    detectionLabel: 'High',
    label: '4 — High',
  },
  {
    value: 5,
    severityLabel: 'Critical',
    occurrenceLabel: 'Very High',
    detectionLabel: 'Undetectable',
    label: '5 — Critical / Very High / Undetectable',
  },
] as const;

export type FmeaDimension = 'severity' | 'occurrence' | 'detection';

export function getFmeaRatingOption(rating: number): FmeaRatingOption | undefined {
  return FMEA_RATING_OPTIONS.find((opt) => opt.value === rating);
}

export function formatFmeaDimensionRating(dimension: FmeaDimension, rating: number): string {
  const opt = getFmeaRatingOption(rating);
  if (!opt) return String(rating);
  const text =
    dimension === 'severity'
      ? opt.severityLabel
      : dimension === 'occurrence'
        ? opt.occurrenceLabel
        : opt.detectionLabel;
  return `${opt.value} — ${text}`;
}

export interface FmeaRatingLabels {
  severityLabel: string;
  occurrenceLabel: string;
  detectionLabel: string;
}

export function describeFmeaLabels(
  fmea: { severity: number; occurrence: number; detection: number } | undefined
): FmeaRatingLabels | undefined {
  if (!fmea) return undefined;
  return {
    severityLabel: formatFmeaDimensionRating('severity', fmea.severity),
    occurrenceLabel: formatFmeaDimensionRating('occurrence', fmea.occurrence),
    detectionLabel: formatFmeaDimensionRating('detection', fmea.detection),
  };
}

export const FMEA_SCALE_REFERENCE = {
  severity: FMEA_RATING_OPTIONS.map((o) => `${o.value} = ${o.severityLabel}`).join(', '),
  occurrence: FMEA_RATING_OPTIONS.map((o) => `${o.value} = ${o.occurrenceLabel}`).join(', '),
  detection: FMEA_RATING_OPTIONS.map((o) => `${o.value} = ${o.detectionLabel}`).join(', '),
} as const;

export function isValidRpn(rpn: number | null | undefined): rpn is number {
  return typeof rpn === 'number' && Number.isFinite(rpn);
}

/** Formats the header / register RPN lozenge label, returning null when unscored. */
export function formatRpnLabel(rpn: number | null | undefined): string | null {
  if (!isValidRpn(rpn)) return null;
  return `RPN ${rpn}`;
}

/** Formats the FMEA calculator live preview lozenge label. */
export function formatLiveRpnLabel(rpn: number | null | undefined): string {
  if (!isValidRpn(rpn)) return 'Live RPN: —';
  return `Live RPN: ${rpn}`;
}

/** Formats a readiness score as a single non-numeric string safe for <Lozenge>. */
export function formatReadinessScoreLabel(score: number | null | undefined): string {
  if (typeof score !== 'number' || !Number.isFinite(score)) return '—/100';
  return `${score}/100`;
}

export function rpnLozengeAppearance(rpn: number): 'removed' | 'inprogress' {
  return rpn >= 36 ? 'removed' : 'inprogress';
}
