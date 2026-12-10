'use client';

import CustomTable from '@/components/custom/CustomTable';
import { ClientSelect, LogHealthBreadcrumbs, StatTile, useLogHealthClient } from '@/components/log-health/LogHealthShared';
import { copyText, FilterSelect, SearchField } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { ACTION_TEXT, ILogFilteringData, ILogFilterRec, ILogHealthClient, LABEL_TEXT, STATUS_TEXT, VERDICT_TEXT } from '@/hooks/useLogHealth';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import {
  Collector,
  COLLECTOR_LABEL,
  COLLECTORS,
  effectiveAction,
  effectiveSaving,
  fmtBytes,
  fmtCount,
  IReduction,
  reductionOf,
  REJECT_REASONS,
  snippetFor,
  TRUSTED_SOURCE_DOMAINS,
  TRUSTED_SOURCE_GROUPS
} from '@/utils/log-health-core';
import { Check as AcceptIcon, Close as RejectIcon, Code as CodeIcon, ContentCopy as CopyIcon, FactCheck as SourcesIcon, Undo as UndoIcon } from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip
} from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import Link from 'next/link';
import { ReactElement, useState } from 'react';

const LABEL_COLOR = { candidate: 'warning', keep: 'default', protected: 'success' } as const;
const RISK_COLOR = { low: 'success', medium: 'warning', high: 'error' } as const;
const STATUS_COLOR = { proposed: 'default', accepted: 'success', rejected: 'error' } as const;
const VERDICT_COLOR = { supports: 'success', caution: 'warning', against: 'error', no_evidence: 'default' } as const;

function ReviewBlock(props: { rec: ILogFilterRec }): ReactElement | null {
  const { t } = useI18n();
  const review = props.rec.review;
  if (!review) return null;
  return (
    <Box className="mt-1 space-y-0.5 rounded-md p-1.5" sx={{ bgcolor: 'action.hover' }}>
      <Box className="flex flex-wrap items-center gap-1">
        <Chip size="small" color={VERDICT_COLOR[review.verdict]} variant="outlined" label={t(VERDICT_TEXT[review.verdict])} />
        {review.verdict !== 'no_evidence' && review.action !== props.rec.action ? (
          <Box component="span" className="text-[11px]" sx={{ color: 'text.secondary' }}>
            {t('Rule-based')}: {t(ACTION_TEXT[props.rec.action])} → {t(ACTION_TEXT[review.action])}
          </Box>
        ) : null}
      </Box>
      <div>{review.verdict === 'no_evidence' ? t(review.reason) : review.reason}</div>
      {review.sources.map((src, i) => (
        <Tooltip key={i} title={`“${src.quote}”`}>
          <Box component="a" href={src.url} target="_blank" rel="noreferrer" className="block truncate text-[11px] underline" sx={{ color: 'primary.main' }}>
            [{i + 1}] {src.title || new URL(src.url).hostname}
          </Box>
        </Tooltip>
      ))}
    </Box>
  );
}

// Source check by the AI against trusted sources, for the customer and log
// type(s) chosen here; no log type = the 12 biggest proposed candidates.
function CheckDialog(props: {
  clients: ILogHealthClient[];
  clientId: string;
  onClose: () => void;
  onStart: (clientId: string, runId: string, logTypes: string[]) => Promise<void>;
}): ReactElement {
  const { t } = useI18n();
  const [clientId, setClientId] = useState(props.clientId);
  const { data, isLoading } = useTiData<ILogFilteringData>(clientId ? `/api/log-filtering?customerId=${clientId}` : null);
  const [logTypes, setLogTypes] = useState<string[]>([]);
  const counts = new Map<string, number>();
  for (const r of data?.recs ?? []) if (r.label === 'candidate') counts.set(r.logType, (counts.get(r.logType) ?? 0) + 1);
  const options = [...counts.keys()].sort();
  const chosen = logTypes.reduce((n, lt) => n + (counts.get(lt) ?? 0), 0);
  const proposed = (data?.recs ?? []).filter((r) => r.label === 'candidate' && r.status === 'proposed').length;
  const busy = data?.run?.review?.status === 'running';
  return (
    <Dialog open onClose={props.onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('Check with trusted sources')}</DialogTitle>
      <DialogContent>
        <Box className="space-y-3 pt-2">
          <TextField
            select
            fullWidth
            size="small"
            label={t('Customer')}
            value={clientId}
            onChange={(e): void => {
              setClientId(e.target.value);
              setLogTypes([]);
            }}
          >
            {props.clients.map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.name}
              </MenuItem>
            ))}
          </TextField>
          {isLoading ? <CircularProgress size={20} /> : null}
          {data && !data.run ? <Alert severity="info">{t('This customer has no finished analysis yet. Run Log Data Quality first.')}</Alert> : null}
          {data?.run ? (
            <Autocomplete
              multiple
              size="small"
              options={options}
              value={logTypes}
              onChange={(_e, value): void => setLogTypes(value)}
              getOptionLabel={(lt): string => `${lt} (${counts.get(lt) ?? 0})`}
              renderInput={(params): ReactElement => (
                <TextField {...params} label={t('Log type(s)')} placeholder={logTypes.length ? '' : t('Empty = the 12 biggest proposed candidates')} />
              )}
            />
          ) : null}
          {data?.run ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {logTypes.length
                ? t('The AI checks {count} candidate(s) of the chosen log type(s) (max 25), whatever their status.', { count: chosen })
                : t('The AI checks the 12 biggest proposed candidates ({count} proposed).', { count: proposed })}{' '}
              {t('It searches vendor documentation and public security guidance and records the evidence on each row.')}
            </Box>
          ) : null}
          {busy ? <Alert severity="warning">{t('A source check is already running for this customer.')}</Alert> : null}
          <Box component="details" className="text-xs">
            <Box component="summary" className="cursor-pointer" sx={{ color: 'secondary.main' }}>
              {t('Trusted sources the AI may use ({count} sites)', { count: TRUSTED_SOURCE_GROUPS.reduce((n, g) => n + g.domains.length, 0) })}
            </Box>
            <Box className="mt-1 space-y-1">
              {TRUSTED_SOURCE_GROUPS.map((g) => (
                <Box key={g.label}>
                  <b>{t(g.label)}:</b> {g.domains.join(', ')}
                </Box>
              ))}
              <Box sx={{ color: 'text.secondary' }}>
                {t('Only pages on these sites (and their subdomains) are read. Blogs, forums and vendor marketing pages are ignored.')}
              </Box>
            </Box>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>{t('Cancel')}</Button>
        <Button
          variant="contained"
          color="secondary"
          disabled={!data?.run || busy || (logTypes.length ? !chosen : !proposed)}
          onClick={(): Promise<void> => props.onStart(clientId, data!.run!.id, logTypes)}
        >
          {t('Start check')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// A rejection needs a reason; "Other" needs it written down.
function RejectDialog(props: { rec: ILogFilterRec | null; onClose: () => void; onSubmit: (reason: string, note: string) => Promise<void> }): ReactElement {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!props.rec) return <></>;
  const valid = !!reason && (reason !== 'other' || note.trim().length >= 5);
  const close = (): void => {
    setReason('');
    setNote('');
    props.onClose();
  };
  return (
    <Dialog open onClose={close} maxWidth="sm" fullWidth>
      <DialogTitle>{t('Why is it rejected?')}</DialogTitle>
      <DialogContent className="space-y-2">
        <Box className="font-mono text-sm">
          {props.rec.logType} · {props.rec.eventType ?? '-'}
          {props.rec.productEventType ? ` · ${props.rec.productEventType}` : ''}
        </Box>
        <RadioGroup value={reason} onChange={(e): void => setReason(e.target.value)}>
          {Object.entries(REJECT_REASONS).map(([key, text]) => (
            <FormControlLabel key={key} value={key} control={<Radio size="small" />} label={t(text)} />
          ))}
        </RadioGroup>
        <TextField
          fullWidth
          multiline
          minRows={2}
          size="small"
          label={reason === 'other' ? t('Reason (required)') : t('Details (optional)')}
          value={note}
          onChange={(e): void => setNote(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 1000 } }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('Cancel')}</Button>
        <Button
          variant="contained"
          color="error"
          disabled={!valid}
          loading={busy}
          onClick={async (): Promise<void> => {
            setBusy(true);
            await props.onSubmit(reason, note.trim());
            setBusy(false);
            close();
          }}
        >
          {t('Reject')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Estimated reduction per day: accepted so far, and if every open candidate is approved too.
function ReductionPanel(props: { rows: { label: string; r: IReduction }[]; hasBytes: boolean; perDayEvents: number; perDayBytes: number | null }): ReactElement {
  const { t } = useI18n();
  const pct = (v: number | null): string => (v == null ? '-' : `${v.toFixed(1)}%`);
  return (
    <Paper variant="outlined" className="p-3">
      <Box className="text-sm font-semibold">{t('Estimated log reduction if approved')}</Box>
      <Box className="mb-1 text-xs" sx={{ color: 'text.secondary' }}>
        {t('Average per day over the analysis period, using the action after the source check. Rejected candidates are left out.')}
      </Box>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell />
            <TableCell align="right">{t('Candidates')}</TableCell>
            <TableCell align="right">{t('Events / day')}</TableCell>
            <TableCell align="right">{t('% of events')}</TableCell>
            {props.hasBytes ? <TableCell align="right">{t('GB / day')}</TableCell> : null}
            {props.hasBytes ? <TableCell align="right">{t('% of volume')}</TableCell> : null}
            {props.hasBytes ? <TableCell align="right">{t('Volume after')}</TableCell> : null}
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableCell>{t('Now')}</TableCell>
            <TableCell />
            <TableCell align="right" className="tabular-nums">
              {fmtCount(Math.round(props.perDayEvents))}
            </TableCell>
            <TableCell />
            {props.hasBytes ? (
              <TableCell align="right" className="tabular-nums">
                {fmtBytes(props.perDayBytes)}
              </TableCell>
            ) : null}
            {props.hasBytes ? <TableCell /> : null}
            {props.hasBytes ? <TableCell /> : null}
          </TableRow>
          {props.rows.map(({ label, r }) => (
            <TableRow key={label}>
              <TableCell>{t(label)}</TableCell>
              <TableCell align="right" className="tabular-nums">
                {r.count}
              </TableCell>
              <TableCell align="right" className="tabular-nums" sx={{ color: 'success.main' }}>
                −{fmtCount(Math.round(r.eventsPerDay))}
              </TableCell>
              <TableCell align="right" className="tabular-nums">
                {r.eventsPct != null ? `−${pct(r.eventsPct)}` : '-'}
              </TableCell>
              {props.hasBytes ? (
                <TableCell align="right" className="tabular-nums" sx={{ color: 'success.main' }}>
                  {r.bytesPerDay != null ? `−${fmtBytes(r.bytesPerDay)}` : '-'}
                </TableCell>
              ) : null}
              {props.hasBytes ? (
                <TableCell align="right" className="tabular-nums">
                  {r.bytesPct != null ? `−${pct(r.bytesPct)}` : '-'}
                </TableCell>
              ) : null}
              {props.hasBytes ? (
                <TableCell align="right" className="tabular-nums">
                  {props.perDayBytes != null && r.bytesPerDay != null ? `${fmtBytes(Math.max(0, props.perDayBytes - r.bytesPerDay))} / ${t('day')}` : '-'}
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  );
}

function SnippetDialog(props: { rec: ILogFilterRec | null; client: string; collector: string; onClose: () => void }): ReactElement {
  const { t } = useI18n();
  const [tab, setTab] = useState<Collector>((COLLECTORS as readonly string[]).includes(props.collector) ? (props.collector as Collector) : 'bindplane');
  if (!props.rec) return <></>;
  const text = snippetFor(tab, { client: props.client, ...props.rec, action: effectiveAction(props.rec) });
  return (
    <Dialog open onClose={props.onClose} maxWidth="md" fullWidth>
      <DialogTitle>{t('Collector snippet (draft)')}</DialogTitle>
      <DialogContent className="space-y-3">
        <Alert severity="warning">
          {t('A starting point, not a tested config. AgenticSOC never changes a collector: review it, test it on a staging pipeline, then roll it out yourself.')}
        </Alert>
        <Tabs value={tab} onChange={(_e, v: Collector): void => setTab(v)}>
          {COLLECTORS.map((c) => (
            <Tab key={c} value={c} label={COLLECTOR_LABEL[c]} />
          ))}
        </Tabs>
        <Box className="relative">
          <Box component="pre" className="max-h-[420px] overflow-auto rounded-lg p-3 font-mono text-xs whitespace-pre" sx={{ bgcolor: 'action.hover' }}>
            {text}
          </Box>
          <Tooltip title={t('Copy')}>
            <IconButton size="small" className="!absolute top-2 right-2" aria-label={t('Copy')} onClick={(): Promise<void> => copyText(text)}>
              <CopyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>{t('Close')}</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function LogFilteringPage(): ReactElement {
  const { t, locale } = useI18n();
  const { hasPermission } = useSession();
  const canManage = hasPermission('log-filtering.manage');
  const canQuality = hasPermission('log-quality.view');
  const { run } = useTiAction();
  const { data: clients } = useTiData<ILogHealthClient[]>('/api/log-quality');
  const [clientId, setClientId] = useLogHealthClient(clients);
  const client = clients?.find((c) => c.id === clientId) ?? null;
  const { data, mutate, isLoading } = useTiData<ILogFilteringData>(clientId ? `/api/log-filtering?customerId=${clientId}` : null, (latest) =>
    latest?.running || latest?.run?.review?.status === 'running' ? 10000 : 0
  );
  const reviewing = data?.run?.review?.status === 'running';
  const [checkOpen, setCheckOpen] = useState(false);
  const startReview = async (scope: { logTypes?: string[]; recIds?: string[] } = {}, runId = data?.run?.id): Promise<void> => {
    if (!runId) return;
    const response = await run('post', '/api/log-filtering/review', { runId, ...scope }, t('Starting the source check...'));
    if (response.isSuccess) await mutate();
  };
  const [label, setLabel] = useState('candidate');
  const [status, setStatus] = useState('');
  const [logType, setLogType] = useState('');
  const [search, setSearch] = useState('');
  const [snippet, setSnippet] = useState<ILogFilterRec | null>(null);
  const [rejecting, setRejecting] = useState<ILogFilterRec | null>(null);

  const recs = data?.recs ?? [];
  const logTypes = [...new Set(recs.map((r) => r.logType))].sort();
  const rows = recs.filter(
    (r) =>
      (!label || r.label === label) &&
      (!status || r.status === status) &&
      (!logType || r.logType === logType) &&
      (!search || [r.logType, r.eventType ?? '', r.productEventType ?? ''].join(' ').toLowerCase().includes(search.toLowerCase()))
  );
  const candidates = recs.filter((r) => r.label === 'candidate');
  const accepted = candidates.filter((r) => r.status === 'accepted');
  const sum = (list: ILogFilterRec[], key: 'savingEvents' | 'savingBytes'): number =>
    list.reduce((s, r) => s + ((key === 'savingEvents' ? effectiveSaving(r).events : effectiveSaving(r).bytes) ?? 0), 0);
  const hasBytes = !!data?.run?.hasBytes;
  const periodDays = Math.max(1, data?.run?.periodDays ?? 30);
  const totalEvents = data?.run?.summary.totalEvents ?? null;
  const totalBytes = data?.run?.summary.totalBytes ?? null;
  const openCandidates = candidates.filter((r) => r.status !== 'rejected');
  const reductionAccepted = reductionOf(accepted, periodDays, totalEvents, totalBytes);
  const reductionAll = reductionOf(openCandidates, periodDays, totalEvents, totalBytes);

  const decide = async (rec: ILogFilterRec, next: ILogFilterRec['status'], rejectReason?: string, note?: string): Promise<void> => {
    if (next === 'rejected' && !rejectReason) {
      setRejecting(rec);
      return;
    }
    const response = await run('patch', `/api/log-filtering/${rec.id}`, { status: next, rejectReason, note });
    if (response.isSuccess) await mutate();
  };

  const columns: GridColDef<ILogFilterRec>[] = [
    {
      field: 'logType',
      headerName: 'Log / event',
      flex: 2,
      minWidth: 260,
      renderCell: (p: GridRenderCellParams<ILogFilterRec>) => (
        <Box className="py-2">
          <Box className="font-mono text-sm font-semibold">{p.row.logType}</Box>
          <Box className="font-mono text-xs" sx={{ color: 'text.secondary' }}>
            {p.row.eventType ?? '-'}
            {p.row.productEventType ? ` · ${p.row.productEventType}` : ''}
          </Box>
        </Box>
      )
    },
    {
      field: 'events',
      headerName: 'Events',
      width: 130,
      renderCell: (p: GridRenderCellParams<ILogFilterRec>) => (
        <Box className="py-2 text-sm tabular-nums">
          <div>{fmtCount(p.row.events)}</div>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {(p.row.share * 100).toFixed(1)}% {hasBytes ? `· ${fmtBytes(p.row.estBytes)}` : ''}
          </Box>
        </Box>
      )
    },
    {
      field: 'label',
      headerName: 'Recommendation',
      width: 210,
      renderCell: (p: GridRenderCellParams<ILogFilterRec>) => (
        <Box className="flex flex-wrap items-center gap-1 py-2">
          <Chip size="small" color={LABEL_COLOR[p.row.label]} variant={p.row.label === 'candidate' ? 'filled' : 'outlined'} label={t(LABEL_TEXT[p.row.label])} />
          {p.row.label === 'candidate' ? (
            <>
              <Chip size="small" variant="outlined" label={t(ACTION_TEXT[effectiveAction(p.row)])} />
              <Chip size="small" variant="outlined" color={RISK_COLOR[p.row.risk]} label={`${t('risk')}: ${t(p.row.risk)}`} />
            </>
          ) : null}
        </Box>
      )
    },
    {
      field: 'savingEvents',
      headerName: 'If approved',
      width: 160,
      valueGetter: (_v, row) => (row.label === 'candidate' ? effectiveSaving(row).events : -1),
      renderCell: (p: GridRenderCellParams<ILogFilterRec>) => {
        if (p.row.label !== 'candidate') return '-';
        const saving = effectiveSaving(p.row);
        const lt = data?.logTypes?.[p.row.logType];
        const ofLogType = lt?.events ? (saving.events / lt.events) * 100 : null;
        return (
          <Tooltip title={t('Estimated reduction per day if approved: {events} events in {days} days', { events: fmtCount(saving.events), days: periodDays })}>
            <Box className="py-2 text-sm tabular-nums">
              <Box sx={{ color: saving.events ? 'success.main' : undefined }}>
                −{fmtCount(Math.round(saving.events / periodDays))} {t('/ day')}
              </Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {hasBytes && saving.bytes != null ? `−${fmtBytes(saving.bytes / periodDays)} ${t('/ day')} · ` : ''}
                {ofLogType != null ? t('{pct}% of the log type', { pct: ofLogType.toFixed(1) }) : ''}
              </Box>
            </Box>
          </Tooltip>
        );
      }
    },
    {
      field: 'reason',
      headerName: 'Why',
      flex: 3,
      minWidth: 300,
      sortable: false,
      renderCell: (p: GridRenderCellParams<ILogFilterRec>) => (
        <Box className="py-2 text-xs leading-snug whitespace-normal">
          {p.row.reason}
          {p.row.usedBy.length ? (
            <Box sx={{ color: 'text.secondary' }}>
              {t('Rules')}: {p.row.usedBy.slice(0, 3).map((u) => u.name).join(', ')}
              {p.row.usedBy.length > 3 ? ` +${p.row.usedBy.length - 3}` : ''}
            </Box>
          ) : null}
          {p.row.status === 'rejected' && p.row.rejectReason ? (
            <Box sx={{ color: 'error.main' }}>
              {t('Rejected because')}: {t(REJECT_REASONS[p.row.rejectReason] ?? p.row.rejectReason)}
              {p.row.note ? ` · ${p.row.note}` : ''}
            </Box>
          ) : p.row.note ? (
            <Box sx={{ color: 'text.secondary' }}>
              {t('Note')}: {p.row.note}
            </Box>
          ) : null}
          <ReviewBlock rec={p.row} />
        </Box>
      )
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 140,
      renderCell: (p: GridRenderCellParams<ILogFilterRec>) =>
        p.row.label === 'candidate' ? (
          <Box className="py-2">
            <Chip size="small" color={STATUS_COLOR[p.row.status]} label={t(STATUS_TEXT[p.row.status])} />
            {p.row.decidedBy ? (
              <Box className="mt-0.5 text-[11px]" sx={{ color: 'text.secondary' }}>
                {p.row.decidedBy}
              </Box>
            ) : null}
          </Box>
        ) : (
          '-'
        )
    },
    {
      field: 'actions',
      headerName: 'Actions',
      width: 170,
      sortable: false,
      renderCell: (p: GridRenderCellParams<ILogFilterRec>) =>
        p.row.label === 'candidate' ? (
          <Box className="flex items-center">
            {effectiveAction(p.row) !== 'keep' ? (
              <Tooltip title={t('Collector snippet')}>
                <IconButton size="small" aria-label={t('Collector snippet')} onClick={(): void => setSnippet(p.row)}>
                  <CodeIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            ) : null}
            {canManage ? (
              <Tooltip title={t('Check this row with trusted sources')}>
                <span>
                  <IconButton
                    size="small"
                    aria-label={t('Check this row with trusted sources')}
                    disabled={reviewing}
                    onClick={(): Promise<void> => startReview({ recIds: [p.row.id] })}
                  >
                    <SourcesIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            ) : null}
            {canManage && p.row.status === 'proposed' ? (
              <>
                <Tooltip title={t('Accept')}>
                  <IconButton size="small" color="success" aria-label={t('Accept')} onClick={(): Promise<void> => decide(p.row, 'accepted')}>
                    <AcceptIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title={t('Reject')}>
                  <IconButton size="small" color="error" aria-label={t('Reject')} onClick={(): Promise<void> => decide(p.row, 'rejected')}>
                    <RejectIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </>
            ) : null}
            {canManage && p.row.status !== 'proposed' ? (
              <Tooltip title={t('Back to proposed')}>
                <IconButton size="small" aria-label={t('Back to proposed')} onClick={(): Promise<void> => decide(p.row, 'proposed')}>
                  <UndoIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            ) : null}
          </Box>
        ) : null
    }
  ];

  return (
    <Box className="space-y-3">
      <LogHealthBreadcrumbs page="Log Filtering" />
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t(
          'Which logs could be dropped, sampled or aggregated at the collector to cut noise and cost, without blinding detection. Events that rules read, security-relevant events and log types you keep in full are never proposed.'
        )}
      </Box>
      <Alert severity="info">
        {t('Recommendations only. Accepting one records the decision; the collector is changed by a person, outside AgenticSOC.')}
      </Alert>

      <Box className="flex flex-wrap items-center gap-2">
        {clients?.length ? <ClientSelect clients={clients} value={clientId} onChange={setClientId} /> : null}
        {data?.run ? (
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {t('Analysis of {date} · {days} days', { date: new Date(data.run.createdAt).toLocaleString(locale), days: data.run.periodDays })}
          </Box>
        ) : null}
        <Box className="flex-1" />
        {canManage && data?.run ? (
          <Tooltip title={t('The AI checks filtering candidates against vendor documentation and public security guidance. Choose the customer and the log type(s) to check.')}>
            <span>
              <Button variant="outlined" startIcon={<SourcesIcon />} disabled={!clients?.length} onClick={(): void => setCheckOpen(true)}>
                {t('Check with trusted sources')}
              </Button>
            </span>
          </Tooltip>
        ) : null}
        {canQuality ? (
          <Button component={Link} href="/demc/log-health/quality" variant="outlined">
            {t('Log Data Quality')}
          </Button>
        ) : null}
      </Box>

      {data?.running ? <Alert severity="info">{t('A new analysis is running. This page shows the last finished one.')}</Alert> : null}
      {reviewing ? (
        <Alert severity="info">
          {t('Checking candidates with trusted sources')}
          {data?.run?.review.step ? ` · ${data.run.review.step}` : ''}
        </Alert>
      ) : data?.run?.review?.status === 'failed' ? (
        <Alert severity="error">{data.run.review.message}</Alert>
      ) : data?.run?.review?.status === 'done' ? (
        <Alert severity="success">
          {data.run.review.message}{' '}
          {t('Sources: vendor documentation and public guidance only ({count} domains). Quotes are checked word for word; the AI can only make an action more conservative.', {
            count: TRUSTED_SOURCE_DOMAINS.length
          })}
        </Alert>
      ) : null}
      {data && !data.run && !isLoading ? (
        <Alert severity="info">{t('No finished analysis for {name} yet. Run one in Log Health > Log Data Quality.', { name: client?.name ?? '' })}</Alert>
      ) : null}

      {data?.run ? (
        <>
          <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Filtering candidates" value={candidates.length} hint={t('{count} accepted', { count: accepted.length })} />
            <StatTile
              label="Potential saving"
              value={hasBytes ? fmtBytes(sum(candidates, 'savingBytes')) : fmtCount(sum(candidates, 'savingEvents'))}
              hint={hasBytes ? `${fmtCount(sum(candidates, 'savingEvents'))} ${t('events')}` : t('events · GB needs the Monitoring Viewer role')}
            />
            <StatTile
              label="Reduction if approved"
              value={
                hasBytes && reductionAll.bytesPerDay != null
                  ? `−${fmtBytes(reductionAll.bytesPerDay)} / ${t('day')}`
                  : `−${fmtCount(Math.round(reductionAll.eventsPerDay))} / ${t('day')}`
              }
              hint={t('{pct}% of events · accepted now {accepted}%', {
                pct: (reductionAll.eventsPct ?? 0).toFixed(1),
                accepted: (reductionAccepted.eventsPct ?? 0).toFixed(1)
              })}
            />
            <StatTile
              label="Collector"
              value={data.settings.collector === 'cribl' ? 'Cribl Stream' : 'BindPlane'}
              hint={t('Keep in full: {list}', { list: data.settings.protectedLogTypes.join(', ') || '-' })}
            />
          </Box>
          {candidates.length ? (
            <ReductionPanel
              hasBytes={hasBytes}
              perDayEvents={(totalEvents ?? 0) / periodDays}
              perDayBytes={totalBytes != null ? totalBytes / periodDays : null}
              rows={[
                { label: 'Accepted', r: reductionAccepted },
                { label: 'Accepted + proposed', r: reductionAll }
              ]}
            />
          ) : null}
          <Box className="flex flex-wrap items-center gap-2">
            <SearchField value={search} onChange={setSearch} placeholder="Log type, event type, product event" />
            <FilterSelect
              label={t('Recommendation')}
              value={label}
              onChange={setLabel}
              options={Object.entries(LABEL_TEXT).map(([value, text]) => ({ value, label: t(text) }))}
            />
            <FilterSelect label={t('Status')} value={status} onChange={setStatus} width={140} options={Object.entries(STATUS_TEXT).map(([value, text]) => ({ value, label: t(text) }))} />
            <FilterSelect label={t('Log type')} value={logType} onChange={setLogType} options={logTypes.map((v) => ({ value: v, label: v }))} />
            <TextField size="small" disabled value={`${rows.length} / ${recs.length}`} sx={{ width: 110 }} label={t('Shown')} />
          </Box>
          <CustomTable columns={columns} data={rows} isLoading={isLoading} />
        </>
      ) : null}

      {checkOpen && clients?.length ? (
        <CheckDialog
          clients={clients}
          clientId={clientId}
          onClose={(): void => setCheckOpen(false)}
          onStart={async (chosenClient, runId, logTypes): Promise<void> => {
            setCheckOpen(false);
            if (chosenClient !== clientId) setClientId(chosenClient); // show the progress of the chosen customer
            await startReview({ logTypes }, runId);
          }}
        />
      ) : null}
      <RejectDialog
        rec={rejecting}
        onClose={(): void => setRejecting(null)}
        onSubmit={async (reason, note): Promise<void> => {
          if (rejecting) await decide(rejecting, 'rejected', reason, note);
        }}
      />
      <SnippetDialog rec={snippet} client={client?.name ?? ''} collector={data?.settings.collector ?? 'bindplane'} onClose={(): void => setSnippet(null)} />
    </Box>
  );
}
