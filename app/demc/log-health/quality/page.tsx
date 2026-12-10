'use client';

import CustomTable from '@/components/custom/CustomTable';
import {
  ClientSelect,
  LogHealthBreadcrumbs,
  SettingsDialog,
  Sparkline,
  StatTile,
  useLogHealthClient
} from '@/components/log-health/LogHealthShared';
import useSession from '@/contexts/ContextSession';
import {
  ACCESS_LABEL,
  BYTES_SOURCE_TEXT,
  ILogHealthClient,
  ILogHealthResult,
  ILogHealthRun,
  ILogHealthRunDetail,
  ILogProfile,
  scoreTone,
  TREND_LABEL
} from '@/hooks/useLogHealth';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import {
  CATEGORY_LABEL,
  DEFAULT_SCORING,
  fmtBytes,
  fmtCount,
  fmtDuration,
  IProfileField,
  LOG_CATEGORIES
} from '@/utils/log-health-core';
import {
  Add as AddIcon,
  AutoAwesome as AiIcon,
  Delete as DeleteIcon,
  PlayArrow as RunIcon,
  Settings as SettingsIcon,
  Tune as ProfileIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Link as MuiLink,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup
} from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import Link from 'next/link';
import { ReactElement, useEffect, useState } from 'react';

const SEVERITY_COLOR = { high: 'error', medium: 'warning', low: 'info' } as const;

function ScoreChip(props: { score: number; bands?: { good: number; poor: number } }): ReactElement {
  const { t } = useI18n();
  const tone = scoreTone(props.score, props.bands);
  return <Chip size="small" color={tone.color} variant="outlined" label={`${props.score} · ${t(tone.label)}`} sx={{ fontWeight: 600 }} />;
}

// Expected fields of one log type, editable.
function ProfileDialog(props: { logType: string | null; canManage: boolean; onClose: () => void }): ReactElement {
  const { t } = useI18n();
  const { run, isAction } = useTiAction();
  const { data, mutate } = useTiData<ILogProfile>(props.logType ? `/api/log-quality/profiles?logType=${encodeURIComponent(props.logType)}` : null);
  const [form, setForm] = useState<ILogProfile | null>(null);
  const [newField, setNewField] = useState('');
  useEffect((): void => {
    if (data) setForm({ ...data, fields: data.fields.map((f) => ({ ...f })) });
  }, [data]);
  if (!props.logType) return <></>;
  const setField = (index: number, patch: Partial<IProfileField>): void =>
    setForm(form ? { ...form, fields: form.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) } : form);
  const save = async (): Promise<void> => {
    if (!form) return;
    const response = await run('put', '/api/log-quality/profiles', form);
    if (response.isSuccess) await mutate();
  };
  const reset = async (): Promise<void> => {
    const response = await run('delete', `/api/log-quality/profiles?logType=${encodeURIComponent(props.logType!)}`);
    if (response.isSuccess) await mutate();
  };
  return (
    <Dialog open={!!props.logType} onClose={props.onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {t('Expected fields')} · <span className="font-mono">{props.logType}</span>
      </DialogTitle>
      <DialogContent className="space-y-3">
        {!form ? (
          <LinearProgress />
        ) : (
          <>
            <Alert severity="info">
              {t(
                'Use the UDM mapping of the Google SecOps parser documentation when this log type has a default parser. Custom parsers (e.g. HUAWEI_FIREWALL) use a category baseline: adjust it to what your parser fills. Fields that detection rules read are always checked as required.'
              )}{' '}
              <MuiLink href="https://docs.cloud.google.com/chronicle/docs/ingestion/parser-list/supported-default-parsers" target="_blank" rel="noreferrer">
                {t('Supported log types and default parsers')}
              </MuiLink>
            </Alert>
            <Box className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
              <TextField select size="small" label={t('Category')} value={form.category} disabled={!props.canManage} onChange={(e): void => setForm({ ...form, category: e.target.value })}>
                {LOG_CATEGORIES.map((c) => (
                  <MenuItem key={c} value={c}>
                    {t(CATEGORY_LABEL[c])}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select size="small" label={t('Source')} value={form.source} disabled={!props.canManage} onChange={(e): void => setForm({ ...form, source: e.target.value })}>
                <MenuItem value="google-doc">{t('Google parser documentation')}</MenuItem>
                <MenuItem value="baseline">{t('Category baseline')}</MenuItem>
                <MenuItem value="custom">{t('Custom (our parser)')}</MenuItem>
              </TextField>
              <TextField size="small" label={t('Documentation link')} value={form.docUrl ?? ''} disabled={!props.canManage} onChange={(e): void => setForm({ ...form, docUrl: e.target.value })} />
            </Box>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('UDM field')}</TableCell>
                  <TableCell>{t('Required')}</TableCell>
                  <TableCell>{t('Note')}</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {form.fields.map((field, index) => (
                  <TableRow key={`${field.path}-${index}`}>
                    <TableCell className="font-mono text-xs">{field.path}</TableCell>
                    <TableCell>
                      <Checkbox size="small" checked={field.required} disabled={!props.canManage} onChange={(e): void => setField(index, { required: e.target.checked })} />
                    </TableCell>
                    <TableCell>
                      <TextField size="small" variant="standard" value={field.note ?? ''} disabled={!props.canManage} onChange={(e): void => setField(index, { note: e.target.value })} />
                    </TableCell>
                    <TableCell align="right">
                      {props.canManage ? (
                        <IconButton size="small" aria-label={t('Remove')} onClick={(): void => setForm({ ...form, fields: form.fields.filter((_, i) => i !== index) })}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {props.canManage ? (
              <Box className="flex gap-2">
                <TextField size="small" label={t('Add UDM field')} placeholder="principal.user.userid" value={newField} onChange={(e): void => setNewField(e.target.value.trim())} sx={{ flex: 1 }} />
                <Button
                  startIcon={<AddIcon />}
                  disabled={!/^[a-z_][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(newField)}
                  onClick={(): void => {
                    setForm({ ...form, fields: [...form.fields, { path: newField, required: true }] });
                    setNewField('');
                  }}
                >
                  {t('Add')}
                </Button>
              </Box>
            ) : null}
            <TextField fullWidth multiline minRows={2} size="small" label={t('Notes')} value={form.notes ?? ''} disabled={!props.canManage} onChange={(e): void => setForm({ ...form, notes: e.target.value })} />
          </>
        )}
      </DialogContent>
      <DialogActions>
        {props.canManage && data?.saved ? (
          <Button color="inherit" onClick={reset} disabled={isAction}>
            {t('Use category baseline')}
          </Button>
        ) : null}
        <Box className="flex-1" />
        <Button onClick={props.onClose}>{t('Close')}</Button>
        {props.canManage ? (
          <Button variant="contained" color="secondary" loading={isAction} onClick={save}>
            {t('Save')}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}

function ResultDialog(props: {
  result: ILogHealthResult | null;
  maxDelay: number;
  scoring: { bands: { good: number; poor: number }; fields: { okRate: number; highBelow: number } };
  onClose: () => void;
  onProfile: (logType: string) => void;
}): ReactElement {
  const { t, locale } = useI18n();
  const [metric, setMetric] = useState<'events' | 'bytes'>('events');
  const r = props.result;
  if (!r) return <></>;
  const hasDailyBytes = r.daily.some((p) => p.bytes != null);
  const shown = hasDailyBytes ? metric : 'events';
  const GB = 1024 ** 3;
  const failedPct = r.ingestion?.logs ? (r.ingestion.failed / r.ingestion.logs) * 100 : null;
  const late = r.lateEvents != null && r.events ? (r.lateEvents / r.events) * 100 : null;
  const generic = r.genericEvents != null && r.events ? (r.genericEvents / r.events) * 100 : null;
  return (
    <Dialog open onClose={props.onClose} maxWidth="lg" fullWidth>
      <DialogTitle className="flex flex-wrap items-center gap-2">
        <span className="font-mono">{r.logType}</span>
        <ScoreChip score={r.score} bands={props.scoring.bands} />
      </DialogTitle>
      <DialogContent className="space-y-4">
        <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Events" value={fmtCount(r.events)} hint={r.bytes != null ? fmtBytes(r.bytes) : t('Volume in GB needs SecOps ingestion metrics or Cloud Monitoring')} />
          <StatTile label="Last event" value={r.lastEventAt ? new Date(r.lastEventAt).toLocaleString(locale) : '-'} />
          <StatTile
            label="Ingestion delay"
            value={r.avgDelaySec != null ? fmtDuration(r.avgDelaySec) : '-'}
            hint={`${t('max')} ${r.maxDelaySec != null ? fmtDuration(r.maxDelaySec) : '-'} · ${late != null ? `${late.toFixed(1)}% > ${props.maxDelay} min` : ''}`}
          />
          <StatTile label="Not parsed (GENERIC_EVENT)" value={generic != null ? `${generic.toFixed(1)}%` : '-'} />
        </Box>
        <Paper variant="outlined" className="p-3">
          <Box className="mb-1 flex flex-wrap items-center gap-2">
            <Box className="text-sm font-semibold">{shown === 'bytes' ? t('GB per day') : t('Events per day')}</Box>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {t('WIB days')}
              {shown === 'bytes' && hasDailyBytes
                ? ` · ${t('average')} ${fmtBytes(r.daily.reduce((sum, p) => sum + (p.bytes ?? 0), 0) / Math.max(1, r.daily.length))} / ${t('day')}`
                : ` · ${t('average')} ${fmtCount(Math.round(r.events / Math.max(1, r.daily.length)))} / ${t('day')}`}
            </Box>
            <Box className="flex-1" />
            <ToggleButtonGroup size="small" exclusive value={shown} onChange={(_e, v: 'events' | 'bytes' | null): void => (v ? setMetric(v) : undefined)}>
              <ToggleButton value="events" sx={{ textTransform: 'none', py: 0.25 }}>
                {t('Events / day')}
              </ToggleButton>
              <ToggleButton
                value="bytes"
                disabled={!hasDailyBytes}
                title={hasDailyBytes ? undefined : t('Volume in GB needs SecOps ingestion metrics or Cloud Monitoring')}
                sx={{ textTransform: 'none', py: 0.25 }}
              >
                {t('GB / day')}
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
          {shown === 'bytes' ? (
            <BarChart
              height={200}
              xAxis={[{ scaleType: 'band', data: r.daily.map((p) => p.day.slice(5)) }]}
              yAxis={[{ tickNumber: 4, valueFormatter: (v: number): string => `${Number(v.toFixed(2))}` }]}
              series={[
                {
                  data: r.daily.map((p) => (p.bytes != null ? p.bytes / GB : null)),
                  label: 'GB',
                  color: 'var(--mui-palette-secondary-main)',
                  valueFormatter: (v: number | null): string => (v == null ? '-' : fmtBytes(v * GB))
                }
              ]}
              borderRadius={4}
              hideLegend
              margin={{ left: 0, right: 10 }}
            />
          ) : (
            <BarChart
              height={200}
              xAxis={[{ scaleType: 'band', data: r.daily.map((p) => p.day.slice(5)) }]}
              yAxis={[{ tickNumber: 4 }]}
              series={[{ data: r.daily.map((p) => p.events), label: t('Events'), color: 'var(--mui-palette-primary-main)' }]}
              borderRadius={4}
              hideLegend
              margin={{ left: 0, right: 10 }}
            />
          )}
          {failedPct != null ? (
            <Box className="mt-1 text-xs" sx={{ color: failedPct >= 1 ? 'warning.main' : 'text.secondary' }}>
              {t('Ingestion errors in SecOps: {failed} of {logs} logs ({pct}%) · drops {drops}', {
                failed: fmtCount(r.ingestion!.failed),
                logs: fmtCount(r.ingestion!.logs),
                pct: failedPct.toFixed(2),
                drops: fmtCount(r.ingestion!.drops)
              })}
            </Box>
          ) : null}
        </Paper>
        {r.issues.length ? (
          <Box className="space-y-1">
            {r.issues.map((issue, i) => (
              <Alert key={i} severity={issue.severity === 'high' ? 'error' : issue.severity === 'medium' ? 'warning' : 'info'}>
                {issue.text}
              </Alert>
            ))}
          </Box>
        ) : (
          <Alert severity="success">{t('No problems found.')}</Alert>
        )}
        <Box className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Paper variant="outlined" className="p-3">
            <Box className="mb-2 flex items-center justify-between">
              <Box className="text-sm font-semibold">{t('Field coverage (last 7 days)')}</Box>
              <Button size="small" startIcon={<ProfileIcon />} onClick={(): void => props.onProfile(r.logType)}>
                {t('Expected fields')}
              </Button>
            </Box>
            {r.fieldFill.length ? (
              <Table size="small">
                <TableBody>
                  {r.fieldFill.map((f) => (
                    <TableRow key={f.path}>
                      <TableCell className="font-mono text-xs">
                        {f.path}
                        {f.source === 'rule' ? (
                          <Box component="span" className="ml-1 text-[10px]" sx={{ color: 'text.secondary' }}>
                            ({t('rule')})
                          </Box>
                        ) : null}
                      </TableCell>
                      <TableCell>{f.required ? t('Required') : t('Optional')}</TableCell>
                      <TableCell align="right" className="w-40">
                        <Box className="flex items-center gap-2">
                          <LinearProgress
                            variant="determinate"
                            value={f.rate}
                            color={!f.required || f.rate >= props.scoring.fields.okRate ? 'primary' : f.rate >= props.scoring.fields.highBelow ? 'warning' : 'error'}
                            sx={{ flex: 1, height: 6, borderRadius: 3 }}
                          />
                          <span className="w-10 text-right tabular-nums">{Math.round(f.rate)}%</span>
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {t('Not measured in this analysis.')}
              </Box>
            )}
          </Paper>
          <Paper variant="outlined" className="p-3">
            <Box className="mb-2 text-sm font-semibold">
              {t('Detection rules that read this log type')} ({r.rulesUsing.length})
            </Box>
            {r.rulesUsing.length ? (
              <Box className="space-y-1 text-sm">
                {r.rulesUsing.map((rule) => (
                  <Box key={rule.name}>
                    <span className="font-mono text-xs">{rule.name}</span>
                    <Box component="span" sx={{ color: 'text.secondary' }}>
                      {' '}
                      · {rule.useCase}
                    </Box>
                  </Box>
                ))}
              </Box>
            ) : (
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {t('No deployed rule names this log type.')}
              </Box>
            )}
          </Paper>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>{t('Close')}</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function LogDataQualityPage(): ReactElement {
  const { t, locale } = useI18n();
  const { hasPermission } = useSession();
  const canManage = hasPermission('log-quality.manage');
  const canFiltering = hasPermission('log-filtering.view');
  const { run, isAction } = useTiAction();
  const { data: clients, mutate: mutateClients } = useTiData<ILogHealthClient[]>('/api/log-quality');
  const [clientId, setClientId] = useLogHealthClient(clients);
  const client = clients?.find((c) => c.id === clientId) ?? null;
  const { data: runs, mutate: mutateRuns } = useTiData<ILogHealthRun[]>(clientId ? `/api/log-quality/runs?customerId=${clientId}` : null, (latest) =>
    latest?.some((r) => r.status === 'running') ? 5000 : 0
  );
  const [runId, setRunId] = useState('');
  useEffect((): void => {
    if (runs && !runs.some((r) => r.id === runId)) setRunId(runs[0]?.id ?? '');
  }, [runs, runId]);
  const selected = runs?.find((r) => r.id === runId) ?? null;
  const { data: detail, mutate: mutateDetail } = useTiData<ILogHealthRunDetail>(selected && selected.status !== 'running' ? `/api/log-quality/runs/${runId}?s=${selected.status}` : null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profile, setProfile] = useState<string | null>(null);
  const [open, setOpen] = useState<ILogHealthResult | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const start = async (): Promise<void> => {
    const response = await run<{ id: string }>('post', '/api/log-quality/runs', { customerId: clientId }, t('Starting the analysis...'));
    if (response.isSuccess && response.data) {
      await mutateRuns();
      setRunId(response.data.id);
    }
  };
  const askAi = async (): Promise<void> => {
    setAiBusy(true);
    const response = await run('post', `/api/log-quality/runs/${runId}/ai`, {}, t('Asking the AI provider...'));
    setAiBusy(false);
    if (response.isSuccess) await mutateDetail();
  };
  const remove = async (): Promise<void> => {
    if (!window.confirm(t('Delete this analysis and its recommendations?'))) return;
    const response = await run('delete', `/api/log-quality/runs/${runId}`, undefined, t('Deleting...'));
    if (response.isSuccess) {
      setRunId('');
      await mutateRuns();
      await mutateClients();
    }
  };

  const s = detail?.summary ?? {};
  // The values this analysis was scored with (older analyses: the defaults).
  const scoring = { bands: s.scoring?.bands ?? DEFAULT_SCORING.bands, fields: s.scoring?.fields ?? DEFAULT_SCORING.fields };
  const columns: GridColDef<ILogHealthResult>[] = [
    {
      field: 'logType',
      headerName: 'Log type',
      flex: 1,
      minWidth: 200,
      renderCell: (p: GridRenderCellParams<ILogHealthResult>) => (
        <Box className="py-2">
          <MuiLink component="button" className="font-mono text-sm font-semibold" onClick={(): void => setOpen(p.row)} underline="hover">
            {p.row.logType}
          </MuiLink>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {p.row.rulesUsing.length} {t('rule(s)')}
          </Box>
        </Box>
      )
    },
    { field: 'score', headerName: 'Score', width: 150, renderCell: (p: GridRenderCellParams<ILogHealthResult>) => <ScoreChip score={p.row.score} bands={scoring.bands} /> },
    {
      field: 'events',
      headerName: 'Events',
      width: 200,
      renderCell: (p: GridRenderCellParams<ILogHealthResult>) => (
        <Box className="flex items-center gap-2 py-2">
          <Sparkline points={p.row.daily} width={90} />
          <Box className="text-sm tabular-nums">
            <div>{fmtCount(p.row.events)}</div>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {p.row.bytes != null ? fmtBytes(p.row.bytes) : ''}
            </Box>
          </Box>
        </Box>
      )
    },
    {
      field: 'trend',
      headerName: 'Trend 7d',
      width: 110,
      renderCell: (p: GridRenderCellParams<ILogHealthResult>) =>
        p.row.trend ? (
          <Chip size="small" variant="outlined" color={p.row.trend === 'stable' ? 'default' : p.row.trend === 'spike' ? 'info' : 'error'} label={t(TREND_LABEL[p.row.trend])} />
        ) : (
          '-'
        )
    },
    {
      field: 'avgDelaySec',
      headerName: 'Delay',
      width: 130,
      renderCell: (p: GridRenderCellParams<ILogHealthResult>) => {
        const late = p.row.lateEvents != null && p.row.events ? (p.row.lateEvents / p.row.events) * 100 : null;
        return (
          <Box className="py-2 text-sm tabular-nums">
            <div>{p.row.avgDelaySec != null ? fmtDuration(p.row.avgDelaySec) : '-'}</div>
            <Box className="text-xs" sx={{ color: late != null && late >= 1 ? 'error.main' : 'text.secondary' }}>
              {late != null ? `${late.toFixed(1)}% ${t('late')}` : ''}
            </Box>
          </Box>
        );
      }
    },
    {
      field: 'genericEvents',
      headerName: 'Not parsed',
      width: 110,
      valueGetter: (_v, row) => (row.genericEvents != null && row.events ? (row.genericEvents / row.events) * 100 : -1),
      renderCell: (p: GridRenderCellParams<ILogHealthResult>) => (p.value >= 0 ? `${Number(p.value).toFixed(1)}%` : '-')
    },
    {
      field: 'fieldFill',
      headerName: 'Required fields',
      width: 140,
      sortable: false,
      renderCell: (p: GridRenderCellParams<ILogHealthResult>) => {
        const req = p.row.fieldFill.filter((f) => f.required);
        const ok = req.filter((f) => f.rate >= scoring.fields.okRate).length;
        return req.length ? (
          <Box className="text-sm tabular-nums" sx={{ color: ok < req.length ? 'warning.main' : undefined }}>
            {ok}/{req.length} {t('OK')}
          </Box>
        ) : (
          '-'
        );
      }
    },
    {
      field: 'issues',
      headerName: 'Issues',
      flex: 2,
      minWidth: 260,
      sortable: false,
      renderCell: (p: GridRenderCellParams<ILogHealthResult>) => (
        <Box className="flex flex-col gap-0.5 py-2 text-xs">
          {p.row.issues.slice(0, 2).map((issue, i) => (
            <Box key={i} className="flex items-start gap-1">
              <Chip size="small" color={SEVERITY_COLOR[issue.severity]} label={t(issue.severity)} sx={{ height: 18, fontSize: 10 }} />
              <span>{issue.text}</span>
            </Box>
          ))}
          {p.row.issues.length > 2 ? <Box sx={{ color: 'text.secondary' }}>+{p.row.issues.length - 2}</Box> : null}
          {!p.row.issues.length ? <Box sx={{ color: 'success.main' }}>{t('No problems found.')}</Box> : null}
        </Box>
      )
    }
  ];

  return (
    <Box className="space-y-3">
      <LogHealthBreadcrumbs page="Log Data Quality" />
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t(
          "Checks the logs each client sends to Google SecOps: volume and gaps, ingestion delay, parsing and the UDM fields each log type should fill. AgenticSOC only runs aggregate searches (read-only) and never reads raw events into the AI."
        )}
      </Box>

      <Box className="flex flex-wrap items-center gap-2">
        {clients?.length ? <ClientSelect clients={clients} value={clientId} onChange={setClientId} /> : null}
        {runs?.length ? (
          <TextField select size="small" label={t('Analysis')} value={runId} onChange={(e): void => setRunId(e.target.value)} sx={{ minWidth: 240 }}>
            {runs.map((r) => (
              <MenuItem key={r.id} value={r.id}>
                {new Date(r.createdAt).toLocaleString(locale)} · {t(r.status)}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        <Box className="flex-1" />
        {hasPermission('log-scoring.view') ? (
          <Button component={Link} href="/demc/log-health/scoring" size="small">
            {t('How scoring works')}
          </Button>
        ) : null}
        {canManage && client ? (
          <>
            <Button variant="outlined" startIcon={<SettingsIcon />} onClick={(): void => setSettingsOpen(true)}>
              {t('Settings')}
            </Button>
            <Button
              variant="contained"
              color="secondary"
              startIcon={<RunIcon />}
              loading={isAction}
              disabled={!client.connected || runs?.some((r) => r.status === 'running')}
              onClick={start}
            >
              {t('Run analysis')}
            </Button>
          </>
        ) : null}
      </Box>

      {client && !client.connected ? (
        <Alert severity="warning">
          {t(
            '{name} has no Google SecOps access. Add the Chronicle service account key in Manage > Customer, or a SecOps MCP connection in Admin > AI Provider > Google SecOps. Read-only roles are enough; volume in GB comes from SecOps ingestion metrics, or from Cloud Monitoring with the Monitoring Viewer role.',
            { name: client.name }
          )}
        </Alert>
      ) : null}
      {client ? (
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {client.access ? `${t('Reads SecOps through')}: ${t(ACCESS_LABEL[client.access])} · ` : ''}
          {t('Period {days} days · delay target {delay} min · retention {retention} days · collector {collector}', {
            days: client.settings.periodDays,
            delay: client.settings.maxDelayMinutes,
            retention: client.settings.retentionDays,
            collector: client.settings.collector === 'cribl' ? 'Cribl Stream' : 'BindPlane'
          })}
        </Box>
      ) : null}

      {selected?.status === 'running' ? (
        <Paper variant="outlined" className="space-y-2 p-4">
          <Box className="text-sm font-semibold">{t('Analysis running')}</Box>
          <LinearProgress />
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            {selected.step ?? t('Starting')}
          </Box>
        </Paper>
      ) : null}
      {selected?.status === 'failed' ? <Alert severity="error">{selected.message ?? t('Analysis failed.')}</Alert> : null}
      {runs && !runs.length && client ? <Alert severity="info">{t('No analysis yet for this client.')}</Alert> : null}

      {detail && detail.status === 'done' ? (
        <>
          <Box className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Log types" value={s.logTypes ?? 0} hint={t('{rules} deployed rules read', { rules: s.rules ?? 0 })} />
            <StatTile label="Average score" value={s.avgScore ?? '-'} hint={s.avgScore != null ? t(scoreTone(s.avgScore, scoring.bands).label) : ''} />
            <StatTile label="Events" value={fmtCount(s.totalEvents)} hint={t('{days} days', { days: detail.periodDays })} />
            <StatTile label="Volume" value={detail.hasBytes ? fmtBytes(s.totalBytes) : '-'} hint={detail.hasBytes ? t(BYTES_SOURCE_TEXT[s.bytesSource ?? 'monitoring']) : t('Needs SecOps ingestion metrics or the Monitoring Viewer role')} />
            <StatTile label="Issues" value={s.issues ?? 0} />
            <StatTile
              label="Filtering candidates"
              value={s.candidates ?? 0}
              hint={
                canFiltering ? (
                  <Link href="/demc/log-health/filtering" className="hover:underline">
                    {t('Open Log Filtering')} →
                  </Link>
                ) : null
              }
            />
          </Box>
          {detail.warnings.length ? (
            <Alert severity="warning">
              <Box className="space-y-0.5">
                {detail.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </Box>
            </Alert>
          ) : null}
          <Paper variant="outlined" className="space-y-2 p-4">
            <Box className="flex flex-wrap items-center gap-2">
              <AiIcon fontSize="small" color="primary" />
              <Box className="text-sm font-semibold">{t('AI assessment')}</Box>
              <Box className="flex-1" />
              {canManage ? (
                <Button size="small" onClick={askAi} loading={aiBusy}>
                  {detail.aiSummary ? t('Ask again') : t('Ask the AI')}
                </Button>
              ) : null}
            </Box>
            {detail.aiSummary ? (
              <>
                <Box className="text-sm leading-relaxed">{detail.aiSummary.summary}</Box>
                <Box component="ol" className="list-decimal space-y-0.5 pl-5 text-sm">
                  {detail.aiSummary.priorities.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </Box>
              </>
            ) : (
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {t('Only the aggregates shown on this page are sent to the AI provider, never raw logs.')}
              </Box>
            )}
          </Paper>
          <CustomTable columns={columns} data={detail.results} />
          {canManage ? (
            <Box className="flex justify-end">
              <Button color="error" size="small" startIcon={<DeleteIcon />} onClick={remove}>
                {t('Delete this analysis')}
              </Button>
            </Box>
          ) : null}
        </>
      ) : null}

      <SettingsDialog
        client={client}
        open={settingsOpen}
        onClose={(): void => setSettingsOpen(false)}
        onSaved={(): void => {
          void mutateClients();
        }}
      />
      <ResultDialog result={open} maxDelay={client?.settings.maxDelayMinutes ?? 30} scoring={scoring} onClose={(): void => setOpen(null)} onProfile={(lt): void => setProfile(lt)} />
      <ProfileDialog logType={profile} canManage={canManage} onClose={(): void => setProfile(null)} />
    </Box>
  );
}
