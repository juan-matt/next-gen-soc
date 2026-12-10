'use client';

import CustomTable from '@/components/custom/CustomTable';
import { BAD, Empty, GOOD, Kpi, Legend, Panel, SectionTitle, StackBar, VERDICT_COLORS, WARN } from '@/components/soc-metrics/soc-ui';
import { useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { fmtCount } from '@/utils/log-health-core';
import { Alert, Box, Button, Chip, LinearProgress } from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { ReactElement } from 'react';

interface IRuleRow {
  name: string;
  kind: string;
  ruleSet: string;
  logTypes: string;
  severity: string;
  riskScore: number | null;
  detections: number;
  alerts: number;
  clients: number;
}

interface ISetRow {
  name: string;
  rules: number;
  fired: number;
  detections: number;
}

interface IRuleHealthData {
  enabled: boolean;
  sync: { at: string; ok: boolean; message: string; count: number } | null;
  fromDay: string;
  toDay: string;
  catalogKnown: boolean;
  totals: { rules: number; fired: number; silent: number; custom: number; curated: number; detections: number; alerts: number | null };
  verdicts: { incidents: number; truePositive: number; falsePositive: number; benign: number; withVerdict: number };
  noisiest: IRuleRow[];
  curatedSets: ISetRow[];
  customSets: ISetRow[];
  detail: IRuleRow[];
  silentRules: { name: string; kind: string; ruleSet: string; severity: string; client: string }[];
  tactics: { name: string; rules: number; fired: number; detections: number; alerts: number }[];
}

// Fixed categorical order (validated palette): custom first, curated second.
const KIND_COLOR: Record<string, string> = { custom: '#257de0', curated: '#f47230' };
const COVERAGE = '#00b894';
const SEVERITY_COLOR: Record<string, 'error' | 'warning' | 'info' | 'default'> = { Critical: 'error', High: 'error', Medium: 'warning', Low: 'info' };

function KindChip(props: { kind: string }): ReactElement {
  const { t } = useI18n();
  return (
    <Chip
      size="small"
      variant="outlined"
      label={t(props.kind === 'curated' ? 'Curated' : 'Custom')}
      sx={{ height: 20, fontSize: 11, borderColor: KIND_COLOR[props.kind], color: KIND_COLOR[props.kind] }}
    />
  );
}

function SetList(props: { rows: ISetRow[]; color: string; empty: string }): ReactElement {
  const { t } = useI18n();
  const max = Math.max(1, ...props.rows.map((r) => r.detections));
  if (!props.rows.length) return <Empty text={props.empty} />;
  return (
    <Box className="space-y-2">
      {props.rows.map((s) => (
        <Box key={s.name}>
          <Box className="flex justify-between gap-2 text-sm">
            <span className="truncate" title={s.name}>
              {s.name}
            </span>
            <span className="tabular-nums">{fmtCount(s.detections)}</span>
          </Box>
          <StackBar max={max} parts={[{ value: s.detections, color: props.color, label: t('Detections') }]} />
          <Box className="text-[11px]" sx={{ color: 'text.secondary' }}>
            {t('{fired} of {rules} rule(s) fired', { fired: s.fired, rules: s.rules })}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

export default function RuleHealthTab(props: { query: string; onSettings: (() => void) | null }): ReactElement {
  const { t, locale } = useI18n();
  const { data, isLoading } = useTiData<IRuleHealthData>(`/api/soc-metrics/rule-health?${props.query}`);

  if (isLoading && !data) return <LinearProgress />;
  if (!data) return <></>;

  const syncLine = data.sync ? (
    <Alert severity={data.sync.ok ? 'info' : 'error'}>
      {t('Last sync {time}', { time: new Date(data.sync.at).toLocaleString(locale) })}: {data.sync.message}
    </Alert>
  ) : null;

  if (!data.enabled && !data.detail.length && !data.catalogKnown) {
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
          'Rule health is read on each sync from Google SecOps (read-only) with the Chronicle service account key of each client (Manage > Customer): the custom and curated rules, and the detections per rule. Turn on "Google SecOps (service account): rule health" in SOC Metrics > Settings.'
        )}
      </Alert>
    );
  }
  if (!data.detail.length && !data.catalogKnown) {
    return (
      <Box className="space-y-2">
        <Alert severity="info">{t('No rule detections stored for this period and client yet. They are read on the next sync.')}</Alert>
        {syncLine}
      </Box>
    );
  }

  const { totals, verdicts } = data;
  const firedPct = totals.rules ? Math.round((totals.fired / totals.rules) * 100) : null;
  const noisyMax = Math.max(1, ...data.noisiest.map((r) => r.detections));
  const tacticRuleMax = Math.max(1, ...data.tactics.map((x) => x.rules));
  const tacticDetMax = Math.max(1, ...data.tactics.map((x) => x.detections));
  const verdictHint = verdicts.withVerdict
    ? t('{count} of {total} incident(s) have a verdict', { count: verdicts.withVerdict, total: verdicts.incidents })
    : t('No verdict on the incidents yet');

  const severityCell = (value: string): ReactElement | string =>
    value ? <Chip size="small" variant="outlined" color={SEVERITY_COLOR[value] ?? 'default'} label={t(value)} sx={{ height: 20, fontSize: 11 }} /> : '-';

  const detailColumns: GridColDef<IRuleRow & { id: string }>[] = [
    {
      field: 'name',
      headerName: 'Rule name',
      flex: 1,
      minWidth: 260,
      renderCell: (p: GridRenderCellParams<IRuleRow & { id: string }>) => (
        <Box className="py-2">
          <Box className="flex items-center gap-2">
            <KindChip kind={p.row.kind} />
            <span className="font-semibold">{p.row.name}</span>
          </Box>
          {p.row.ruleSet ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {p.row.ruleSet}
            </Box>
          ) : null}
        </Box>
      )
    },
    { field: 'logTypes', headerName: 'Log type', width: 200, renderCell: (p) => <span className="font-mono text-xs">{p.row.logTypes || '-'}</span> },
    { field: 'severity', headerName: 'Severity', width: 120, renderCell: (p) => severityCell(p.row.severity) },
    { field: 'riskScore', headerName: 'Risk score', width: 110, valueGetter: (_v, row) => row.riskScore ?? -1, renderCell: (p) => (p.row.riskScore ?? '-') as string },
    { field: 'detections', headerName: 'Total detections', width: 150, renderCell: (p) => <span className="font-semibold tabular-nums">{fmtCount(p.row.detections)}</span> },
    { field: 'alerts', headerName: 'Alerts', width: 100, renderCell: (p) => <span className="tabular-nums">{totals.alerts === null ? '-' : fmtCount(p.row.alerts)}</span> }
  ];
  const silentColumns: GridColDef<IRuleHealthData['silentRules'][number] & { id: string }>[] = [
    {
      field: 'name',
      headerName: 'Rule name',
      flex: 1,
      minWidth: 260,
      renderCell: (p) => (
        <Box className="flex items-center gap-2">
          <KindChip kind={p.row.kind} />
          <span>{p.row.name}</span>
        </Box>
      )
    },
    { field: 'ruleSet', headerName: 'Rule set / use case', width: 240, renderCell: (p) => p.row.ruleSet || '-' },
    { field: 'severity', headerName: 'Severity', width: 120, renderCell: (p) => severityCell(p.row.severity) },
    { field: 'client', headerName: 'Client', width: 180 }
  ];

  return (
    <Box className="space-y-3">
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {t('Google SecOps rules and detections, read-only with each client’s service account on every sync · WIB days {from} – {to}', {
          from: data.fromDay,
          to: data.toDay
        })}
      </Box>
      {data.sync && !data.sync.ok ? syncLine : null}

      <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi
          label="Total rules"
          value={fmtCount(totals.rules)}
          hint={t('{custom} custom · {curated} curated', { custom: totals.custom, curated: totals.curated })}
          tooltip="Live custom rules and the curated rules of enabled rule sets, plus any other rule that fired in the period."
        />
        <Kpi label="Rules that fired" value={fmtCount(totals.fired)} hint={firedPct !== null ? t('{pct}% of the rules', { pct: firedPct }) : undefined} color={GOOD} />
        <Kpi
          label="Silent rules"
          value={fmtCount(totals.silent)}
          hint={t('Active, no detection in the period')}
          color={totals.silent ? WARN : GOOD}
          tooltip="A silent rule can be fine (nothing happened) or broken (missing logs, wrong field). Check the log types it needs."
        />
        <Kpi label="Total detections" value={fmtCount(totals.detections)} />
      </Box>

      <SectionTitle title="Alert outcome" subtitle="Alerts from SecOps; verdicts from the SOC Metrics incidents (Jira, SecOps cases, API) in the same period." />
      <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi
          label="Total alerts"
          value={totals.alerts === null ? '-' : fmtCount(totals.alerts)}
          hint={totals.alerts === null ? t('SecOps did not return the alert state') : t('Detections in the alerting state')}
        />
        <Kpi label="False positive" value={verdicts.withVerdict ? fmtCount(verdicts.falsePositive) : '-'} hint={verdictHint} color={VERDICT_COLORS.fp} />
        <Kpi label="Benign" value={verdicts.withVerdict ? fmtCount(verdicts.benign) : '-'} hint={verdictHint} color={VERDICT_COLORS.benign} />
        <Kpi label="True positive" value={verdicts.withVerdict ? fmtCount(verdicts.truePositive) : '-'} hint={verdictHint} color={VERDICT_COLORS.tp} />
      </Box>

      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, 1fr)' } }}>
        <Panel title="Top 10 noisiest rules" subtitle="Triggered rules with the most detections, custom and curated">
          {data.noisiest.length ? (
            <Box className="space-y-2">
              <Legend
                items={[
                  { label: 'Custom', color: KIND_COLOR.custom },
                  { label: 'Curated', color: KIND_COLOR.curated }
                ]}
              />
              {data.noisiest.map((r) => (
                <Box key={`${r.kind}|${r.name}`}>
                  <Box className="flex justify-between gap-2 text-sm">
                    <span className="truncate" title={r.name}>
                      {r.name}
                    </span>
                    <span className="tabular-nums">{fmtCount(r.detections)}</span>
                  </Box>
                  <StackBar max={noisyMax} parts={[{ value: r.detections, color: KIND_COLOR[r.kind] ?? KIND_COLOR.custom, label: t('Detections') }]} />
                </Box>
              ))}
            </Box>
          ) : (
            <Empty text="No rule fired in this period." />
          )}
        </Panel>
        <Panel title="Top 10 active curated rule sets" subtitle="Google curated detections, by detections">
          <SetList rows={data.curatedSets} color={KIND_COLOR.curated} empty="No curated rule set fired in this period." />
        </Panel>
        <Panel title="Top 10 active custom rule sets" subtitle="Custom rules grouped by their AgenticSOC use case category">
          <SetList rows={data.customSets} color={KIND_COLOR.custom} empty="No custom rule fired in this period." />
        </Panel>
      </Box>

      <Panel title="Alert volume vs detection coverage by ATT&CK tactic" subtitle="Coverage: active rules mapped to the tactic. Volume: their detections in the period. Two scales, shown side by side.">
        {data.tactics.length ? (
          <Box className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left" style={{ opacity: 0.7 }}>
                  <th className="py-1 font-medium">{t('Tactic')}</th>
                  <th className="py-1 font-medium" style={{ width: '30%' }}>
                    {t('Coverage (active rules)')}
                  </th>
                  <th className="py-1 text-right font-medium">{t('Fired')}</th>
                  <th className="py-1 font-medium" style={{ width: '30%' }}>
                    {t('Volume (detections)')}
                  </th>
                  <th className="py-1 text-right font-medium">{t('Alerts')}</th>
                </tr>
              </thead>
              <tbody>
                {data.tactics.map((x) => (
                  <tr key={x.name} className="border-t" style={{ borderColor: 'rgba(128,128,128,0.2)' }}>
                    <td className="py-1.5 pr-2">{t(x.name)}</td>
                    <td className="py-1.5 pr-3">
                      <Box className="flex items-center gap-2">
                        <Box className="flex-1">
                          <StackBar max={tacticRuleMax} parts={[{ value: x.rules, color: COVERAGE, label: t('Active rules') }]} />
                        </Box>
                        <span className="w-10 text-right tabular-nums">{x.rules}</span>
                      </Box>
                    </td>
                    <td className="py-1.5 text-right tabular-nums" style={{ color: x.rules && !x.fired ? BAD : undefined }}>
                      {x.fired}
                    </td>
                    <td className="py-1.5 pl-3">
                      <Box className="flex items-center gap-2">
                        <Box className="flex-1">
                          <StackBar max={tacticDetMax} parts={[{ value: x.detections, color: KIND_COLOR.custom, label: t('Detections') }]} />
                        </Box>
                        <span className="w-14 text-right tabular-nums">{fmtCount(x.detections)}</span>
                      </Box>
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{totals.alerts === null ? '-' : fmtCount(x.alerts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Box className="mt-2 text-xs" sx={{ color: 'text.secondary' }}>
              {t(
                'Tactics come from the rule meta (tactic / mitre_attack_tactic), the AgenticSOC use case the rule is linked to, or the curated rule. "No tactic": rules with none of these.'
              )}
            </Box>
          </Box>
        ) : (
          <Empty text="No rules with a tactic yet." />
        )}
      </Panel>

      <SectionTitle title="Detection detail" subtitle="Every rule that fired in the period, most detections first." />
      <CustomTable columns={detailColumns} data={data.detail.map((r) => ({ ...r, id: `${r.kind}|${r.name}` }))} />

      {data.silentRules.length ? (
        <>
          <SectionTitle title="Silent rules" subtitle="Active rules without a detection in the period." />
          <CustomTable columns={silentColumns} data={data.silentRules.map((r, i) => ({ ...r, id: `${i}|${r.name}` }))} />
        </>
      ) : null}
      {data.sync?.ok ? syncLine : null}
    </Box>
  );
}
