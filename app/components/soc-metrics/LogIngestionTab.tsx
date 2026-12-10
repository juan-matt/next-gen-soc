'use client';

import CustomTable from '@/components/custom/CustomTable';
import { BAD, Empty, GOOD, Kpi, Legend, Panel, Sparkline, WARN } from '@/components/soc-metrics/soc-ui';
import { useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { fmtBytes, fmtCount } from '@/utils/log-health-core';
import { Alert, Box, Button, Chip, LinearProgress, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { ReactElement, useMemo, useState } from 'react';

interface IDayRow {
  customerId: string;
  customerName: string;
  logType: string;
  day: string;
  logs: number;
  events: number;
  bytes: number;
  failed: number;
  drops: number;
}

interface IIngestionData {
  enabled: boolean;
  sync: { at: string; ok: boolean; message: string; count: number } | null;
  fromDay: string;
  toDay: string;
  rows: IDayRow[];
}

type Trend = 'stable' | 'drop' | 'spike' | 'silent';

interface ILogTypeRow {
  id: string;
  customerId: string;
  customerName: string;
  logType: string;
  events: number;
  bytes: number;
  logs: number;
  failed: number;
  drops: number;
  daily: { events: number; bytes: number }[];
  lastDay: string | null;
  eventsPerDay: number;
  bytesPerDay: number;
  failedPct: number | null;
  trend: Trend | null;
}

// Categorical series in fixed order (validated palette), "Other" in neutral grey.
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2'];
const OTHER = '#8b8d98';
const GB = 1024 ** 3;
const TOP = SERIES.length;
const CHART_DAYS = 90;
const TREND_TEXT: Record<Trend, string> = { stable: 'Stable', drop: 'Dropped', spike: 'Spiked', silent: 'Silent' };

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let at = Date.parse(`${from}T00:00:00Z`); at <= Date.parse(`${to}T00:00:00Z`) && out.length < 800; at += DAY_MS) {
    out.push(new Date(at).toISOString().slice(0, 10));
  }
  return out;
};

// Last 7 full days against the days before (today is still filling up).
const trendOf = (values: number[], lastDay: string | null, toDay: string): Trend | null => {
  const full = values.slice(0, -1);
  if (full.length < 14) return null;
  if (lastDay && Date.parse(toDay) - Date.parse(lastDay) >= 2 * DAY_MS) return 'silent';
  const recent = full.slice(-7);
  const prior = full.slice(0, -7);
  const avg = (list: number[]): number => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
  const r = avg(recent);
  const p = avg(prior);
  if (!p) return null;
  return r < p * 0.5 ? 'drop' : r > p * 2 ? 'spike' : 'stable';
};

const stack = (rows: ILogTypeRow[], groupOf: (r: ILogTypeRow) => string, from: number, value: (p: { events: number; bytes: number }) => number) => {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(groupOf(r), (totals.get(groupOf(r)) ?? 0) + r.daily.slice(from).reduce((s, p) => s + value(p), 0));
  const top = [...totals.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP)
    .map(([k]) => k);
  const length = rows[0]?.daily.slice(from).length ?? 0;
  const series = new Map<string, number[]>();
  for (const key of [...top, 'Other']) series.set(key, Array.from({ length }, () => 0));
  for (const r of rows) {
    const data = series.get(top.includes(groupOf(r)) ? groupOf(r) : 'Other')!;
    r.daily.slice(from).forEach((p, i) => (data[i] += value(p)));
  }
  return [...series.entries()]
    .filter(([key, data]) => key !== 'Other' || data.some((v) => v > 0))
    .map(([key, data], i) => ({ key, data, color: key === 'Other' ? OTHER : SERIES[i] }));
};

export default function LogIngestionTab(props: { query: string; onSettings: (() => void) | null }): ReactElement {
  const { t, locale } = useI18n();
  const [groupBy, setGroupBy] = useState<'logType' | 'client'>('logType');
  const { data, isLoading } = useTiData<IIngestionData>(`/api/soc-metrics/log-ingestion?${props.query}`);

  const view = useMemo(() => {
    if (!data) return null;
    const days = daysBetween(data.fromDay, data.toDay);
    const index = new Map(days.map((d, i) => [d, i]));
    const groups = new Map<string, ILogTypeRow>();
    for (const r of data.rows) {
      const id = `${r.customerId}:${r.logType}`;
      let g = groups.get(id);
      if (!g) {
        g = {
          id,
          customerId: r.customerId,
          customerName: r.customerName,
          logType: r.logType,
          events: 0,
          bytes: 0,
          logs: 0,
          failed: 0,
          drops: 0,
          daily: days.map(() => ({ events: 0, bytes: 0 })),
          lastDay: null,
          eventsPerDay: 0,
          bytesPerDay: 0,
          failedPct: null,
          trend: null
        };
        groups.set(id, g);
      }
      g.events += r.events;
      g.bytes += r.bytes;
      g.logs += r.logs;
      g.failed += r.failed;
      g.drops += r.drops;
      const i = index.get(r.day);
      if (i !== undefined) {
        g.daily[i].events += r.events;
        g.daily[i].bytes += r.bytes;
      }
      if ((r.logs || r.events || r.bytes) && (!g.lastDay || r.day > g.lastDay)) g.lastDay = r.day;
    }
    // Days from the first day with data, so a client added mid-period is not diluted.
    const withData = new Set(data.rows.map((r) => r.day));
    const firstIndex = Math.max(0, days.findIndex((d) => withData.has(d)));
    const spanDays = Math.max(1, days.length - firstIndex);
    const rows = [...groups.values()].map((g) => ({
      ...g,
      eventsPerDay: g.events / spanDays,
      bytesPerDay: g.bytes / spanDays,
      failedPct: g.logs ? (g.failed / g.logs) * 100 : null,
      trend: trendOf(
        g.daily.map((p) => p.events || p.bytes),
        g.lastDay,
        data.toDay
      )
    }));
    const logs = rows.reduce((s, r) => s + r.logs, 0);
    const failed = rows.reduce((s, r) => s + r.failed, 0);
    return {
      days,
      firstIndex,
      spanDays,
      rows: rows.sort((a, b) => b.bytes - a.bytes || b.events - a.events),
      eventsPerDay: rows.reduce((s, r) => s + r.eventsPerDay, 0),
      bytesPerDay: rows.reduce((s, r) => s + r.bytesPerDay, 0),
      failed,
      failedPct: logs ? (failed / logs) * 100 : null,
      drops: rows.reduce((s, r) => s + r.drops, 0),
      silent: rows.filter((r) => r.trend === 'silent').length,
      dropped: rows.filter((r) => r.trend === 'drop').length
    };
  }, [data]);

  if (isLoading && !data) return <LinearProgress />;
  if (!data || !view) return <></>;

  const syncLine = data.sync ? (
    <Alert severity={data.sync.ok ? 'info' : 'error'}>
      {t('Last sync {time}', { time: new Date(data.sync.at).toLocaleString(locale) })}: {data.sync.message}
    </Alert>
  ) : null;

  if (!data.enabled && !data.rows.length) {
    return (
      <Alert
        severity="info"
        action={
          props.onSettings ? (
            <Button color="inherit" size="small" onClick={props.onSettings}>
              {t('Settings')}
            </Button>
          ) : null
        }
      >
        {t(
          'Log ingestion is read on each sync from the SecOps ingestion metrics, with the Chronicle service account key of each client (Manage > Customer). Turn on "Google SecOps (service account)" in SOC Metrics > Settings.'
        )}
      </Alert>
    );
  }
  if (!data.rows.length) {
    return (
      <Box className="space-y-2">
        <Alert severity="info">{t('No log ingestion stored for this period and client yet. It is read on the next sync.')}</Alert>
        {syncLine}
      </Box>
    );
  }

  const multiClient = new Set(view.rows.map((r) => r.customerId)).size > 1;
  const group = multiClient ? groupBy : 'logType';
  const groupOf = (r: ILogTypeRow): string => (group === 'client' ? r.customerName : r.logType);
  const from = Math.max(view.firstIndex, view.days.length - CHART_DAYS);
  const labels = view.days.slice(from).map((d) => d.slice(5));
  const eventSeries = stack(view.rows, groupOf, from, (p) => p.events);
  const bytesSeries = stack(view.rows, groupOf, from, (p) => p.bytes / GB);
  const share = (r: ILogTypeRow): number => (view.bytesPerDay ? (r.bytesPerDay / view.bytesPerDay) * 100 : view.eventsPerDay ? (r.eventsPerDay / view.eventsPerDay) * 100 : 0);

  const columns: GridColDef<ILogTypeRow>[] = [
    {
      field: 'logType',
      headerName: 'Log type',
      flex: 1,
      minWidth: 200,
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) => (
        <Box className="py-2">
          <Box className="font-mono text-sm font-semibold">{p.row.logType}</Box>
          {multiClient ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {p.row.customerName}
            </Box>
          ) : null}
        </Box>
      )
    },
    {
      field: 'eventsPerDay',
      headerName: 'Events / day',
      width: 190,
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) => (
        <Box className="flex items-center gap-2 py-2">
          <Sparkline values={p.row.daily.slice(from).map((d) => d.events)} width={70} height={24} color={SERIES[0]} />
          <span className="tabular-nums">{fmtCount(Math.round(p.row.eventsPerDay))}</span>
        </Box>
      )
    },
    {
      field: 'bytesPerDay',
      headerName: 'GB / day',
      width: 190,
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) => (
        <Box className="flex items-center gap-2 py-2">
          <Sparkline values={p.row.daily.slice(from).map((d) => d.bytes)} width={70} height={24} color={SERIES[1]} />
          <span className="tabular-nums">{fmtBytes(p.row.bytesPerDay)}</span>
        </Box>
      )
    },
    {
      field: 'share',
      headerName: 'Share',
      width: 90,
      valueGetter: (_v, row) => share(row),
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) => `${Number(p.value).toFixed(1)}%`
    },
    {
      field: 'failedPct',
      headerName: 'Ingestion errors',
      width: 150,
      valueGetter: (_v, row) => row.failedPct ?? -1,
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) =>
        p.row.failedPct != null ? (
          <Box className="tabular-nums" sx={{ color: p.row.failedPct >= 1 ? 'warning.main' : undefined }}>
            {p.row.failedPct.toFixed(2)}% · {fmtCount(p.row.failed)}
          </Box>
        ) : (
          '-'
        )
    },
    {
      field: 'drops',
      headerName: 'Drops',
      width: 100,
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) => <span className="tabular-nums">{fmtCount(p.row.drops)}</span>
    },
    {
      field: 'lastDay',
      headerName: 'Last data',
      width: 120,
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) => p.row.lastDay ?? '-'
    },
    {
      field: 'trend',
      headerName: 'Trend 7d',
      width: 110,
      renderCell: (p: GridRenderCellParams<ILogTypeRow>) =>
        p.row.trend ? (
          <Chip size="small" variant="outlined" color={p.row.trend === 'stable' ? 'default' : p.row.trend === 'spike' ? 'info' : 'error'} label={t(TREND_TEXT[p.row.trend])} />
        ) : (
          '-'
        )
    }
  ];

  const chart = (series: ReturnType<typeof stack>, unit: 'events' | 'gb'): ReactElement =>
    series.length ? (
      <>
        <BarChart
          height={260}
          xAxis={[{ scaleType: 'band', data: labels }]}
          yAxis={[{ tickNumber: 5, valueFormatter: (v: number): string => (unit === 'gb' ? `${Number(v.toFixed(2))}` : fmtCount(v)) }]}
          series={series.map((s) => ({
            data: s.data,
            label: s.key === 'Other' ? t('Other') : s.key,
            color: s.color,
            stack: 'total',
            valueFormatter: (v: number | null): string => (v == null ? '-' : unit === 'gb' ? fmtBytes(v * GB) : fmtCount(v))
          }))}
          hideLegend
          margin={{ left: 0, right: 10 }}
        />
        <Legend items={series.map((s) => ({ label: s.key, color: s.color }))} />
      </>
    ) : (
      <Empty text="No data in this period." />
    );

  return (
    <Box className="space-y-3">
      <Box className="flex flex-wrap items-center gap-2 text-xs" sx={{ color: 'text.secondary' }}>
        <span>
          {t('SecOps ingestion metrics, read with each client’s service account on every sync · WIB days {from} – {to} · today is still filling up', {
            from: view.days[view.firstIndex],
            to: data.toDay
          })}
        </span>
        <Box className="flex-1" />
        {multiClient ? (
          <ToggleButtonGroup size="small" exclusive value={group} onChange={(_e, v: 'logType' | 'client' | null): void => (v ? setGroupBy(v) : undefined)}>
            <ToggleButton value="logType" sx={{ textTransform: 'none', py: 0.25 }}>
              {t('By log type')}
            </ToggleButton>
            <ToggleButton value="client" sx={{ textTransform: 'none', py: 0.25 }}>
              {t('By client')}
            </ToggleButton>
          </ToggleButtonGroup>
        ) : null}
      </Box>
      {data.sync && !data.sync.ok ? syncLine : null}
      <Box className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Events / day" value={fmtCount(Math.round(view.eventsPerDay))} hint={t('average over {days} day(s)', { days: view.spanDays })} />
        <Kpi label="GB / day" value={fmtBytes(view.bytesPerDay)} hint={t('average over {days} day(s)', { days: view.spanDays })} />
        <Kpi label="Log types" value={view.rows.length} />
        <Kpi
          label="Ingestion errors"
          value={view.failedPct != null ? `${view.failedPct.toFixed(2)}%` : '-'}
          hint={t('{count} logs failed parsing or validation', { count: fmtCount(view.failed) })}
          color={view.failedPct == null ? undefined : view.failedPct >= 1 ? WARN : GOOD}
        />
        <Kpi label="Drops" value={fmtCount(view.drops)} color={view.drops ? WARN : GOOD} />
        <Kpi
          label="Silent log types"
          value={view.silent}
          hint={t('{count} with a 7-day drop', { count: view.dropped })}
          color={view.silent ? BAD : view.dropped ? WARN : GOOD}
        />
      </Box>
      <Box className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel title="Events per day" subtitle={t('Top {count} plus Other, stacked', { count: TOP })}>
          {chart(eventSeries, 'events')}
        </Panel>
        <Panel title="GB per day" subtitle={t('Top {count} plus Other, stacked', { count: TOP })}>
          {chart(bytesSeries, 'gb')}
        </Panel>
      </Box>
      {view.days.length - view.firstIndex > CHART_DAYS ? (
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {t('The charts show the last {days} days of the period; the table covers all of it.', { days: CHART_DAYS })}
        </Box>
      ) : null}
      <CustomTable columns={columns} data={view.rows} />
    </Box>
  );
}
