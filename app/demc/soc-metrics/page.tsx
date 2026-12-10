'use client';

import { labelCase } from '@/utils/label-case';
import LogIngestionTab from '@/components/soc-metrics/LogIngestionTab';
import RuleHealthTab from '@/components/soc-metrics/RuleHealthTab';
import SocSettingsDialog from '@/components/soc-metrics/SocSettingsDialog';
import {
  ACCENT,
  BAD,
  Change,
  Empty,
  fmtMinutes,
  fmtPct,
  GOOD,
  Heatmap,
  ISocMetrics,
  Kpi,
  Legend,
  Panel,
  PRIORITY_COLORS,
  PRIORITY_LIST,
  priorityLabel,
  PriorityBadge,
  ScoreRing,
  SectionTitle,
  SOURCE_LABEL,
  Sparkline,
  Stage,
  STAGE_COLORS,
  StackBar,
  TargetBar,
  VERDICT_COLORS,
  WARN
} from '@/components/soc-metrics/soc-ui';
import CustomTable from '@/components/custom/CustomTable';
import useSession from '@/contexts/ContextSession';
import useLoading from '@/hooks/useLoading';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import {
  CalendarMonth as CalendarIcon,
  CheckCircleOutlined as CheckIcon,
  NavigateNext as NavigateNextIcon,
  PictureAsPdf as PdfIcon,
  OpenInNew as OpenIcon,
  Refresh as RefreshIcon,
  Settings as SettingsIcon,
  Sync as SyncIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Skeleton,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip
} from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import { ChartsReferenceLine } from '@mui/x-charts/ChartsReferenceLine';
import { LineChart } from '@mui/x-charts/LineChart';
import { GridColDef } from '@mui/x-data-grid';
import Link from 'next/link';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs, { Dayjs } from 'dayjs';
import { createContext, KeyboardEvent, ReactElement, ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';

interface IPdfMake {
  addVirtualFileSystem(vfs: Record<string, string>): void;
  createPdf(definition: Record<string, unknown>): { download(fileName?: string): Promise<void> };
}

const PERIODS = [7, 30, 90, 180, 365];
const REFRESH_OPTIONS = [
  { ms: 0, label: 'Off' },
  { ms: 30_000, label: '30 s' },
  { ms: 60_000, label: '1 min' },
  { ms: 300_000, label: '5 min' },
  { ms: 900_000, label: '15 min' }
];
const REFRESH_KEY = 'demc-soc-metrics-refresh';
const isoDay = (d: Dayjs): string => d.format('YYYY-MM-DD');
// Whole days in WIB: from 00:00 of the first day to 00:00 after the last.
const dayStart = (day: string): string => new Date(`${day}T00:00:00+07:00`).toISOString();
const dayEnd = (day: string): string => new Date(new Date(`${day}T00:00:00+07:00`).getTime() + 86_400_000).toISOString();

const STAGE_INFO: { stage: Stage; title: string; help: string; target?: 'acknowledge' | 'notify' | 'remediate' | 'close' }[] = [
  { stage: 'detect', title: 'Mean time to detect', help: 'From the first malicious event to the alert.' },
  { stage: 'acknowledge', title: 'Mean time to response', help: 'From the alert to the first response (Jira "Time to first response").', target: 'acknowledge' },
  { stage: 'notify', title: 'Mean time to notify', help: 'From the alert to the client being notified.', target: 'notify' },
  { stage: 'contain', title: 'Mean time to contain', help: 'From the alert to the threat being contained.' },
  { stage: 'remediate', title: 'Mean time to remediate', help: 'From the alert to remediation.', target: 'remediate' },
  { stage: 'close', title: 'Mean time to close', help: 'From the alert to the incident being closed.', target: 'close' }
];

const STAGE_SHORT: Record<Stage, string> = {
  detect: 'Detect',
  acknowledge: 'Response',
  notify: 'Notify',
  contain: 'Contain',
  remediate: 'Remediate',
  close: 'Close'
};

interface IIncidentRow {
  id: string;
  source: string;
  externalId: string;
  client: string | null;
  title: string;
  priority: string | null;
  status: string | null;
  isClosed: boolean;
  verdict: string | null;
  useCase: string | null;
  ruleName: string | null;
  logSource: string | null;
  assignee: string | null;
  url: string | null;
  detectedAt: string;
  minutes: Record<Stage, number | null>;
}

const VERDICT_LABEL: Record<string, string> = {
  true_positive: 'True positive',
  false_positive: 'False positive',
  benign: 'Benign'
};

function SourceCard(props: { source: string; info: ISocMetrics['sources'][string]; jiraConfigured: boolean }): ReactElement {
  const { t, locale } = useI18n();
  const { source, info } = props;
  const sync = info.sync;
  const state =
    source === 'api'
      ? { color: info.count ? GOOD : undefined, text: info.count ? t('Receiving') : t('Nothing sent yet') }
      : !info.enabled
        ? { color: undefined, text: t('Off') }
        : source === 'jira' && !props.jiraConfigured
          ? { color: WARN, text: t('Not configured') }
          : !sync
            ? { color: WARN, text: t('Waiting for the first sync') }
            : sync.ok
              ? { color: GOOD, text: t('Synced {time}', { time: new Date(sync.at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) }) }
              : { color: BAD, text: t('Last sync failed') };
  return (
    <Tooltip title={sync?.message && info.enabled && source !== 'api' ? sync.message : ''}>
      <Box
        className="flex items-center gap-2 rounded-full py-1 pr-3 pl-1.5 text-sm"
        sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
      >
        <Box className="h-2.5 w-2.5 rounded-full" sx={{ bgcolor: state.color ?? 'action.disabled', boxShadow: state.color ? `0 0 0 3px ${state.color}33` : undefined }} />
        <Box className="font-semibold">{t(source === 'ingestion' ? 'Google SecOps (service account)' : source === 'rules' ? 'SecOps rule health' : SOURCE_LABEL[source])}</Box>
        <Box className="rounded-full px-1.5 text-xs font-bold" sx={{ bgcolor: 'action.hover' }}>
          {info.count}
        </Box>
        <Box className="text-xs" sx={{ color: state.color ?? 'text.secondary' }}>
          {state.text}
        </Box>
      </Box>
    </Tooltip>
  );
}

function useOverviewHelpers(data: ISocMetrics) {
  const { locale } = useI18n();
  const bucketLabel = (iso: string): string =>
    new Date(iso).toLocaleDateString(locale, data.period.bucket === 'month' ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
  return {
    bucketLabel,
    labels: data.trend.map((b) => bucketLabel(b.start)),
    verdictMax: Math.max(1, ...data.byUseCase.map((u) => u.total)),
    logMax: Math.max(1, ...data.byLogSource.map((l) => l.total)),
    tacticMax: Math.max(1, ...data.byTactic.map((l) => l.total)),
    toHours: (v: number | null): number | null => (v === null ? null : Math.round((v / 60) * 10) / 10),
    toMinutes: (v: number | null): number | null => (v === null ? null : Math.round(v * 10) / 10)
  };
}

// ===== Drill-through =====
// Any number on the dashboard can open the incidents behind it: the page keeps
// one "drill" (a label and the extra query parameters) and switches to the
// Incidents tab. Client rows filter the whole dashboard instead.
export interface IDrill {
  label: string;
  params: Record<string, string>;
}
interface IDashboardActions {
  drill: (drill: IDrill) => void;
  setClient: (customerId: string) => void;
  openTab: (tab: number) => void;
  openSettings: (() => void) | null;
  setBucket: (bucket: string) => void;
  exporting: boolean;
}
const DashboardActions = createContext<IDashboardActions>({
  drill: () => undefined,
  setClient: () => undefined,
  openTab: () => undefined,
  openSettings: null,
  setBucket: () => undefined,
  exporting: false
});
const useActions = (): IDashboardActions => useContext(DashboardActions);

// Props that make a row or tile open something, with a soft hover fill.
const clickable = (onClick: () => void, exporting: boolean, extraClass = '') =>
  exporting
    ? {}
    : {
        role: 'button',
        tabIndex: 0,
        onClick,
        onKeyDown: (e: KeyboardEvent): void => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        },
        className: `cursor-pointer rounded-md transition-colors hover:bg-black/[.04] ${extraClass}`
      };

// Clickable row: soft hover fill, keyboard reachable.
function RowButton(props: { onClick?: () => void; children: ReactNode; className?: string; title?: string }): ReactElement {
  const { exporting } = useActions();
  if (!props.onClick || exporting) return <Box className={props.className}>{props.children}</Box>;
  return (
    <Tooltip title={props.title ?? ''} placement="top">
      <Box
        role="button"
        tabIndex={0}
        onClick={props.onClick}
        onKeyDown={(e): void => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            props.onClick?.();
          }
        }}
        className={`cursor-pointer rounded-lg transition-colors ${props.className ?? ''}`}
        sx={{ '&:hover': { bgcolor: 'action.hover' }, '&:focus-visible': { outline: `2px solid ${ACCENT}`, outlineOffset: 1 } }}
      >
        {props.children}
      </Box>
    </Tooltip>
  );
}

// ===== KPI strip =====
type MetricKey = 'incidents' | 'sla' | 'fp' | 'acknowledge' | 'notify' | 'remediate';
interface IMetricDef {
  key: MetricKey;
  label: string;
  help: string;
  value: number | null;
  previous: number | null;
  series: (number | null)[];
  format: (v: number | null) => string;
  better: 'higher' | 'lower' | 'neutral';
  points?: boolean;
  count?: boolean;
}

const metricDefs = (data: ISocMetrics): IMetricDef[] => {
  const totals = data.totals;
  const all: IMetricDef[] = [
    {
      key: 'incidents',
      label: 'Incidents',
      help: 'Incidents detected in this period, from every source. Bars by priority.',
      value: totals.incidents,
      previous: data.previous.incidents,
      series: data.trend.map((b) => b.incidents),
      format: (v) => (v === null ? '—' : v.toLocaleString()),
      better: 'neutral',
      count: true
    },
    {
      key: 'sla',
      label: 'SLA attainment',
      help: 'Incidents whose measured stages (response, notify, remediate, close) were all within the SLA target of their priority.',
      value: totals.sla.value,
      previous: data.previous.sla,
      series: data.trend.map((b) => b.sla),
      format: (v) => (v === null ? '—' : fmtPct(v)),
      better: 'higher',
      points: true
    },
    {
      key: 'fp',
      label: 'False-positive rate',
      help: 'False positives among the incidents with a verdict.',
      value: totals.fpRate,
      previous: data.previous.fpRate,
      series: data.trend.map((b) => b.fpRate),
      format: (v) => (v === null ? '—' : fmtPct(v)),
      better: 'lower',
      points: true
    },
    {
      key: 'acknowledge',
      label: 'Mean time to response',
      help: 'From the alert to an analyst taking it on.',
      value: totals.stages.acknowledge.mean,
      previous: data.previous.stages.acknowledge.mean,
      series: data.trend.map((b) => b.acknowledge),
      format: (v) => (v === null ? '—' : fmtMinutes(v)),
      better: 'lower'
    },
    {
      key: 'notify',
      label: 'Mean time to notify',
      help: 'From the alert to the client being notified.',
      value: totals.stages.notify.mean,
      previous: data.previous.stages.notify.mean,
      series: data.trend.map((b) => b.notify),
      format: (v) => (v === null ? '—' : fmtMinutes(v)),
      better: 'lower'
    },
    {
      key: 'remediate',
      label: 'Mean time to remediate',
      help: 'From the alert to remediation.',
      value: totals.stages.remediate.mean,
      previous: data.previous.stages.remediate.mean,
      series: data.trend.map((b) => b.remediate),
      format: (v) => (v === null ? '—' : fmtMinutes(v)),
      better: 'lower'
    }
  ];
  // Acknowledge is only shown when a source records it.
  return all.filter((m) => m.key !== 'acknowledge' || totals.stages.acknowledge.count > 0);
};

// Change against the previous period, coloured by meaning. A count under 5
// reads "was N" in grey instead of a loud percentage.
function DeltaBadge(props: { metric: IMetricDef }): ReactElement | null {
  const { t } = useI18n();
  const { value, previous, better, points, count, format } = props.metric;
  if (value === null || previous === null) return null;
  if (count && previous < 5) {
    return (
      <Box component="span" className="text-xs tabular-nums" sx={{ color: 'text.secondary' }}>
        {t('was {value}', { value: format(previous) })}
      </Box>
    );
  }
  const diff = points ? value - previous : previous ? ((value - previous) / previous) * 100 : null;
  if (diff === null || !Number.isFinite(diff)) return null;
  if (Math.abs(diff) < 0.05) {
    return (
      <Box component="span" className="text-xs" sx={{ color: 'text.secondary' }}>
        ±0
      </Box>
    );
  }
  const good = better === 'neutral' ? null : better === 'lower' ? diff < 0 : diff > 0;
  const amount = points ? `${Math.abs(diff).toFixed(1)} ${t('pts')}` : Math.abs(diff) > 999 ? '10×+' : `${Math.round(Math.abs(diff))}%`;
  return (
    <Tooltip title={t('Previous period: {value}', { value: format(previous) })}>
      <Box
        component="span"
        className="rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums"
        sx={{
          color: good === null ? 'text.secondary' : good ? GOOD : BAD,
          bgcolor: good === null ? 'action.hover' : good ? `${GOOD}14` : `${BAD}14`
        }}
      >
        {diff < 0 ? '▼' : '▲'} {amount}
      </Box>
    </Tooltip>
  );
}

function KpiStrip(props: { data: ISocMetrics; selected: MetricKey; onSelect: (key: MetricKey) => void }): ReactElement {
  const { t } = useI18n();
  const { drill, exporting } = useActions();
  const { data } = props;
  const metrics = metricDefs(data);
  const p1Open = data.totals.openByPriority.P1 ?? 0;
  return (
    <Box
      className="grid overflow-hidden rounded-2xl"
      sx={{
        bgcolor: 'background.paper',
        border: 1,
        borderColor: 'divider',
        gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)', xl: `repeat(${metrics.length + 1}, 1fr)` }
      }}
    >
      {metrics.map((m) => {
        const active = m.key === props.selected;
        return (
          <Box key={m.key} className="p-1.5" sx={{ borderRight: 1, borderBottom: { xs: 1, xl: 0 }, borderColor: 'divider' }}>
            <Tooltip title={t(m.help)} placement="top">
              <Box
                component="button"
                type="button"
                aria-pressed={active}
                onClick={(): void => props.onSelect(m.key)}
                className="flex h-full w-full flex-col rounded-xl p-2.5 text-left transition-colors"
                sx={{
                  bgcolor: active && !exporting ? `${ACCENT}10` : 'transparent',
                  boxShadow: active && !exporting ? `inset 0 0 0 1px ${ACCENT}40` : 'none',
                  '&:hover': { bgcolor: active ? `${ACCENT}14` : 'action.hover' },
                  '&:focus-visible': { outline: `2px solid ${ACCENT}` }
                }}
              >
                <Box className="text-[13px]" sx={{ color: active ? 'text.primary' : 'text.secondary', fontWeight: active ? 600 : 400 }}>
                  {t(m.label)}
                </Box>
                <Box className="mt-1 flex items-end justify-between gap-2">
                  <Box className="text-[28px] leading-none font-semibold tracking-[-.03em] tabular-nums">{m.format(m.value)}</Box>
                  <Sparkline values={m.series} color={active ? ACCENT : '#a1a1aa'} width={64} height={26} />
                </Box>
                <Box className="mt-1.5 flex items-center gap-1.5">
                  <DeltaBadge metric={m} />
                  <Box component="span" className="text-xs" sx={{ color: 'text.secondary' }}>
                    {m.value !== null && m.previous !== null ? t('vs previous') : ''}
                  </Box>
                </Box>
              </Box>
            </Tooltip>
          </Box>
        );
      })}
      <Box className="p-1.5" sx={{ borderColor: 'divider' }}>
        <RowButton
          className="flex h-full flex-col p-2.5"
          title={t('Show the open incidents')}
          onClick={(): void => drill({ label: t('Open now (any date)'), params: { open: '1', anyDate: '1' } })}
        >
          <Box className="text-[13px]" sx={{ color: 'text.secondary' }}>
            {t('Open now')}
          </Box>
          <Box className="mt-1 text-[28px] leading-none font-semibold tracking-[-.03em] tabular-nums" sx={{ color: p1Open ? BAD : undefined }}>
            {data.totals.openNow}
          </Box>
          <Box className="mt-1.5 flex flex-wrap gap-1">
            {PRIORITY_LIST.filter((p) => data.totals.openByPriority[p]).map((p) => (
              <Box
                key={p}
                component="span"
                className="rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums"
                sx={{ color: PRIORITY_COLORS[p], bgcolor: `${PRIORITY_COLORS[p]}14` }}
              >
                {priorityLabel(p, t)} {data.totals.openByPriority[p]}
              </Box>
            ))}
            {!data.totals.openNow ? (
              <Box component="span" className="text-xs" sx={{ color: 'text.secondary' }}>
                {t('any date')}
              </Box>
            ) : null}
          </Box>
        </RowButton>
      </Box>
    </Box>
  );
}

// ===== Main chart: the selected metric over time =====
function MainChart(props: { data: ISocMetrics; metric: IMetricDef }): ReactElement {
  const { t } = useI18n();
  const { drill, setBucket, exporting } = useActions();
  const { data, metric } = props;
  const { labels, bucketLabel } = useOverviewHelpers(data);
  const bucketWord = data.period.bucket === 'week' ? t('Week of {date}') : '{date}';
  const openBucket = (index: number | undefined): void => {
    if (index === undefined || index < 0) return;
    const b = data.trend[index];
    if (!b) return;
    drill({ label: bucketWord.replace('{date}', bucketLabel(b.start)), params: { from: b.start, to: b.end } });
  };
  const values = metric.series.filter((v): v is number => v !== null);
  const peakIndex = values.length ? metric.series.indexOf(metric.better === 'lower' ? Math.max(...values) : Math.max(...values)) : -1;
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const latestIndex = metric.series.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop();
  const isTime = metric.key === 'acknowledge' || metric.key === 'notify' || metric.key === 'remediate';
  const scale = isTime && values.length && Math.max(...values) >= 120 ? 60 : 1; // hours once values pass 2 h
  const unit = metric.key === 'incidents' ? '' : isTime ? (scale === 60 ? 'h' : 'min') : '%';
  const chips = [
    { label: t('Average'), value: metric.format(avg) },
    peakIndex >= 0
      ? {
          label: metric.key === 'sla' ? t('Best') : t('Highest'),
          value: `${metric.format(metric.series[peakIndex])} · ${labels[peakIndex]}`
        }
      : null,
    latestIndex !== undefined ? { label: t('Latest'), value: `${metric.format(metric.series[latestIndex])} · ${labels[latestIndex]}` } : null
  ].filter((c): c is { label: string; value: string } => c !== null);

  return (
    <Panel
      title={metric.label}
      subtitle={
        <span>
          {t(data.period.bucket === 'day' ? 'Per day' : data.period.bucket === 'week' ? 'Per week' : 'Per month')}
          {data.period.bucketAsked === 'day' && data.period.bucket !== 'day' ? ` · ${t('per day needs a period of 92 days or less')}` : ''}
          {exporting ? '' : ` · ${t('click a column to see its incidents')}`}
        </span>
      }
      action={
        <Box className="flex items-center gap-3">
          {exporting ? null : (
            <ToggleButtonGroup
              size="small"
              exclusive
              value={data.period.bucket}
              onChange={(_e, v: string | null): void => (v ? setBucket(v) : undefined)}
              aria-label={t('Group by')}
            >
              <ToggleButton value="day" disabled={!data.period.dayAllowed} sx={{ textTransform: 'none', py: 0.25, px: 1.25 }}>
                {t('Day')}
              </ToggleButton>
              <ToggleButton value="week" sx={{ textTransform: 'none', py: 0.25, px: 1.25 }}>
                {t('Week')}
              </ToggleButton>
              <ToggleButton value="month" sx={{ textTransform: 'none', py: 0.25, px: 1.25 }}>
                {t('Month')}
              </ToggleButton>
            </ToggleButtonGroup>
          )}
          <Box className="text-right text-2xl font-semibold tracking-[-.03em] tabular-nums">{metric.format(metric.value)}</Box>
        </Box>
      }
    >
      {values.length ? (
        <>
          {metric.key === 'incidents' ? (
            <BarChart
              height={260}
              skipAnimation={exporting}
              onAxisClick={(_e, d): void => openBucket(d?.dataIndex)}
              xAxis={[{ scaleType: 'band', data: labels }]}
              yAxis={[{ tickNumber: 4 }]}
              series={[...PRIORITY_LIST, 'none'].map((p) => ({
                data: data.trend.map((b) => b.byPriority[p] ?? 0),
                label: p === 'none' ? t('No priority') : priorityLabel(p, t),
                stack: 'p',
                color: PRIORITY_COLORS[p]
              }))}
              borderRadius={4}
              margin={{ left: 0, right: 10 }}
            />
          ) : (
            <LineChart
              height={260}
              skipAnimation={exporting}
              onAxisClick={(_e, d): void => openBucket(d?.dataIndex)}
              xAxis={[{ scaleType: 'point', data: labels }]}
              yAxis={[
                {
                  tickNumber: 4,
                  ...(metric.key === 'sla' || metric.key === 'fp' ? { min: 0, max: 100 } : { min: 0 }),
                  valueFormatter: (v: number | null) => (v === null ? '' : `${v}${unit === 'min' ? 'm' : unit}`)
                }
              ]}
              series={[
                {
                  data: metric.series.map((v) => (v === null ? null : Math.round((v / scale) * 10) / 10)),
                  label: t(metric.label),
                  color: ACCENT,
                  area: true,
                  connectNulls: true,
                  showMark: false,
                  valueFormatter: (v: number | null) => (v === null ? '—' : isTime ? fmtMinutes(v * scale) : metric.format(v))
                }
              ]}
              sx={{ '& .MuiAreaElement-root': { fill: `${ACCENT}1f` } }}
              margin={{ left: 0, right: 10 }}
              hideLegend
            >
              {metric.key === 'sla' ? (
                <ChartsReferenceLine y={95} label={t('Target 95%')} lineStyle={{ stroke: '#a1a1aa', strokeDasharray: '4 4' }} labelStyle={{ fontSize: 11 }} />
              ) : null}
            </LineChart>
          )}
          <Box className="mt-1 flex flex-wrap gap-2">
            {chips.map((c) => (
              <Box key={c.label} className="rounded-full px-2.5 py-1 text-xs tabular-nums" sx={{ bgcolor: 'action.hover' }}>
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  {c.label}{' '}
                </Box>
                <Box component="span" className="font-medium">
                  {c.value}
                </Box>
              </Box>
            ))}
          </Box>
        </>
      ) : (
        <Empty text="No data for this metric in this period." />
      )}
    </Panel>
  );
}

// ===== Needs attention: each problem with its action =====
interface IAttention {
  key: string;
  tone: 'bad' | 'warn';
  count: number;
  label: string;
  action: string;
  onClick?: () => void;
  href?: string;
}

function Attention(props: { data: ISocMetrics; noData: boolean }): ReactElement {
  const { t } = useI18n();
  const { drill, openTab, openSettings, exporting } = useActions();
  const { data } = props;
  const failedSources = Object.entries(data.sources).filter(([key, s]) => key !== 'api' && s.enabled && s.sync && !s.sync.ok);
  const noisy = data.noisyRules.filter((r) => r.withVerdict >= 5 && r.fpShare >= 75);
  const stale = data.backlog.filter((b) => b.key === 'lt7d' || b.key === 'older').reduce((s, b) => s + b.total, 0);
  const items: IAttention[] = [
    {
      key: 'p1',
      tone: 'bad' as const,
      count: data.totals.openByPriority.P1 ?? 0,
      label: t('P1 incidents open'),
      action: t('Show'),
      onClick: (): void => drill({ label: t('Open P1 (any date)'), params: { open: '1', anyDate: '1', priority: 'P1' } })
    },
    {
      key: 'breach',
      tone: 'bad' as const,
      count: data.totals.sla.breached,
      label: t('SLA breaches in this period'),
      action: t('Show'),
      onClick: (): void => document.getElementById('soc-breaches')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
    {
      key: 'p2',
      tone: 'warn' as const,
      count: data.totals.openByPriority.P2 ?? 0,
      label: t('P2 incidents open'),
      action: t('Show'),
      onClick: (): void => drill({ label: t('Open P2 (any date)'), params: { open: '1', anyDate: '1', priority: 'P2' } })
    },
    {
      key: 'stale',
      tone: 'warn' as const,
      count: stale,
      label: t('Open for more than 3 days'),
      action: t('Show'),
      onClick: (): void => drill({ label: t('Open for more than 3 days'), params: { open: '1', anyDate: '1', minAgeHours: '72' } })
    },
    {
      key: 'down',
      tone: 'warn' as const,
      count: data.demc.telemetry.down,
      label: t('Log sources down'),
      action: t('Open Tenants'),
      href: '/demc/manage/tenant'
    },
    {
      key: 'sync',
      tone: 'warn' as const,
      count: failedSources.length,
      label: t('Sources whose last sync failed'),
      action: t('Settings'),
      onClick: openSettings ?? undefined
    },
    {
      key: 'noisy',
      tone: 'warn' as const,
      count: noisy.length,
      label: t('Rules with 75%+ false positives'),
      action: t('Review'),
      onClick: (): void => openTab(2)
    },
    {
      key: 'ai',
      tone: 'warn' as const,
      count: data.aiTriage.failed,
      label: t('AI triage runs failed'),
      action: t('Open'),
      href: '/demc/threat-intel/secops'
    }
  ].filter((i) => i.count > 0);

  return (
    <Panel title="Needs attention" accent={items.some((i) => i.tone === 'bad') ? BAD : items.length ? WARN : GOOD}>
      {items.length ? (
        <Box className="-mx-2 space-y-0.5">
          {items.map((item) => {
            const color = item.tone === 'bad' ? BAD : WARN;
            const action = exporting ? null : item.href ? (
              <Button component={Link} href={item.href} size="small" color="inherit" sx={{ minWidth: 0, color: 'text.secondary' }}>
                {item.action}
              </Button>
            ) : item.onClick ? (
              <Button size="small" color="inherit" sx={{ minWidth: 0, color: 'text.secondary' }} onClick={item.onClick}>
                {item.action}
              </Button>
            ) : null;
            return (
              <Box key={item.key} className="flex items-center gap-3 rounded-lg px-2 py-1.5" sx={{ '&:hover': { bgcolor: 'action.hover' } }}>
                <Box
                  className="flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-sm font-semibold tabular-nums"
                  sx={{ color, bgcolor: `${color}18` }}
                >
                  {item.count}
                </Box>
                <Box className="min-w-0 flex-1 text-sm">{item.label}</Box>
                {action}
              </Box>
            );
          })}
        </Box>
      ) : props.noData ? (
        <Empty text="Problems show here once incidents come in." />
      ) : (
        <Box className="flex items-center gap-2 py-4 text-sm" sx={{ color: GOOD }}>
          <CheckIcon fontSize="small" />
          {t('Nothing needs attention')}
        </Box>
      )}
    </Panel>
  );
}

// ===== SOC health =====
const HEALTH_PARTS: Record<string, { label: string; help: string }> = {
  sla: { label: 'SLA', help: 'SLA attainment in this period (weight 40).' },
  precision: { label: 'Precision', help: '100 minus the false-positive rate (weight 20).' },
  telemetry: { label: 'Telemetry', help: 'Ingestion SLA of the monitored log sources, last 7 days (weight 20).' },
  coverage: { label: 'Coverage', help: 'ATT&CK techniques covered by live rules (weight 20).' }
};

function Health(props: { data: ISocMetrics }): ReactElement {
  const { t } = useI18n();
  const { health } = props.data;
  const tone = (v: number | null): string => (v === null ? '#a1a1aa' : v >= 85 ? ACCENT : v >= 70 ? WARN : BAD);
  return (
    <Panel title="SOC health score">
      <Tooltip title={t('SLA 40, precision 20, telemetry 20, coverage 20. Parts with no data are left out.')}>
        <Box className="flex items-center gap-4">
          <ScoreRing value={health.value} size={104} color={tone(health.value)} />
          <Box className="min-w-0 flex-1 space-y-2">
            {health.parts.map((part) => (
              <Tooltip key={part.key} title={t(HEALTH_PARTS[part.key].help)} placement="left">
                <Box>
                  <Box className="flex justify-between text-xs">
                    <span>{t(HEALTH_PARTS[part.key].label)}</span>
                    <Box component="span" className="tabular-nums" sx={{ color: part.value === null ? 'text.secondary' : undefined }}>
                      {part.value === null ? '—' : Math.round(part.value)}
                    </Box>
                  </Box>
                  <Box className="mt-0.5 h-[3px] rounded-full" sx={{ bgcolor: 'action.hover' }}>
                    <Box className="h-full rounded-full" sx={{ width: `${part.value ?? 0}%`, bgcolor: tone(part.value) }} />
                  </Box>
                </Box>
              </Tooltip>
            ))}
          </Box>
        </Box>
      </Tooltip>
    </Panel>
  );
}

// ===== SLA per stage: Response, Notify, Remediate, Close =====
function SlaByStage(props: { data: ISocMetrics }): ReactElement {
  const { t } = useI18n();
  const { data } = props;
  const stages = [
    ['acknowledge', 'Response', 'Time to first response'],
    ['notify', 'Notify', 'Time to Notify'],
    ['remediate', 'Remediate', 'Time to Remediate'],
    ['close', 'Close', 'Time to Close']
  ] as const;
  return (
    <Panel
      title="SLA by stage"
      subtitle={t('One SLA for every source (Settings > SLA targets, the same goals as Jira).')}
    >
      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
        {stages.map(([stage, label, jiraName]) => {
          const s = data.totals.slaStages[stage];
          const counted = s.met + s.breached;
          const pct = counted ? (s.met / counted) * 100 : null;
          return (
            <Box key={stage} className="rounded-lg border p-3" sx={{ borderColor: 'divider' }}>
              <Box className="text-sm font-medium">{t(label)}</Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {jiraName}
              </Box>
              <Box className="mt-1 text-2xl font-semibold tabular-nums" sx={{ color: pct === null ? 'text.secondary' : pct >= 90 ? GOOD : BAD }}>
                {pct === null ? '—' : fmtPct(pct, 0)}
              </Box>
              <Box className="text-xs tabular-nums" sx={{ color: 'text.secondary' }}>
                {counted
                  ? t('{met} met · {breached} breached', { met: s.met, breached: s.breached })
                  : t('Not measured')}
              </Box>
              {s.running ? (
                <Box className="text-xs tabular-nums" sx={{ color: BAD }}>
                  {t('{count} still running in Jira', { count: s.running })}
                </Box>
              ) : null}
            </Box>
          );
        })}
      </Box>
    </Panel>
  );
}

// ===== Response pipeline: one bullet graph per step =====
function Pipeline(props: { data: ISocMetrics }): ReactElement {
  const { t } = useI18n();
  const { exporting } = useActions();
  const { data } = props;
  const [priority, setPriority] = useState<string>('P1');
  const stages = STAGE_INFO.filter((s) =>
    s.stage === 'contain' ? data.totals.stages.contain.count > 0 : s.stage === 'acknowledge' ? data.totals.stages.acknowledge.count > 0 : true
  );
  const statFor = (stage: Stage) => (priority === 'all' ? data.totals.stages[stage] : data.byPriority[priority]?.stages[stage]);
  return (
    <Panel
      title="Response pipeline"
      subtitle={t('Mean time per step · the tick is the {priority} target', { priority: priority === 'all' ? t('priority') : priority })}
      action={
        exporting ? (
          <Box className="text-sm font-semibold">{priority === 'all' ? t('All') : priority}</Box>
        ) : (
          <ToggleButtonGroup
            size="small"
            exclusive
            value={priority}
            onChange={(_e, v: string | null): void => {
              if (v) setPriority(v);
            }}
          >
            <ToggleButton value="all" sx={{ px: 1.2, py: 0.2 }}>
              {t('All')}
            </ToggleButton>
            {PRIORITY_LIST.map((p) => (
              <ToggleButton key={p} value={p} sx={{ px: 1.2, py: 0.2 }}>
                {priorityLabel(p, t)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )
      }
    >
      <Box className="space-y-3">
        {stages.map((info) => {
          const stat = statFor(info.stage);
          const target = info.target && priority !== 'all' ? data.goals[priority as (typeof PRIORITY_LIST)[number]]?.[info.target] ?? null : null;
          const late = stat?.mean !== null && stat?.mean !== undefined && target !== null && stat.mean > target;
          return (
            <Tooltip
              key={info.stage}
              placement="top-start"
              title={`${t(info.help)} ${t('median {median} · {count} measured', { median: fmtMinutes(stat?.median), count: stat?.count ?? 0 })}`}
            >
              <Box className="grid items-center gap-3" sx={{ gridTemplateColumns: '110px 1fr 120px' }}>
                <Box className="text-sm">{t(STAGE_SHORT[info.stage])}</Box>
                <TargetBar value={stat?.mean ?? null} target={target} color={late ? BAD : ACCENT} />
                <Box className="text-right text-sm tabular-nums">
                  <Box component="span" className="font-semibold" sx={{ color: late ? BAD : undefined }}>
                    {fmtMinutes(stat?.mean)}
                  </Box>
                  {target !== null ? (
                    <Box component="span" className="text-xs" sx={{ color: 'text.secondary' }}>
                      {' '}
                      / {fmtMinutes(target)}
                    </Box>
                  ) : null}
                </Box>
              </Box>
            </Tooltip>
          );
        })}
      </Box>
    </Panel>
  );
}

// ===== Open backlog: one segmented bar, older segments warmer =====
const AGE_COLORS: Record<string, string> = {
  lt4h: `${ACCENT}55`,
  lt24h: `${ACCENT}99`,
  lt3d: ACCENT,
  lt7d: WARN,
  older: BAD
};
const AGE_RANGE: Record<string, [number, number | null]> = {
  lt4h: [0, 4],
  lt24h: [4, 24],
  lt3d: [24, 72],
  lt7d: [72, 168],
  older: [168, null]
};

function Backlog(props: { data: ISocMetrics }): ReactElement {
  const { t } = useI18n();
  const { drill } = useActions();
  const { backlog, totals } = props.data;
  const open = (key: string, label: string): void => {
    const [min, max] = AGE_RANGE[key];
    drill({
      label: t('Open for {age}', { age: label }),
      params: { open: '1', anyDate: '1', minAgeHours: String(min), ...(max !== null && { maxAgeHours: String(max) }) }
    });
  };
  return (
    <Panel title="Open backlog by age" action={<Box className="text-2xl font-semibold tabular-nums">{totals.openNow}</Box>}>
      {totals.openNow ? (
        <Box className="space-y-3">
          <Box className="flex h-3 gap-1">
            {backlog
              .filter((b) => b.total)
              .map((b) => (
                <Tooltip key={b.key} title={`${b.label}: ${b.total}`}>
                  <Box
                    className="h-full cursor-pointer rounded-full"
                    sx={{ flexGrow: b.total, bgcolor: AGE_COLORS[b.key] }}
                    onClick={(): void => open(b.key, b.label)}
                  />
                </Tooltip>
              ))}
          </Box>
          <Box className="-mx-2 grid grid-cols-1 gap-0.5">
            {backlog.map((b) => (
              <RowButton key={b.key} className="flex items-center gap-2 px-2 py-1 text-sm" onClick={b.total ? (): void => open(b.key, b.label) : undefined}>
                <Box className="h-2.5 w-2.5 rounded-full" sx={{ bgcolor: AGE_COLORS[b.key] }} />
                <Box className="flex-1">{b.label}</Box>
                <Box className="flex gap-1">
                  {[...PRIORITY_LIST].filter((p) => b.byPriority[p]).map((p) => (
                    <Box key={p} component="span" title={priorityLabel(p, t)} className="text-xs tabular-nums" sx={{ color: 'text.secondary' }}>
                      {p}·{b.byPriority[p]}
                    </Box>
                  ))}
                </Box>
                <Box className="w-8 text-right font-medium tabular-nums" sx={{ color: b.total ? undefined : 'text.secondary' }}>
                  {b.total}
                </Box>
              </RowButton>
            ))}
          </Box>
        </Box>
      ) : (
        <Empty text="No open incidents." />
      )}
    </Panel>
  );
}

// ===== Arrivals: weekday by hour, in classed tiers of one hue =====
function Arrivals(props: { data: ISocMetrics }): ReactElement {
  const { t, lang } = useI18n();
  const days =
    lang === 'id' ? ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const total = props.data.heatmap.flat().reduce((a, b) => a + b, 0);
  const offHours = props.data.heatmap.reduce(
    (sum, row, d) => sum + row.reduce((s, count, h) => s + (d >= 5 || h < 8 || h >= 18 ? count : 0), 0),
    0
  );
  return (
    <Panel
      title="When incidents arrive"
      action={
        total ? (
          <Tooltip title={t('Share detected outside office hours (Mon-Fri 08-18 WIB).')}>
            <Box className="text-right text-xs" sx={{ color: 'text.secondary' }}>
              {t('Off-hours')}{' '}
              <Box component="span" className="text-base font-semibold tabular-nums" sx={{ color: 'text.primary' }}>
                {fmtPct((offHours / total) * 100, 0)}
              </Box>
            </Box>
          </Tooltip>
        ) : null
      }
    >
      {total ? (
        <Heatmap grid={props.data.heatmap} days={days} tooltip={(day, hour, count) => `${day} ${String(hour).padStart(2, '0')}:00 WIB · ${count}`} />
      ) : (
        <Empty text="No incidents in this period." />
      )}
    </Panel>
  );
}

function Breaches(props: { data: ISocMetrics }): ReactElement {
  const { t, locale } = useI18n();
  const { data } = props;
  return (
    <Box id="soc-breaches" className="scroll-mt-24">
      <Panel title="Latest SLA breaches" accent={data.breaches.length ? BAD : undefined}>
        {data.breaches.length ? (
          <Box className="-mx-2 space-y-0.5">
            {data.breaches.map((b) => (
              <Box key={b.id} className="flex flex-wrap items-center gap-2 rounded-lg p-2 text-sm" sx={{ '&:hover': { bgcolor: 'action.hover' } }}>
                <PriorityBadge priority={b.priority} />
                <Box className="min-w-0 flex-1">
                  <Box className="truncate font-medium">
                    {b.url ? (
                      <a href={b.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {b.externalId} · {b.title}
                      </a>
                    ) : (
                      `${b.externalId} · ${b.title}`
                    )}
                  </Box>
                  <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                    {b.client ?? '—'} · {new Date(b.detectedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                  </Box>
                </Box>
                {b.breached.map((x) => (
                  <Box key={x.stage} className="rounded-md px-1.5 py-0.5 text-xs tabular-nums" sx={{ color: BAD, bgcolor: `${BAD}12` }}>
                    {t(x.stage === 'acknowledge' ? 'Response' : x.stage === 'notify' ? 'Notify' : x.stage === 'remediate' ? 'Remediate' : 'Close')}{' '}
                    {x.minutes === null ? '—' : fmtMinutes(x.minutes)} / {x.target === null ? '—' : fmtMinutes(x.target)}
                  </Box>
                ))}
              </Box>
            ))}
          </Box>
        ) : (
          <Empty text="No SLA breaches in this period." />
        )}
        <Box className="mt-2 text-xs" sx={{ color: 'text.secondary' }}>
          {t('One SLA for every source: each stage is compared with the target of its priority (Settings > SLA targets). Jira\'s elapsed time is used when Jira measures the stage.')}
        </Box>
      </Panel>
    </Box>
  );
}

function Overview(props: { data: ISocMetrics; noData: boolean }): ReactElement {
  const { data } = props;
  const [selected, setSelected] = useState<MetricKey>('incidents');
  const metrics = metricDefs(data);
  const metric = metrics.find((m) => m.key === selected) ?? metrics[0];
  return (
    <Box className="mt-3 space-y-3" data-pdf-tab="Overview">
      <KpiStrip data={data} selected={metric.key} onSelect={setSelected} />
      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', xl: '2fr 1fr' } }}>
        <MainChart data={data} metric={metric} />
        <Box className="grid gap-3" sx={{ gridTemplateRows: 'auto 1fr' }}>
          <Health data={data} />
          <Attention data={data} noData={props.noData} />
        </Box>
      </Box>
      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, 1fr)' } }}>
        <Pipeline data={data} />
        <Backlog data={data} />
        <Arrivals data={data} />
      </Box>
      <SlaByStage data={data} />
      <Breaches data={data} />
    </Box>
  );
}

function ResponseTab(props: { data: ISocMetrics }): ReactElement {
  const { t } = useI18n();
  const { data } = props;
  const totals = data.totals;
  const { labels, toHours, toMinutes } = useOverviewHelpers(data);
  const { drill, setClient, exporting } = useActions();
  return (
    <Box data-pdf-tab="Response & SLA">
      <SectionTitle title={data.period.bucket === 'day' ? 'Trend by day' : data.period.bucket === 'week' ? 'Trend by week' : 'Trend by month'} />
      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, 1fr)' } }}>
        <Panel title="Detect and notify" subtitle="Mean, minutes">
          {data.trend.some((b) => b.detect !== null || b.notify !== null) ? (
            <LineChart
              height={240}
              xAxis={[{ scaleType: 'point', data: labels }]}
              series={[
                { data: data.trend.map((b) => toMinutes(b.detect)), label: t('Detect'), connectNulls: true, color: '#8b8d98' },
                { data: data.trend.map((b) => toMinutes(b.notify)), label: t('Notify'), connectNulls: true, color: '#3b82f6' }
              ]}
              margin={{ left: 0, right: 10 }}
            />
          ) : (
            <Empty text="No detect or notify times in this period." />
          )}
        </Panel>
        <Panel title="Remediate and close" subtitle="Mean, hours">
          {data.trend.some((b) => b.remediate !== null || b.close !== null) ? (
            <LineChart
              height={240}
              xAxis={[{ scaleType: 'point', data: labels }]}
              series={[
                { data: data.trend.map((b) => toHours(b.remediate)), label: t('Remediate'), connectNulls: true, color: '#8b8d98' },
                { data: data.trend.map((b) => toHours(b.close)), label: t('Close'), connectNulls: true, color: '#3b82f6' }
              ]}
              margin={{ left: 0, right: 10 }}
            />
          ) : (
            <Empty text="No remediate or close times in this period." />
          )}
        </Panel>
        <Panel title={data.period.bucket === 'day' ? 'Incidents per day' : data.period.bucket === 'week' ? 'Incidents per week' : 'Incidents per month'} subtitle="By priority, by detection date">
          {totals.incidents ? (
            <BarChart
              height={240}
              xAxis={[{ scaleType: 'band', data: labels }]}
              series={[...PRIORITY_LIST, 'none'].map((p) => ({
                data: data.trend.map((b) => b.byPriority[p] ?? 0),
                label: p === 'none' ? t('No priority') : priorityLabel(p, t),
                stack: 'p',
                color: PRIORITY_COLORS[p]
              }))}
              margin={{ left: 0, right: 10 }}
            />
          ) : (
            <Empty text="No incidents in this period." />
          )}
        </Panel>
      </Box>

      <SectionTitle
        title="Response by priority"
        subtitle="Means per priority against the SLA targets (the same goals as Jira)."
      />
      <Paper variant="outlined" className="overflow-x-auto p-2" sx={{ borderRadius: 3 }}>
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-right" style={{ opacity: 0.7 }}>
              <th className="p-2 text-left font-medium">{t('Priority')}</th>
              <th className="p-2 font-medium">{t('Incidents')}</th>
              <th className="p-2 font-medium">{t('Detect')}</th>
              <th className="p-2 font-medium">{t('Response')}</th>
              <th className="p-2 font-medium">{t('Response target')}</th>
              <th className="p-2 font-medium">{t('Notify')}</th>
              <th className="p-2 font-medium">{t('Notify target')}</th>
              <th className="p-2 font-medium">{t('Remediate')}</th>
              <th className="p-2 font-medium">{t('Remediate target')}</th>
              <th className="p-2 font-medium">{t('Close')}</th>
              <th className="p-2 font-medium">{t('Close target')}</th>
              <th className="p-2 font-medium">{t('FP rate')}</th>
              <th className="p-2 font-medium">{t('SLA attainment')}</th>
            </tr>
          </thead>
          <tbody>
            {PRIORITY_LIST.map((p) => {
              const row = data.byPriority[p];
              const goal = data.goals[p] ?? {};
              const within = (value: number | null, target: number | undefined): string | undefined =>
                value === null || target === undefined ? undefined : value <= target ? GOOD : BAD;
              return (
                <tr
                  key={p}
                  style={{ borderColor: 'rgba(128,128,128,0.2)' }}
                  {...clickable(() => drill({ label: priorityLabel(p, t), params: { priority: p } }), exporting, 'border-t text-right')}
                  className={`border-t text-right ${exporting ? '' : 'cursor-pointer hover:bg-black/[.04]'}`}
                >
                  <td className="p-2 text-left">
                    <PriorityBadge priority={p} />
                  </td>
                  <td className="p-2">{row.incidents}</td>
                  <td className="p-2">{fmtMinutes(row.stages.detect.mean)}</td>
                  <td className="p-2" style={{ color: within(row.stages.acknowledge.mean, goal.acknowledge) }}>
                    {fmtMinutes(row.stages.acknowledge.mean)}
                  </td>
                  <td className="p-2">{fmtMinutes(goal.acknowledge ?? null)}</td>
                  <td className="p-2" style={{ color: within(row.stages.notify.mean, goal.notify) }}>
                    {fmtMinutes(row.stages.notify.mean)}
                  </td>
                  <td className="p-2">{fmtMinutes(goal.notify ?? null)}</td>
                  <td className="p-2" style={{ color: within(row.stages.remediate.mean, goal.remediate) }}>
                    {fmtMinutes(row.stages.remediate.mean)}
                  </td>
                  <td className="p-2">{fmtMinutes(goal.remediate ?? null)}</td>
                  <td className="p-2" style={{ color: within(row.stages.close.mean, goal.close) }}>
                    {fmtMinutes(row.stages.close.mean)}
                  </td>
                  <td className="p-2">{fmtMinutes(goal.close ?? null)}</td>
                  <td className="p-2">{fmtPct(row.fpRate, 0)}</td>
                  <td
                    className="p-2 font-semibold"
                    style={{ color: row.sla.value === null ? undefined : row.sla.value >= 95 ? GOOD : row.sla.value >= 90 ? WARN : BAD }}
                  >
                    {fmtPct(row.sla.value, 0)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Paper>

      {data.byClient.length ? (
        <>
          <SectionTitle title="By client" />
          <Paper variant="outlined" className="overflow-x-auto p-2" sx={{ borderRadius: 3 }}>
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-right" style={{ opacity: 0.7 }}>
                  <th className="p-2 text-left font-medium">{t('Client')}</th>
                  <th className="p-2 font-medium">{t('Incidents')}</th>
                  <th className="p-2 font-medium">{t('Open')}</th>
                  <th className="p-2 font-medium">{t('Notify')}</th>
                  <th className="p-2 font-medium">{t('Remediate')}</th>
                  <th className="p-2 font-medium">{t('FP rate')}</th>
                  <th className="p-2 font-medium">{t('SLA attainment')}</th>
                </tr>
              </thead>
              <tbody>
                {data.byClient.map((c) => (
                  <tr
                    key={c.id ?? c.name}
                    style={{ borderColor: 'rgba(128,128,128,0.2)' }}
                    {...(c.id ? clickable(() => setClient(c.id as string), exporting) : {})}
                    className={`border-t text-right ${c.id && !exporting ? 'cursor-pointer hover:bg-black/[.04]' : ''}`}
                  >
                    <td className="p-2 text-left">
                      {c.name}
                      {!c.id ? (
                        <Tooltip title={t('Not matched to an AgenticSOC client')}>
                          <Box component="span" className="ml-1 text-xs" sx={{ color: WARN }}>
                            ?
                          </Box>
                        </Tooltip>
                      ) : null}
                    </td>
                    <td className="p-2">{c.incidents}</td>
                    <td className="p-2">{c.open}</td>
                    <td className="p-2">{fmtMinutes(c.notify)}</td>
                    <td className="p-2">{fmtMinutes(c.remediate)}</td>
                    <td className="p-2">{fmtPct(c.fpRate, 0)}</td>
                    <td className="p-2 font-semibold" style={{ color: c.sla === null ? undefined : c.sla >= 95 ? GOOD : c.sla >= 90 ? WARN : BAD }}>
                      {fmtPct(c.sla, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Paper>
        </>
      ) : null}

    </Box>
  );
}

function DetectionTab(props: { data: ISocMetrics }): ReactElement {
  const { t } = useI18n();
  const { data } = props;
  const { verdictMax, logMax, tacticMax } = useOverviewHelpers(data);
  const { drill, exporting } = useActions();
  return (
    <Box data-pdf-tab="Detection quality">
      <SectionTitle title="Where the work comes from" />
      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, 1fr)' } }}>
        <Panel title="Incidents by use case" subtitle="True and false positives">
          {data.byUseCase.length ? (
            <Box className="space-y-2">
              <Legend
                items={[
                  { label: 'True positive', color: VERDICT_COLORS.tp },
                  { label: 'Benign', color: VERDICT_COLORS.benign },
                  { label: 'False positive', color: VERDICT_COLORS.fp },
                  { label: 'No verdict', color: VERDICT_COLORS.unknown }
                ]}
              />
              {data.byUseCase.map((u) => (
                <Box key={u.name} {...clickable(() => drill({ label: u.name, params: { useCase: u.name } }), exporting, '-mx-1 px-1 py-0.5')}>
                  <Box className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{u.name}</span>
                    <span>{u.total}</span>
                  </Box>
                  <StackBar
                    max={verdictMax}
                    parts={[
                      { value: u.tp, color: VERDICT_COLORS.tp, label: t('True positive') },
                      { value: u.benign, color: VERDICT_COLORS.benign, label: t('Benign') },
                      { value: u.fp, color: VERDICT_COLORS.fp, label: t('False positive') },
                      { value: u.unknown, color: VERDICT_COLORS.unknown, label: t('No verdict') }
                    ]}
                  />
                </Box>
              ))}
            </Box>
          ) : (
            <Empty text="No use case on these incidents. Map the Jira field or send useCase through the API." />
          )}
        </Panel>
        <Panel title="Noisiest detection rules" subtitle="Highest false-positive share first: the next tuning candidates">
          {data.noisyRules.length ? (
            <Box className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left" style={{ opacity: 0.7 }}>
                    <th className="py-1 font-medium">{t('Rule')}</th>
                    <th className="py-1 text-right font-medium">{t('Incidents')}</th>
                    <th className="py-1 text-right font-medium">{t('False positives')}</th>
                    <th className="py-1 text-right font-medium">{t('FP share')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.noisyRules.map((r) => (
                    <tr
                      key={r.name}
                      style={{ borderColor: 'rgba(128,128,128,0.2)' }}
                      {...clickable(() => drill({ label: r.name, params: { ruleName: r.name } }), exporting)}
                      className={`border-t ${exporting ? '' : 'cursor-pointer hover:bg-black/[.04]'}`}
                    >
                      <td className="py-1.5 pr-2">{r.name}</td>
                      <td className="py-1.5 text-right">{r.total}</td>
                      <td className="py-1.5 text-right">{r.fp}</td>
                      <td className="py-1.5 text-right font-semibold" style={{ color: r.fpShare >= 75 ? BAD : r.fpShare >= 50 ? WARN : undefined }}>
                        {fmtPct(r.fpShare, 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Box>
          ) : (
            <Empty text="No rule names with a verdict yet. Map the rule and verdict fields, or send them through the API." />
          )}
        </Panel>
        <Panel title="Incidents by log source" subtitle="Where the detecting alert came from">
          {data.byLogSource.length ? (
            <Box className="space-y-2">
              {data.byLogSource.map((l) => (
                <Box key={l.name} {...clickable(() => drill({ label: l.name, params: { logSource: l.name } }), exporting, '-mx-1 px-1 py-0.5')}>
                  <Box className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{l.name}</span>
                    <span>{l.total}</span>
                  </Box>
                  <StackBar max={logMax} parts={[{ value: l.total, color: '#3b82f6', label: l.name }]} />
                </Box>
              ))}
            </Box>
          ) : (
            <Empty text="No log source on these incidents. Map the Jira field or send logSource through the API." />
          )}
        </Panel>
      </Box>

      {data.byTactic.length ? (
        <>
          <SectionTitle title="Incidents by ATT&CK tactic" />
          <Panel title="Tactics" subtitle="True and false positives per tactic">
            <Box className="grid gap-x-6 gap-y-2" sx={{ gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
              {data.byTactic.map((u) => (
                <Box key={u.name} {...clickable(() => drill({ label: u.name, params: { tactic: u.name } }), exporting, '-mx-1 px-1 py-0.5')}>
                  <Box className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{u.name}</span>
                    <span>{u.total}</span>
                  </Box>
                  <StackBar
                    max={tacticMax}
                    parts={[
                      { value: u.tp, color: VERDICT_COLORS.tp, label: t('True positive') },
                      { value: u.benign, color: VERDICT_COLORS.benign, label: t('Benign') },
                      { value: u.fp, color: VERDICT_COLORS.fp, label: t('False positive') },
                      { value: u.unknown, color: VERDICT_COLORS.unknown, label: t('No verdict') }
                    ]}
                  />
                </Box>
              ))}
            </Box>
          </Panel>
        </>
      ) : null}

      <SectionTitle title="Detection and telemetry" subtitle="From AgenticSOC itself: detection rules, log ingestion and threat hunts." />
      <Box className="grid gap-3" sx={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        <Kpi
          label="Detection coverage against ATT&CK"
          value={fmtPct(data.demc.coverage.value, 0)}
          hint={t('{covered} of {total} techniques covered by live rules', { covered: data.demc.coverage.covered, total: data.demc.coverage.total })}
        />
        <Kpi label="Live detection rules" value={data.demc.detection.live} hint={t('Switched on in Google SecOps')} />
        <Kpi
          label="Detection engineering backlog"
          value={data.demc.detection.pending}
          hint={t('Rules waiting for deployment')}
          color={data.demc.detection.pending ? WARN : undefined}
        />
        <Kpi label="Detection improvement velocity" value={data.demc.detection.changed30d} hint={t('Rules created or changed in the last 30 days')} />
        <Kpi
          label="Telemetry health"
          value={fmtPct(data.demc.telemetry.sla, 1)}
          color={data.demc.telemetry.down ? WARN : data.demc.telemetry.sla !== null ? GOOD : undefined}
          hint={t('Ingestion SLA 7d · {up} of {hosts} log sources up', { up: data.demc.telemetry.up, hosts: data.demc.telemetry.hosts })}
        />
        <Kpi
          label="Threat-hunting findings"
          value={data.demc.hunting.withFindings}
          hint={t('{runs} hunts run in this period · hit rate {rate}', { runs: data.demc.hunting.runs, rate: fmtPct(data.demc.hunting.hitRate, 0) })}
        />
      </Box>
    </Box>
  );
}

function TeamTab(props: { data: ISocMetrics }): ReactElement {
  const { t } = useI18n();
  const { data } = props;
  const { drill, exporting } = useActions();
  const ai = data.aiTriage;
  const aiTotal = ai.verdicts.escalate + ai.verdicts.investigate + ai.verdicts.close;
  return (
    <Box className="mt-3 grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', xl: '3fr 2fr' } }} data-pdf-tab="Team & AI">
      <Panel title="Analyst workload" subtitle="Incidents per assignee in this period">
        {data.byAnalyst.length ? (
          <Box className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-right" style={{ opacity: 0.7 }}>
                  <th className="py-1 text-left font-medium">{t('Analyst')}</th>
                  <th className="py-1 font-medium">{t('Incidents')}</th>
                  <th className="py-1 font-medium">{t('Open')}</th>
                  <th className="py-1 font-medium">{t('True positives')}</th>
                  <th className="py-1 font-medium">{t('Response')}</th>
                  <th className="py-1 font-medium">{t('Close')}</th>
                  <th className="py-1 font-medium">{t('SLA attainment')}</th>
                </tr>
              </thead>
              <tbody>
                {data.byAnalyst.map((a) => (
                  <tr
                    key={a.name}
                    style={{ borderColor: 'rgba(128,128,128,0.2)' }}
                    {...clickable(() => drill({ label: a.name, params: { assignee: a.name } }), exporting)}
                    className={`border-t text-right ${exporting ? '' : 'cursor-pointer hover:bg-black/[.04]'}`}
                  >
                    <td className="py-1.5 text-left">
                      <Box className="flex items-center gap-2">
                        <Box className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white" sx={{ bgcolor: ACCENT }}>
                          {a.name.slice(0, 1).toUpperCase()}
                        </Box>
                        {a.name}
                      </Box>
                    </td>
                    <td className="py-1.5">{a.incidents}</td>
                    <td className="py-1.5">{a.open}</td>
                    <td className="py-1.5">{a.tp}</td>
                    <td className="py-1.5">{fmtMinutes(a.acknowledge)}</td>
                    <td className="py-1.5">{fmtMinutes(a.close)}</td>
                    <td className="py-1.5 font-semibold" style={{ color: a.sla === null ? undefined : a.sla >= 95 ? GOOD : a.sla >= 90 ? WARN : BAD }}>
                      {fmtPct(a.sla, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
        ) : (
          <Empty text="No assignee on these incidents. Map the Jira assignee field or send assignee through the API." />
        )}
      </Panel>
      <Panel title="AI triage" subtitle="AgenticSOC AI triage runs on SecOps cases and alerts in this period">
        {ai.runs ? (
          <Box className="space-y-3">
            <Box className="grid grid-cols-3 gap-2 text-center">
              <Box className="rounded-lg p-2" sx={{ bgcolor: 'action.hover' }}>
                <Box className="text-2xl font-black">{ai.runs}</Box>
                <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                  {t('runs ({playbook} from playbook)', { playbook: ai.fromPlaybook })}
                </Box>
              </Box>
              <Box className="rounded-lg p-2" sx={{ bgcolor: 'action.hover' }}>
                <Box className="text-2xl font-black">{fmtMinutes(ai.meanMinutes)}</Box>
                <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                  {t('mean time per triage')}
                </Box>
              </Box>
              <Tooltip title={t('Escalate counted as true positive, close as false positive or benign. Investigate is left out.')}>
                <Box className="rounded-lg p-2" sx={{ bgcolor: 'action.hover' }}>
                  <Box className="text-2xl font-black" sx={{ color: ai.agreement.value === null ? undefined : ai.agreement.value >= 80 ? GOOD : WARN }}>
                    {fmtPct(ai.agreement.value, 0)}
                  </Box>
                  <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                    {t('agree with analyst ({count} compared)', { count: ai.agreement.compared })}
                  </Box>
                </Box>
              </Tooltip>
            </Box>
            <Box>
              <StackBar
                max={Math.max(aiTotal, 1)}
                parts={[
                  { value: ai.verdicts.escalate, color: BAD, label: t('Escalate') },
                  { value: ai.verdicts.investigate, color: WARN, label: t('Investigate') },
                  { value: ai.verdicts.close, color: GOOD, label: t('Close') }
                ]}
              />
              <Box className="mt-2">
                <Legend
                  items={[
                    { label: `Escalate`, color: BAD },
                    { label: `Investigate`, color: WARN },
                    { label: `Close`, color: GOOD }
                  ]}
                />
              </Box>
              <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
                {t('Escalate {e} · Investigate {i} · Close {c} · Failed {f}', {
                  e: ai.verdicts.escalate,
                  i: ai.verdicts.investigate,
                  c: ai.verdicts.close,
                  f: ai.failed
                })}
              </Box>
            </Box>
          </Box>
        ) : (
          <Empty text="No AI triage runs in this period. Send cases from the SecOps playbook, or start one from Threat Intel > SecOps Cases & Alerts." />
        )}
      </Panel>
    </Box>
  );
}

function Incidents(props: { query: string; refreshMs: number; drill: IDrill | null; clearDrill: () => void }): ReactElement {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  // A drill replaces the period (from/to) or the date filter (anyDate) of the page query.
  const url = useMemo(() => {
    const params = new URLSearchParams(props.query);
    if (props.drill) {
      if (props.drill.params.from || props.drill.params.anyDate) params.delete('days');
      for (const [key, value] of Object.entries(props.drill.params)) params.set(key, value);
    } else if (open) params.set('open', '1');
    return `/api/soc-metrics/incidents?${params.toString()}`;
  }, [props.query, props.drill, open]);
  const { data, isLoading } = useTiData<{ total: number; incidents: IIncidentRow[] }>(url, () => props.refreshMs);
  const columns: GridColDef<IIncidentRow>[] = [
    {
      field: 'priority',
      headerName: 'Priority',
      width: 90,
      renderCell: (p) => <PriorityBadge priority={p.row.priority} />
    },
    {
      field: 'externalId',
      headerName: 'ID',
      width: 150,
      renderCell: (p) =>
        p.row.url ? (
          <a href={p.row.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
            {p.row.externalId}
            <OpenIcon sx={{ fontSize: 13 }} />
          </a>
        ) : (
          p.row.externalId
        )
    },
    { field: 'title', headerName: 'Title', flex: 1, minWidth: 240 },
    { field: 'client', headerName: 'Client', width: 140 },
    { field: 'source', headerName: 'Source', width: 130, valueGetter: (_v, row) => t(SOURCE_LABEL[row.source] ?? row.source) },
    {
      field: 'detectedAt',
      headerName: 'Detected',
      width: 160,
      valueFormatter: (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })
    },
    { field: 'verdict', headerName: 'Verdict', width: 130, valueGetter: (_v, row) => (row.verdict ? t(VERDICT_LABEL[row.verdict]) : '') },
    { field: 'notify', headerName: 'Notify', width: 90, valueGetter: (_v, row) => row.minutes.notify, valueFormatter: (v: number | null) => fmtMinutes(v) },
    {
      field: 'remediate',
      headerName: 'Remediate',
      width: 100,
      valueGetter: (_v, row) => row.minutes.remediate,
      valueFormatter: (v: number | null) => fmtMinutes(v)
    },
    { field: 'status', headerName: 'Status', width: 120, valueFormatter: (v: string | null) => labelCase(v) },
    { field: 'useCase', headerName: 'Use case', width: 160 },
    { field: 'ruleName', headerName: 'Rule', width: 180 },
    { field: 'logSource', headerName: 'Log source', width: 130 },
    { field: 'assignee', headerName: 'Assignee', width: 140 }
  ];
  return (
    <Box className="mt-3 space-y-2">
      <Box className="flex flex-wrap items-center justify-between gap-2">
        <Box className="flex flex-wrap items-center gap-2 text-sm" sx={{ color: 'text.secondary' }}>
          {props.drill ? (
            <Chip
              size="small"
              label={props.drill.label}
              onDelete={props.clearDrill}
              sx={{ bgcolor: `${ACCENT}14`, color: 'text.primary', border: 1, borderColor: `${ACCENT}40` }}
            />
          ) : null}
          {data ? t('{shown} of {total} incidents', { shown: data.incidents.length, total: data.total }) : ''}
        </Box>
        {!props.drill ? (
          <ToggleButtonGroup size="small" exclusive value={open ? 'open' : 'all'} onChange={(_e, v): void => v && setOpen(v === 'open')}>
            <ToggleButton value="all">{t('All')}</ToggleButton>
            <ToggleButton value="open">{t('Open')}</ToggleButton>
          </ToggleButtonGroup>
        ) : null}
      </Box>
      <CustomTable
        columns={columns}
        data={data?.incidents ?? []}
        isLoading={isLoading}
        initialStateColumnVisibility={{ useCase: false, ruleName: false, logSource: false, assignee: false }}
      />
    </Box>
  );
}

// Pill-shaped control used in the toolbar.
const PILL_SX = { '& .MuiInputBase-root': { borderRadius: 99, bgcolor: 'background.paper' } };

export default function SocMetricsPage(): ReactElement {
  const { t, locale, lang } = useI18n();
  const { hasPermission, getSession } = useSession();
  const canManage = hasPermission('soc-metrics.manage');
  const { run } = useTiAction();
  const { onStart, onFinish } = useLoading();
  const [days, setDays] = useState<number | 'custom'>(30);
  const [fromDay, setFromDay] = useState<string>(() => isoDay(dayjs().subtract(29, 'day')));
  const [toDay, setToDay] = useState<string>(() => isoDay(dayjs()));
  const [refreshMs, setRefreshMs] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [source, setSource] = useState('');
  const [bucket, setBucket] = useState(''); // '' = automatic (week, or month for long periods)
  const [tab, setTab] = useState(0);
  const [drill, setDrill] = useState<IDrill | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(REFRESH_KEY));
    if (REFRESH_OPTIONS.some((o) => o.ms === saved)) setRefreshMs(saved);
  }, []);
  const changeRefresh = (ms: number): void => {
    setRefreshMs(ms);
    window.localStorage.setItem(REFRESH_KEY, String(ms));
  };

  const query = useMemo(
    () =>
      new URLSearchParams({
        ...(days === 'custom' ? { from: dayStart(fromDay), to: dayEnd(toDay) } : { days: String(days) }),
        ...(customerId && { customerId }),
        ...(source && { source }),
        ...(bucket && { bucket })
      }).toString(),
    [days, fromDay, toDay, customerId, source, bucket]
  );
  const { data, isLoading, isValidating, mutate } = useTiData<ISocMetrics>(
    `/api/soc-metrics?${query}`,
    (latest) => (latest?.syncRunning ? 4000 : refreshMs),
    { keepPreviousData: true }
  );
  // Time of the last finished load, shown in the "updated" pill.
  const wasValidating = useRef(false);
  useEffect(() => {
    if (wasValidating.current && !isValidating && data) setUpdatedAt(new Date());
    wasValidating.current = isValidating;
  }, [isValidating, data]);
  // The figures on screen belong to another filter while the new ones load.
  const stale = !!data && isLoading;

  const sync = async (): Promise<void> => {
    await run('post', '/api/soc-metrics/sync', {}, 'Starting the sync...');
    await mutate();
  };

  const noData = !!data && !Object.values(data.sources).some((s) => s.count > 0);
  const clientName = data?.clients.find((c) => c.id === customerId)?.name ?? null;
  const periodText = data
    ? `${new Date(data.period.from).toLocaleDateString(locale, { dateStyle: 'medium' })} – ${new Date(new Date(data.period.to).getTime() - 1).toLocaleDateString(locale, { dateStyle: 'medium' })}`
    : '';

  const actions: IDashboardActions = {
    drill: (next): void => {
      setDrill(next);
      setTab(4);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    setClient: (id): void => {
      setCustomerId(id);
      setTab(0);
    },
    openTab: (next): void => setTab(next),
    openSettings: canManage ? (): void => setSettingsOpen(true) : null,
    setBucket: (next): void => setBucket(next),
    exporting: false
  };

  // PDF: render every tab off screen at a fixed width, take an image of each
  // section, and lay them out on A4 landscape pages after a summary table.
  const exportPdf = async (): Promise<void> => {
    if (!data || exporting) return;
    setExporting(true);
    onStart(t('Preparing the PDF...'));
    try {
      await new Promise((resolve) => setTimeout(resolve, 900)); // charts lay out
      const root = exportRef.current;
      if (!root) throw new Error('nothing to export');
      const [{ toPng }, pdfMakeModule, vfsModule] = await Promise.all([
        import('html-to-image'),
        import('pdfmake/build/pdfmake'),
        import('pdfmake/build/vfs_fonts')
      ]);
      const pdfMake = (pdfMakeModule as { default?: IPdfMake }).default ?? (pdfMakeModule as unknown as IPdfMake);
      const vfs = (vfsModule as { default?: Record<string, string> }).default ?? (vfsModule as unknown as Record<string, string>);
      pdfMake.addVirtualFileSystem(vfs);

      const pageWidth = 842 - 2 * 36; // A4 landscape, 36 pt margins
      const pageHeight = 595 - 2 * 36 - 40;
      const content: unknown[] = [];
      const user = (await getSession())?.name ?? '';
      const totals = data.totals;
      const fmtOrDash = (v: string): string => (v === '-' ? '—' : v);
      content.push(
        { text: t('SOC Metrics report'), fontSize: 20, bold: true, color: '#17171a' },
        {
          text: [clientName ?? t('All clients'), periodText, source ? t(SOURCE_LABEL[source]) : t('All sources')].join('  ·  '),
          fontSize: 10,
          color: '#66666d',
          margin: [0, 2, 0, 12]
        },
        {
          table: {
            widths: ['*', '*', '*', '*', '*', '*'],
            body: [
              [
                t('Incidents'),
                t('Open now'),
                t('SLA attainment'),
                t('SLA breaches'),
                t('False-positive rate'),
                t('SOC health score')
              ].map((text) => ({ text, fontSize: 8, color: '#66666d' })),
              [
                String(totals.incidents),
                String(totals.openNow),
                fmtOrDash(fmtPct(totals.sla.value)),
                String(totals.sla.breached),
                fmtOrDash(fmtPct(totals.fpRate)),
                data.health.value === null ? '—' : String(data.health.value)
              ].map((text) => ({ text, fontSize: 16, bold: true })),
              [
                t('Mean time to response'),
                t('Mean time to notify'),
                t('Mean time to contain'),
                t('Mean time to remediate'),
                t('Mean time to close'),
                t('True positives')
              ].map((text) => ({ text, fontSize: 8, color: '#66666d', margin: [0, 6, 0, 0] })),
              [
                fmtOrDash(fmtMinutes(totals.stages.acknowledge.mean)),
                fmtOrDash(fmtMinutes(totals.stages.notify.mean)),
                fmtOrDash(fmtMinutes(totals.stages.contain.mean)),
                fmtOrDash(fmtMinutes(totals.stages.remediate.mean)),
                fmtOrDash(fmtMinutes(totals.stages.close.mean)),
                String(totals.verdicts.tp)
              ].map((text) => ({ text, fontSize: 13, bold: true }))
            ]
          },
          layout: 'noBorders',
          margin: [0, 0, 0, 10]
        }
      );
      const width = root.getBoundingClientRect().width || 1200;
      for (const tabNode of Array.from(root.querySelectorAll<HTMLElement>('[data-pdf-tab]'))) {
        content.push({
          text: t(tabNode.dataset.pdfTab ?? ''),
          fontSize: 14,
          bold: true,
          margin: [0, 8, 0, 6],
          pageBreak: content.length > 3 ? 'before' : undefined
        });
        for (const node of Array.from(tabNode.children) as HTMLElement[]) {
          const rect = node.getBoundingClientRect();
          if (rect.height < 4) continue;
          const png = await toPng(node, { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true });
          const w = Math.min(pageWidth, (rect.width / width) * pageWidth);
          const h = (rect.height / rect.width) * w;
          content.push(h > pageHeight ? { image: png, fit: [pageWidth, pageHeight], margin: [0, 0, 0, 8] } : { image: png, width: w, margin: [0, 0, 0, 8] });
        }
      }
      const generated = new Date().toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
      const doc = {
        pageSize: 'A4',
        pageOrientation: 'landscape',
        pageMargins: [36, 36, 36, 48],
        info: { title: `${t('SOC Metrics report')} ${periodText}`, author: user || 'AgenticSOC' },
        defaultStyle: { font: 'Roboto', fontSize: 10 },
        content,
        footer: (page: number, pages: number) => ({
          columns: [
            { text: `${t('Generated by AI-NextGen SOC')} · ${generated}${user ? ` · ${user}` : ''}`, fontSize: 8, color: '#8c8c95' },
            { text: `${page} / ${pages}`, alignment: 'right', fontSize: 8, color: '#8c8c95' }
          ],
          margin: [36, 16, 36, 0]
        })
      };
      const name = `soc-metrics-${(clientName ?? 'all-clients').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${isoDay(dayjs())}.pdf`;
      await pdfMake.createPdf(doc).download(name);
      onFinish(t('PDF downloaded.'), true);
    } catch (error) {
      onFinish(t('The PDF could not be created: {error}', { error: error instanceof Error ? error.message : String(error) }), false);
    } finally {
      setExporting(false);
    }
  };

  return (
    <DashboardActions.Provider value={actions}>
      <Box className="space-y-3">
        <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
          <Box className="text-sm">AgenticSOC</Box>
          <Box className="text-sm font-bold">
            <T>SOC Metrics</T>
          </Box>
        </Breadcrumbs>

        <Box className="flex flex-wrap items-end justify-between gap-2">
          <Box>
            <Box className="text-2xl font-semibold tracking-[-.02em]">{t('SOC Metrics')}</Box>
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {[clientName ?? t('All clients'), periodText].filter(Boolean).join(' · ')}
            </Box>
          </Box>
          <Box className="flex flex-wrap gap-2">
            <Tooltip title={t('Every tab as one PDF, A4 landscape')}>
              <span>
                <Button
                  variant="outlined"
                  color="secondary"
                  startIcon={<PdfIcon />}
                  loading={exporting}
                  loadingPosition="start"
                  disabled={!data}
                  onClick={exportPdf}
                >
                  {t('Export PDF')}
                </Button>
              </span>
            </Tooltip>
            {canManage ? (
              <>
                <Button
                  variant="outlined"
                  color="secondary"
                  startIcon={<SyncIcon />}
                  loading={!!data?.syncRunning}
                  loadingPosition="start"
                  onClick={sync}
                >
                  {data?.syncRunning ? t('Syncing...') : t('Sync now')}
                </Button>
                <Button variant="contained" color="secondary" startIcon={<SettingsIcon />} onClick={(): void => setSettingsOpen(true)}>
                  {t('Settings')}
                </Button>
              </>
            ) : null}
          </Box>
        </Box>

        <Box className="flex flex-wrap items-center gap-2">
          <Box className="max-w-full overflow-x-auto">
            <ToggleButtonGroup
              size="small"
              exclusive
              value={days}
              sx={{ whiteSpace: 'nowrap', bgcolor: 'background.paper', '& .MuiToggleButton-root': { px: 1.5, textTransform: 'none' } }}
              onChange={(_e, v: number | 'custom' | null): void => {
                if (v) setDays(v);
              }}
            >
              {PERIODS.map((p) => (
                <ToggleButton key={p} value={p}>
                  {lang === 'id' ? `${p} hr` : `${p}d`}
                </ToggleButton>
              ))}
              <ToggleButton value="custom">
                <CalendarIcon sx={{ fontSize: 16, mr: 0.5 }} />
                {t('Custom dates')}
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
          {days === 'custom' ? (
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <Box className="flex items-center gap-1">
                <DatePicker
                  label={t('Start date')}
                  value={dayjs(fromDay)}
                  maxDate={dayjs(toDay)}
                  format="DD MMM YYYY"
                  onChange={(v): void => {
                    if (v?.isValid()) setFromDay(isoDay(v));
                  }}
                  slotProps={{ textField: { size: 'small', sx: { width: 165, ...PILL_SX } } }}
                />
                <Box sx={{ color: 'text.secondary' }}>–</Box>
                <DatePicker
                  label={t('End date')}
                  value={dayjs(toDay)}
                  minDate={dayjs(fromDay)}
                  maxDate={dayjs()}
                  format="DD MMM YYYY"
                  onChange={(v): void => {
                    if (v?.isValid()) setToDay(isoDay(v));
                  }}
                  slotProps={{ textField: { size: 'small', sx: { width: 165, ...PILL_SX } } }}
                />
              </Box>
            </LocalizationProvider>
          ) : null}
          <TextField
            select
            size="small"
            value={customerId}
            onChange={(e): void => setCustomerId(e.target.value)}
            sx={{ minWidth: 190, ...PILL_SX }}
            label={t('Client')}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">
              <em>{t('All clients')}</em>
            </MenuItem>
            {(data?.clients ?? []).map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            value={source}
            onChange={(e): void => setSource(e.target.value)}
            sx={{ minWidth: 170, ...PILL_SX }}
            label={t('Source')}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">
              <em>{t('All sources')}</em>
            </MenuItem>
            {Object.entries(SOURCE_LABEL).map(([key, label]) => (
              <MenuItem key={key} value={key}>
                {t(label)}
              </MenuItem>
            ))}
          </TextField>
          <Box className="ml-auto flex items-center gap-1">
            <TextField
              select
              size="small"
              value={refreshMs}
              onChange={(e): void => changeRefresh(Number(e.target.value))}
              sx={{ minWidth: 140, ...PILL_SX }}
              label={t('Auto refresh')}
              slotProps={{ inputLabel: { shrink: true } }}
            >
              {REFRESH_OPTIONS.map((o) => (
                <MenuItem key={o.ms} value={o.ms}>
                  {t(o.label)}
                </MenuItem>
              ))}
            </TextField>
            <Tooltip
              title={
                updatedAt
                  ? `${t('Updated {time}', { time: updatedAt.toLocaleTimeString(locale) })} · ${t('Auto sync every {interval}', { interval: fmtMinutes(data?.syncMinutes ?? 60) })}`
                  : ''
              }
            >
              <Box
                component="button"
                type="button"
                onClick={(): void => void mutate()}
                className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs"
                sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper', '&:hover': { bgcolor: 'action.hover' } }}
              >
                <Box className="h-2 w-2 rounded-full" sx={{ bgcolor: isValidating ? WARN : GOOD }} />
                {isValidating
                  ? t('Refreshing...')
                  : updatedAt
                    ? updatedAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
                    : t('Refresh now')}
                <RefreshIcon sx={{ fontSize: 14 }} />
              </Box>
            </Tooltip>
          </Box>
        </Box>

        {isLoading && !data ? (
          <Box className="space-y-3">
            <Skeleton variant="rounded" height={118} sx={{ borderRadius: 4 }} />
            <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', xl: '2fr 1fr' } }}>
              <Skeleton variant="rounded" height={340} sx={{ borderRadius: 4 }} />
              <Skeleton variant="rounded" height={340} sx={{ borderRadius: 4 }} />
            </Box>
          </Box>
        ) : null}

        {data ? (
          <>
            <Box className="flex flex-wrap items-center gap-2">
              {Object.entries(data.sources).map(([key, info]) => (
                <SourceCard key={key} source={key} info={info} jiraConfigured={data.jiraConfigured} />
              ))}
              <SourceCard source="ingestion" info={data.ingestionSource} jiraConfigured={data.jiraConfigured} />
              <SourceCard source="rules" info={data.rulesSource} jiraConfigured={data.jiraConfigured} />
            </Box>

            {noData ? (
              <Alert severity="info">
                {t('No incidents yet. Turn on Jira or Google SecOps in Settings, or send incidents through the AgenticSOC API.')}{' '}
                {hasPermission('api-access.manage') ? (
                  <Link href="/demc/admin/api-access" className="font-semibold underline">
                    {t('Open API Access')}
                  </Link>
                ) : null}
              </Alert>
            ) : null}

            <Tabs
              value={tab}
              onChange={(_e, v: number): void => setTab(v)}
              textColor="secondary"
              indicatorColor="secondary"
              variant="scrollable"
              sx={{ minHeight: 40, '& .MuiTab-root': { textTransform: 'none', minHeight: 40, fontSize: 14 } }}
            >
              <Tab label={t('Overview')} />
              <Tab label={t('Response & SLA')} />
              <Tab label={t('Detection quality')} />
              <Tab label={t('Team & AI')} />
              <Tab label={drill ? `${t('Incidents')} · ${drill.label}` : t('Incidents')} />
              <Tab label={t('Log ingestion')} />
              <Tab label={t('Rule health')} />
            </Tabs>
            <Box sx={{ opacity: stale ? 0.45 : 1, pointerEvents: stale ? 'none' : undefined, transition: 'opacity .2s' }}>
              {tab === 0 ? (
                <Overview data={data} noData={noData} />
              ) : tab === 1 ? (
                <ResponseTab data={data} />
              ) : tab === 2 ? (
                <DetectionTab data={data} />
              ) : tab === 3 ? (
                <TeamTab data={data} />
              ) : tab === 5 ? (
                <LogIngestionTab query={query} onSettings={canManage ? (): void => setSettingsOpen(true) : null} />
              ) : tab === 6 ? (
                <RuleHealthTab query={query} onSettings={canManage ? (): void => setSettingsOpen(true) : null} />
              ) : (
                <Incidents query={query} refreshMs={refreshMs} drill={drill} clearDrill={(): void => setDrill(null)} />
              )}
            </Box>
          </>
        ) : null}

        {exporting && data ? (
          <DashboardActions.Provider value={{ ...actions, exporting: true }}>
            <Box
              ref={exportRef}
              aria-hidden
              className="light"
              sx={{ position: 'fixed', left: -20000, top: 0, width: 1200, bgcolor: '#ffffff', p: 2, pointerEvents: 'none' }}
            >
              <Overview data={data} noData={noData} />
              <ResponseTab data={data} />
              <DetectionTab data={data} />
              <TeamTab data={data} />
            </Box>
          </DashboardActions.Provider>
        ) : null}

        {canManage ? (
          <SocSettingsDialog
            open={settingsOpen}
            onClose={(saved): void => {
              setSettingsOpen(false);
              if (saved) void mutate();
            }}
          />
        ) : null}
      </Box>
    </DashboardActions.Provider>
  );
}
