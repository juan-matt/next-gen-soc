'use client';

import { useI18n } from '@/i18n';
import type { ISocMetrics } from '@/utils/soc-metrics';
import { Box, Paper, Tooltip } from '@mui/material';
import { ReactElement, ReactNode } from 'react';

export type { ISocMetrics };
export type Stage = 'detect' | 'acknowledge' | 'notify' | 'contain' | 'remediate' | 'close';
export const PRIORITY_LIST = ['P1', 'P2', 'P3', 'P4'] as const;

// Severity name of each priority (same mapping as normalizePriority in utils/soc-metrics.ts).
export const PRIORITY_NAME: Record<string, string> = { P1: 'Critical', P2: 'High', P3: 'Medium', P4: 'Low' };
// "P1 (Critical)". Pass t to translate the name.
export const priorityLabel = (p: string, t: (text: string) => string = (x) => x): string =>
  PRIORITY_NAME[p] ? `${p} (${t(PRIORITY_NAME[p])})` : p;

export const PRIORITY_COLORS: Record<string, string> = {
  P1: '#e5484d',
  P2: '#f5a524',
  P3: '#3b82f6',
  P4: '#8b8d98',
  none: '#c4c6cf'
};
export const VERDICT_COLORS = { tp: '#e5484d', fp: '#8b8d98', benign: '#f5a524', unknown: '#d9dbe3' };
export const GOOD = '#12a150';
export const BAD = '#e5484d';
export const WARN = '#f5a524';
export const ACCENT = '#14b8a6'; // AgenticSOC teal
export const STAGE_COLORS: Record<string, string> = {
  detect: '#64748b',
  acknowledge: '#0ea5e9',
  notify: '#14b8a6',
  contain: '#8b5cf6',
  remediate: '#f59e0b',
  close: '#22c55e'
};

export const SOURCE_LABEL: Record<string, string> = {
  jira: 'Jira',
  secops: 'Google SecOps cases (SOAR / MCP)',
  ticket: 'Ticket checking',
  api: 'AgenticSOC API'
};

// Minutes as a short duration: 45 s, 12 min, 3.4 h, 2.1 d.
export const fmtMinutes = (minutes: number | null | undefined): string => {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '-';
  if (minutes < 1) return `${Math.round(minutes * 60)} s`;
  if (minutes < 60) return `${minutes < 10 ? minutes.toFixed(1).replace(/\.0$/, '') : Math.round(minutes)} min`;
  if (minutes < 48 * 60) return `${(minutes / 60).toFixed(1).replace(/\.0$/, '')} h`;
  return `${(minutes / 1440).toFixed(1).replace(/\.0$/, '')} d`;
};
export const fmtPct = (value: number | null | undefined, digits = 1): string =>
  value === null || value === undefined ? '-' : `${value.toFixed(digits).replace(/\.0$/, '')}%`;

export function PriorityBadge(props: { priority: string | null | undefined }): ReactElement {
  const { t } = useI18n();
  const p = props.priority ?? 'none';
  const color = PRIORITY_COLORS[p] ?? PRIORITY_COLORS.none;
  return (
    <Box
      component="span"
      className="inline-flex min-w-[30px] items-center justify-center rounded px-1.5 text-xs font-bold"
      sx={{ color, border: 1, borderColor: color, bgcolor: `${color}1a`, lineHeight: '20px' }}
    >
      {p === 'none' ? '-' : priorityLabel(p, t)}
    </Box>
  );
}

// Change against the previous period. For times and rates where lower is
// better, a fall shows in green.
export function Change(props: {
  current: number | null | undefined;
  previous: number | null | undefined;
  lowerIsBetter?: boolean;
  points?: boolean; // show the difference in points (for percentages)
  neutral?: boolean; // neither direction is better (e.g. incident volume)
}): ReactElement | null {
  const { t } = useI18n();
  const { current, previous } = props;
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  const diff = props.points ? current - previous : previous ? ((current - previous) / previous) * 100 : null;
  if (diff === null || !Number.isFinite(diff)) return null;
  if (Math.abs(diff) < 0.05) {
    return (
      <Box component="span" className="text-xs" sx={{ color: 'text.secondary' }}>
        {t('Same as the previous period')}
      </Box>
    );
  }
  const better = props.lowerIsBetter ? diff < 0 : diff > 0;
  const amount = props.points ? `${Math.abs(diff).toFixed(1)} ${t('pts')}` : `${Math.round(Math.abs(diff))}%`;
  return (
    <Box component="span" className="text-xs font-medium" sx={{ color: props.neutral ? 'text.secondary' : better ? GOOD : BAD }}>
      {diff < 0 ? '▼' : '▲'} {amount} {t('vs previous period')}
    </Box>
  );
}

export function Panel(props: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  accent?: string;
  className?: string;
}): ReactElement {
  const { t } = useI18n();
  return (
    <Box
      className={`flex flex-col rounded-2xl p-4 ${props.className ?? ''}`}
      sx={{
        bgcolor: 'background.paper',
        boxShadow: '0 1px 2px rgba(0,0,0,0.04), 0 1px 1px rgba(0,0,0,0.02)',
        border: 1,
        borderColor: 'divider'
      }}
    >
      <Box className="flex items-start justify-between gap-2">
        <Box className="flex items-center gap-2">
          {props.accent ? <Box className="h-2 w-2 rounded-full" sx={{ bgcolor: props.accent }} /> : null}
          <Box className="text-sm font-medium">{t(props.title)}</Box>
        </Box>
        {props.action}
      </Box>
      {props.subtitle ? (
        <Box className="mt-1 text-xs" sx={{ color: 'text.secondary', opacity: 0.85 }}>
          {typeof props.subtitle === 'string' ? t(props.subtitle) : props.subtitle}
        </Box>
      ) : null}
      <Box className="mt-3 flex-1">{props.children}</Box>
    </Box>
  );
}

export function SectionTitle(props: { title: string; subtitle?: string; badge?: ReactNode }): ReactElement {
  const { t } = useI18n();
  return (
    <Box className="mt-6 mb-2">
      <Box className="flex flex-wrap items-center gap-2">
        <Box className="text-lg font-semibold">{t(props.title)}</Box>
        {props.badge}
      </Box>
      {props.subtitle ? (
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          {t(props.subtitle)}
        </Box>
      ) : null}
    </Box>
  );
}

export function Kpi(props: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  change?: ReactNode;
  color?: string;
  tooltip?: string;
}): ReactElement {
  const { t } = useI18n();
  const body = (
    <Paper
      elevation={0}
      className="h-full rounded-2xl p-4"
      sx={{ border: 1, borderColor: 'divider', borderTop: 3, borderTopColor: props.color ?? ACCENT }}
    >
      <Box className="text-[11px] font-bold tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
        {t(props.label)}
      </Box>
      <Box className="mt-1 text-3xl font-black" sx={{ color: props.color }}>
        {props.value}
      </Box>
      {props.hint ? (
        <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
          {props.hint}
        </Box>
      ) : null}
      {props.change ? <Box className="mt-1">{props.change}</Box> : null}
    </Paper>
  );
  return props.tooltip ? <Tooltip title={t(props.tooltip)}>{body}</Tooltip> : body;
}

// Horizontal bar made of coloured parts (no chart library needed).
export function StackBar(props: { parts: { value: number; color: string; label: string }[]; max: number }): ReactElement {
  return (
    <Box className="flex h-3 w-full overflow-hidden rounded" sx={{ bgcolor: 'action.hover' }}>
      {props.parts
        .filter((part) => part.value > 0)
        .map((part) => (
          <Tooltip key={part.label} title={`${part.label}: ${part.value}`}>
            <Box sx={{ width: `${(part.value / Math.max(props.max, 1)) * 100}%`, bgcolor: part.color }} />
          </Tooltip>
        ))}
    </Box>
  );
}

export function Legend(props: { items: { label: string; color: string }[] }): ReactElement {
  const { t } = useI18n();
  return (
    <Box className="flex flex-wrap gap-x-3 gap-y-1 text-xs" sx={{ color: 'text.secondary' }}>
      {props.items.map((item) => (
        <Box key={item.label} className="flex items-center gap-1">
          <Box className="h-2.5 w-2.5 rounded-full" sx={{ bgcolor: item.color }} />
          {t(item.label)}
        </Box>
      ))}
    </Box>
  );
}

export function Empty(props: { text: string }): ReactElement {
  const { t } = useI18n();
  return (
    <Box className="py-6 text-center text-sm" sx={{ color: 'text.secondary' }}>
      {t(props.text)}
    </Box>
  );
}

// Ring with a 0-100 score in the middle.
export function ScoreRing(props: { value: number | null; size?: number; label?: string; color?: string }): ReactElement {
  const size = props.size ?? 132;
  const stroke = Math.max(8, Math.round(size / 11));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = props.value ?? 0;
  const color = props.color ?? ACCENT;
  return (
    <Box className="relative flex-none" sx={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(0,0,0,0.07)" strokeWidth={stroke} />
        {props.value !== null ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(v / 100) * c} ${c}`}
          />
        ) : null}
      </svg>
      <Box className="absolute inset-0 flex flex-col items-center justify-center">
        <Box className="leading-none font-semibold tracking-[-.03em] tabular-nums" sx={{ fontSize: size / 3.4 }}>
          {props.value === null ? '—' : props.value}
        </Box>
        {props.label ? <Box className="mt-1 text-[10px] tracking-widest uppercase opacity-70">{props.label}</Box> : null}
      </Box>
    </Box>
  );
}

// Small line of the trend, no axes.
export function Sparkline(props: { values: (number | null)[]; color?: string; width?: number; height?: number }): ReactElement | null {
  const width = props.width ?? 96;
  const height = props.height ?? 28;
  const points = props.values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  if (points.length < 2) return null;
  const max = Math.max(...points.map((p) => p.v));
  const min = Math.min(...points.map((p) => p.v));
  const span = max - min || 1;
  const step = width / Math.max(props.values.length - 1, 1);
  const d = points.map((p, n) => `${n ? 'L' : 'M'}${(p.i * step).toFixed(1)},${(height - 3 - ((p.v - min) / span) * (height - 6)).toFixed(1)}`).join(' ');
  return (
    <svg width={width} height={height}>
      <path d={d} fill="none" stroke={props.color ?? '#2dd4bf'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Day-of-week by hour grid, in classed tiers of one hue (share of the
// busiest cell), so the busiest hours stand out and quiet ones stay pale.
const HEAT_TIERS = [
  { max: 0.25, alpha: '33', label: '≤25%' },
  { max: 0.5, alpha: '66', label: '≤50%' },
  { max: 0.75, alpha: 'a6', label: '≤75%' },
  { max: 1, alpha: 'ff', label: '>75%' }
];
export function Heatmap(props: { grid: number[][]; days: string[]; tooltip: (day: string, hour: number, count: number) => string }): ReactElement {
  const max = Math.max(1, ...props.grid.flat());
  const tierOf = (count: number) => HEAT_TIERS.find((tier) => count / max <= tier.max) ?? HEAT_TIERS[3];
  return (
    <Box>
      <Box className="overflow-x-auto">
        <Box className="grid min-w-[520px] gap-[3px]" sx={{ gridTemplateColumns: '30px repeat(24, 1fr)' }}>
          <Box />
          {Array.from({ length: 24 }, (_v, h) => (
            <Box key={h} className="text-center text-[10px] tabular-nums" sx={{ color: 'text.secondary' }}>
              {h % 6 === 0 ? String(h).padStart(2, '0') : ''}
            </Box>
          ))}
          {props.grid.map((row, d) => (
            <Box key={d} className="contents">
              <Box className="pr-1 text-right text-[11px] leading-[16px]" sx={{ color: 'text.secondary' }}>
                {props.days[d]}
              </Box>
              {row.map((count, h) => (
                <Tooltip key={h} title={props.tooltip(props.days[d], h, count)}>
                  <Box className="h-4 rounded-[4px]" sx={{ bgcolor: count ? `${ACCENT}${tierOf(count).alpha}` : 'rgba(0,0,0,0.045)' }} />
                </Tooltip>
              ))}
            </Box>
          ))}
        </Box>
      </Box>
      <Box className="mt-2 flex items-center justify-end gap-1 text-[11px]" sx={{ color: 'text.secondary' }}>
        <span>0</span>
        <Box className="h-2.5 w-4 rounded-[3px]" sx={{ bgcolor: 'rgba(0,0,0,0.045)' }} />
        {HEAT_TIERS.map((tier) => (
          <Box key={tier.label} className="h-2.5 w-4 rounded-[3px]" sx={{ bgcolor: `${ACCENT}${tier.alpha}` }} />
        ))}
        <span className="tabular-nums">{max}</span>
      </Box>
    </Box>
  );
}

// A bar that fills against a target: the marker is the target.
export function TargetBar(props: { value: number | null; target: number | null; color: string }): ReactElement {
  if (props.value === null) return <Box className="h-2 rounded-full" sx={{ bgcolor: 'action.hover' }} />;
  const scale = Math.max(props.value, props.target ?? 0) * 1.15 || 1;
  return (
    <Box className="relative h-2 rounded-full" sx={{ bgcolor: 'action.hover' }}>
      <Box className="absolute inset-y-0 left-0 rounded-full" sx={{ width: `${(props.value / scale) * 100}%`, bgcolor: props.color }} />
      {props.target !== null ? (
        <Box className="absolute -top-1 -bottom-1 w-0.5 rounded" sx={{ left: `${(props.target / scale) * 100}%`, bgcolor: 'text.primary', opacity: 0.75 }} />
      ) : null}
    </Box>
  );
}
