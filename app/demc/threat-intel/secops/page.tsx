'use client';

import { labelCase } from '@/utils/label-case';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import { UdmEventsTable } from '@/components/threat-intel/HuntPanel';
import {
  PlaybookTab,
  STAGE_TEXT,
  TriageEvidenceView,
  TriageResultView,
  VERDICT_COLOR,
  VERDICT_LABEL
} from '@/components/threat-intel/TriagePanel';
import {
  fmtDate,
  FilterBar,
  FilterSelect,
  JobStatusChip,
  SearchField,
  Section,
  TiBreadcrumbs
} from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import {
  ISecopsAnalysis,
  ISecopsClient,
  ISecopsTest,
  IUdmSearchResult,
  SecopsVia,
  SecopsViaChoice,
  useTiAction,
  useTiData
} from '@/hooks/useThreatIntel';
import {
  Add as AddIcon,
  AutoAwesome as AiIcon,
  NetworkCheck as TestIcon,
  PlayArrow as RunIcon,
  Refresh as RefreshIcon,
  Translate as TranslateIcon,
  Visibility as ViewIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField
} from '@mui/material';
import {
  GridActionsCellItem,
  GridActionsCellItemProps,
  GridColDef,
  GridRowParams
} from '@mui/x-data-grid';
import { ReactElement, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'react-toastify';

type AnyRecord = Record<string, unknown>;

// ===== Helpers: SecOps objects differ between API versions, so read fields
// from several possible paths. =====

const getPath = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>(
    (current, key) =>
      current && typeof current === 'object' ? (current as AnyRecord)[key] : undefined,
    value
  );

const pickStr = (value: unknown, paths: string[]): string => {
  for (const path of paths) {
    const found = getPath(value, path);
    if (found === undefined || found === null || found === '') continue;
    if (typeof found === 'object') continue;
    return String(found);
  }
  return '';
};

const lastSegment = (name: string): string => name.split('/').pop() ?? name;

const cleanEnum = (value: string): string =>
  value.replace(/^(PRIORITY|SEVERITY|STATUS)_/, '').replace(/_/g, ' ').toLowerCase();

interface ICaseRow {
  id: string;
  title: string;
  priority: string;
  stage: string;
  status: string;
  assignee: string;
  alertCount: string;
  createdAt: string;
  raw: AnyRecord;
}

const toCase = (raw: AnyRecord, index: number): ICaseRow => {
  const id =
    pickStr(raw, ['id', 'caseId', 'case_id']) || lastSegment(pickStr(raw, ['name'])) || String(index);
  return {
    id,
    title: pickStr(raw, ['displayName', 'title', 'display_name']) || `Case ${id}`,
    priority: cleanEnum(pickStr(raw, ['priority'])),
    stage: pickStr(raw, ['stage']),
    status: cleanEnum(pickStr(raw, ['status'])),
    assignee: pickStr(raw, ['assignee', 'assignedUser', 'assignee.displayName']),
    alertCount: pickStr(raw, ['alertCount', 'alertsCount', 'alert_count']),
    createdAt: pickStr(raw, ['createTime', 'createdTime', 'creationTime', 'create_time']),
    raw
  };
};

interface IAlertRow {
  id: string;
  title: string;
  severity: string;
  status: string;
  verdict: string;
  createdAt: string;
  raw: AnyRecord;
}

const toAlert = (raw: AnyRecord, index: number): IAlertRow => {
  const id =
    pickStr(raw, ['id', 'alertId', 'alert_id']) || lastSegment(pickStr(raw, ['name'])) || String(index);
  return {
    id,
    title:
      pickStr(raw, ['detection.0.ruleName', 'ruleName', 'displayName', 'rule_name', 'name']) ||
      `Alert ${id}`,
    severity: cleanEnum(
      pickStr(raw, ['feedbackSummary.severityDisplay', 'detection.0.severity', 'severity', 'riskScore'])
    ),
    status: cleanEnum(pickStr(raw, ['feedbackSummary.status', 'status'])),
    verdict: cleanEnum(pickStr(raw, ['feedbackSummary.verdict', 'verdict'])),
    createdAt: pickStr(raw, ['createdTime', 'detectionTimestamp', 'detectionTime', 'createTime', 'eventTime']),
    raw
  };
};

const VIA_LABEL: Record<SecopsVia, string> = { mcp: 'SecOps MCP', api: 'Chronicle API (GET)' };

// Which access a choice ends up using for a client ('auto': MCP when connected, else the API).
const resolveVia = (choice: SecopsViaChoice, client: ISecopsClient | null): SecopsVia | null => {
  if (!client) return null;
  if (choice === 'mcp') return client.hasMcp === false ? null : 'mcp';
  if (choice === 'api') return client.hasApi ? 'api' : null;
  return client.hasMcp !== false ? 'mcp' : client.hasApi ? 'api' : null;
};

const includesText = (values: string[], needle: string): boolean =>
  !needle || values.some((value) => value.toLowerCase().includes(needle.toLowerCase()));

// ===== AI analysis view (shared by the item dialog and the Analyses tab) =====

function AnalysisView(props: {
  analysis: ISecopsAnalysis;
  onRunQuery: (query: string) => void;
  onStarted?: () => void;
}): ReactElement {
  const { analysis } = props;
  const { hasPermission } = useSession();
  const { run, isAction } = useTiAction();
  if (analysis.status === 'waiting') {
    return (
      <Alert
        severity="warning"
        action={
          hasPermission('secops.manage') ? (
            <CustomButton
              label="Run AI"
              fullWidth={false}
              isLoading={isAction}
              handleAction={async (): Promise<void> => {
                await run('post', `/api/secops/analysis/${analysis.id}`, {}, 'Starting the AI triage...');
                props.onStarted?.();
              }}
            />
          ) : undefined
        }
      >
        Sent by the playbook while the run mode is Manual: the AI triage starts when an analyst clicks Run AI.
      </Alert>
    );
  }
  if (analysis.status === 'running') {
    return (
      <Box className="space-y-3">
        <Alert severity="info" icon={<CircularProgress size={18} />}>
          {STAGE_TEXT[analysis.stage ?? ''] ?? `AI is reading the ${analysis.kind} from Google SecOps and analysing it...`}
        </Alert>
        {analysis.evidence ? <TriageEvidenceView evidence={analysis.evidence} /> : null}
      </Box>
    );
  }
  if (analysis.status === 'failed' || !analysis.result) {
    return (
      <Box className="space-y-3">
        <Alert severity="error">AI analysis failed: {analysis.error ?? 'no result'}</Alert>
        {analysis.evidence ? <TriageEvidenceView evidence={analysis.evidence} /> : null}
      </Box>
    );
  }
  return <TriageResultView analysis={analysis} />;
}

// One analysis with its evidence, refreshed while it runs.
function AnalysisDetail(props: { id: string; onRunQuery: (query: string) => void }): ReactElement {
  const { data, mutate } = useTiData<ISecopsAnalysis>(`/api/secops/analysis/${props.id}`, (latest) =>
    !latest || latest.status === 'running' ? 4000 : 0
  );
  if (!data) return <CircularProgress size={24} />;
  return <AnalysisView analysis={data} onRunQuery={props.onRunQuery} onStarted={(): void => void mutate()} />;
}

// ===== Case / alert detail dialog =====

function ItemDialog(props: {
  customerId: string;
  via: SecopsViaChoice;
  kind: 'case' | 'alert';
  id: string;
  onClose: () => void;
  onRunQuery: (query: string) => void;
}): ReactElement {
  const { hasPermission } = useSession();
  const canAnalyse = hasPermission('secops.manage');
  const { run, isAction } = useTiAction();
  const [item, setItem] = useState<{ title: string; data: AnyRecord } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const { data: analyses, mutate } = useTiData<ISecopsAnalysis[]>('/api/secops/analysis', (latest) =>
    latest?.some((a) => a.status === 'running') ? 4000 : 0
  );
  const mine = (analyses ?? []).filter(
    (a) => a.customerId === props.customerId && a.kind === props.kind && a.externalId === props.id
  );
  const latest = mine[0] ?? null;

  useEffect(() => {
    void (async () => {
      const response = await run<{ title: string; data: AnyRecord }>(
        'post',
        `/api/secops/${props.kind}`,
        { customerId: props.customerId, via: props.via, [props.kind === 'case' ? 'caseId' : 'alertId']: props.id },
        '',
        { silent: true }
      );
      if (response.isSuccess && response.data) setItem(response.data);
      else setError(response.message);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.customerId, props.via, props.kind, props.id]);

  const caseAlerts = (item?.data.alerts as AnyRecord[] | undefined) ?? [];
  const comments = (item?.data.comments as AnyRecord[] | undefined) ?? [];

  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="lg">
      <DialogTitle>{item?.title ?? `${props.kind === 'case' ? 'Case' : 'Alert'} ${props.id}`}</DialogTitle>
      <DialogContent>
        <Box className="space-y-4">
          {!item && !error ? <CircularProgress size={24} /> : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
          {item && props.kind === 'case' ? (
            <>
              <Box className="flex flex-wrap gap-2 text-sm">
                {item.data.source ? (
                  <Chip size="small" color="secondary" variant="outlined" label={item.data.source === 'soar' ? 'Source: SOAR API (GET)' : `Source: ${VIA_LABEL[item.data.source === 'api' ? 'api' : 'mcp']}`} />
                ) : null}
                {['priority', 'stage', 'status', 'assignee', 'environment'].map((field) => {
                  const value = pickStr(item.data.case, [field, `${field}.displayName`]);
                  return value ? <Chip key={field} size="small" variant="outlined" label={`${field}: ${cleanEnum(value)}`} /> : null;
                })}
              </Box>
              <Section title={`Alerts in this case (${caseAlerts.length})`}>
                {caseAlerts.length ? (
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Alert</TableCell>
                        <TableCell>Priority</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell>Created</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {caseAlerts.map((alert, index) => (
                        <TableRow key={index}>
                          <TableCell>{pickStr(alert, ['displayName', 'ruleGenerator', 'name', 'title']) || '-'}</TableCell>
                          <TableCell>{cleanEnum(pickStr(alert, ['priority', 'severity']))}</TableCell>
                          <TableCell>{cleanEnum(pickStr(alert, ['status']))}</TableCell>
                          <TableCell className="whitespace-nowrap">{fmtDate(pickStr(alert, ['createTime', 'createdTime']) || null)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                    {typeof item.data.alerts === 'object' && item.data.alerts && 'error' in (item.data.alerts as AnyRecord)
                      ? String((item.data.alerts as AnyRecord).error)
                      : 'No alerts returned.'}
                  </Box>
                )}
              </Section>
              {Array.isArray(item.data.events) && item.data.events.length ? (
                <Section title={`Alert events from SOAR (${(item.data.events as AnyRecord[]).length} alert(s))`}>
                  <Box className="space-y-1 text-sm">
                    {(item.data.events as AnyRecord[]).map((alert, index) => {
                      const events = (alert.securityEvents ?? alert.security_events ?? alert.securityEventCards ?? []) as unknown[];
                      const entities = (alert.entities ?? alert.domainEntities ?? []) as unknown[];
                      return (
                        <Box key={index}>
                          <b>{pickStr(alert, ['name', 'title', 'identifier', 'ruleGenerator']) || `Alert ${index + 1}`}</b>{' '}
                          <span className="text-xs">
                            · {Array.isArray(events) ? events.length : 0} event(s) · {Array.isArray(entities) ? entities.length : 0} entit(ies)
                          </span>
                        </Box>
                      );
                    })}
                    <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                      Full event fields are in the raw data below and are given to the AI analysis.
                    </Box>
                  </Box>
                </Section>
              ) : null}
              {comments.length ? (
                <Section title={`Comments (${comments.length})`}>
                  <Box className="space-y-2">
                    {comments.map((comment, index) => (
                      <Box key={index} className="text-sm">
                        <b>{pickStr(comment, ['user', 'author', 'createdBy']) || 'Comment'}</b>{' '}
                        <span className="text-xs">{fmtDate(pickStr(comment, ['createTime', 'createdTime']) || null)}</span>
                        <Box className="whitespace-pre-wrap">{pickStr(comment, ['comment', 'text', 'body'])}</Box>
                      </Box>
                    ))}
                  </Box>
                </Section>
              ) : null}
            </>
          ) : null}
          {item && props.kind === 'alert' && item.data.source ? (
            <Box className="flex flex-wrap gap-2 text-sm">
              <Chip size="small" color="secondary" variant="outlined" label={`Source: ${VIA_LABEL[item.data.source === 'api' ? 'api' : 'mcp']}`} />
            </Box>
          ) : null}
          {item ? (
            <Box>
              <Box className="cursor-pointer text-xs hover:underline" sx={{ color: 'secondary.main' }} onClick={(): void => setShowRaw(!showRaw)}>
                {showRaw ? 'Hide' : 'Show'} raw data from SecOps
              </Box>
              {showRaw ? (
                <Box component="pre" className="mt-1 max-h-96 overflow-auto rounded p-2 text-xs whitespace-pre-wrap break-all" sx={{ bgcolor: 'action.hover', fontFamily: 'monospace' }}>
                  {JSON.stringify(item.data, null, 2)}
                </Box>
              ) : null}
            </Box>
          ) : null}

          <Section
            title="AI Analysis"
            action={
              canAnalyse ? (
                <CustomButton
                  label={latest ? 'Analyse again' : 'Analyse with AI'}
                  fullWidth={false}
                  startIcon={<AiIcon />}
                  isLoading={isAction || latest?.status === 'running'}
                  handleAction={async (): Promise<void> => {
                    await run('post', '/api/secops/analysis', {
                      customerId: props.customerId,
                      via: props.via,
                      kind: props.kind,
                      externalId: props.id
                    }, 'Starting AI analysis...');
                    await mutate();
                  }}
                />
              ) : null
            }
          >
            {latest ? (
              <AnalysisDetail id={latest.id} onRunQuery={props.onRunQuery} />
            ) : (
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                Not analysed yet. AgenticSOC reads the {props.kind} from SecOps (read-only), looks up the raw events and
                the other events of its entities, checks MISP and AbuseIPDB, and AI writes the verdict and the summary
                in the triage template (Playbook tab).
              </Box>
            )}
          </Section>
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Close" variant="text" fullWidth={false} handleAction={props.onClose} />
      </DialogActions>
    </Dialog>
  );
}

// ===== Tabs =====

function CasesTab(props: { customerId: string; via: SecopsViaChoice; onOpen: (id: string) => void }): ReactElement {
  const { run } = useTiAction();
  const [rows, setRows] = useState<ICaseRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [priority, setPriority] = useState('');
  const [stage, setStage] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    const response = await run<AnyRecord[]>('post', '/api/secops/cases', { customerId: props.customerId, via: props.via }, '', { silent: true });
    setLoading(false);
    if (response.isSuccess) setRows((response.data ?? []).map(toCase));
    else {
      setRows([]);
      setError(response.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.customerId, props.via]);
  useEffect(() => {
    void load();
  }, [load]);

  const options = (key: keyof ICaseRow) =>
    [...new Set((rows ?? []).map((row) => String(row[key])).filter(Boolean))].sort().map((value) => ({ value, label: labelCase(value) }));
  const filtered = (rows ?? []).filter(
    (row) =>
      (!priority || row.priority === priority) &&
      (!stage || row.stage === stage) &&
      (!status || row.status === status) &&
      includesText([row.title, row.id, row.assignee], search)
  );
  const columns: GridColDef<ICaseRow>[] = [
    { field: 'id', headerName: 'ID', width: 110 },
    {
      field: 'title',
      headerName: 'Case',
      flex: 1,
      minWidth: 280,
      renderCell: (params) => (
        <Box className="cursor-pointer py-2 font-bold hover:underline" onClick={(): void => props.onOpen(params.row.id)}>
          {params.row.title}
        </Box>
      )
    },
    { field: 'priority', headerName: 'Priority', width: 110, valueFormatter: (v: string | null) => labelCase(v) },
    { field: 'stage', headerName: 'Stage', width: 130, valueFormatter: (v: string | null) => labelCase(v) },
    { field: 'status', headerName: 'Status', width: 100, valueFormatter: (v: string | null) => labelCase(v) },
    { field: 'assignee', headerName: 'Assignee', width: 160 },
    { field: 'alertCount', headerName: 'Alerts', width: 80 },
    {
      field: 'createdAt',
      headerName: 'Created',
      type: 'string',
      width: 150,
      renderCell: (params) => <Box className="text-sm">{fmtDate(params.row.createdAt || null)}</Box>
    },
    {
      field: 'actions',
      type: 'actions',
      headerName: '',
      width: 60,
      getActions: (params: GridRowParams<ICaseRow>): ReactElement<GridActionsCellItemProps>[] => [
        <GridActionsCellItem key="open" icon={<ViewIcon />} label="Open" title="Open" onClick={(): void => props.onOpen(params.row.id)} />
      ]
    }
  ];

  return (
    <Box className="space-y-3">
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Title, ID, assignee" />
        <FilterSelect label="Priority" value={priority} onChange={setPriority} width={140} options={options('priority')} />
        <FilterSelect label="Stage" value={stage} onChange={setStage} width={140} options={options('stage')} />
        <FilterSelect label="Status" value={status} onChange={setStatus} width={130} options={options('status')} />
        <Box className="flex-1" />
        <CustomButton label="Refresh" variant="outlined" fullWidth={false} startIcon={<RefreshIcon />} isLoading={loading} handleAction={load} />
      </FilterBar>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <CustomTable columns={columns} data={filtered} isLoading={loading} />
    </Box>
  );
}

function AlertsTab(props: { customerId: string; via: SecopsViaChoice; onOpen: (id: string) => void }): ReactElement {
  const { run } = useTiAction();
  const [rows, setRows] = useState<IAlertRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [days, setDays] = useState('1');
  const [openOnly, setOpenOnly] = useState('true');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    const response = await run<AnyRecord[]>(
      'post',
      '/api/secops/alerts',
      { customerId: props.customerId, via: props.via, days: Number(days), openOnly: openOnly === 'true' },
      '',
      { silent: true }
    );
    setLoading(false);
    if (response.isSuccess) setRows((response.data ?? []).map(toAlert));
    else {
      setRows([]);
      setError(response.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.customerId, props.via, days, openOnly]);
  useEffect(() => {
    void load();
  }, [load]);

  const options = (key: keyof IAlertRow) =>
    [...new Set((rows ?? []).map((row) => String(row[key])).filter(Boolean))].sort().map((value) => ({ value, label: labelCase(value) }));
  const filtered = (rows ?? []).filter(
    (row) =>
      (!severity || row.severity === severity) &&
      (!status || row.status === status) &&
      includesText([row.title, row.id], search)
  );
  const columns: GridColDef<IAlertRow>[] = [
    {
      field: 'createdAt',
      headerName: 'Time',
      type: 'string',
      width: 150,
      renderCell: (params) => <Box className="text-sm">{fmtDate(params.row.createdAt || null)}</Box>
    },
    {
      field: 'title',
      headerName: 'Alert / rule',
      flex: 1,
      minWidth: 280,
      renderCell: (params) => (
        <Box className="cursor-pointer py-2 font-bold hover:underline" onClick={(): void => props.onOpen(params.row.id)}>
          {params.row.title}
        </Box>
      )
    },
    { field: 'severity', headerName: 'Severity', width: 110, valueFormatter: (v: string | null) => labelCase(v) },
    { field: 'status', headerName: 'Status', width: 120, valueFormatter: (v: string | null) => labelCase(v) },
    { field: 'verdict', headerName: 'Verdict', width: 130, valueFormatter: (v: string | null) => labelCase(v) },
    { field: 'id', headerName: 'ID', width: 200 },
    {
      field: 'actions',
      type: 'actions',
      headerName: '',
      width: 60,
      getActions: (params: GridRowParams<IAlertRow>): ReactElement<GridActionsCellItemProps>[] => [
        <GridActionsCellItem key="open" icon={<ViewIcon />} label="Open" title="Open" onClick={(): void => props.onOpen(params.row.id)} />
      ]
    }
  ];

  return (
    <Box className="space-y-3">
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Rule, ID" />
        <FilterSelect
          label="Time range"
          value={days}
          onChange={(value): void => setDays(value || '1')}
          width={150}
          options={['1', '3', '7', '14', '30'].map((d) => ({ value: d, label: `Last ${d} day(s)` }))}
        />
        <FilterSelect
          label="Show"
          value={openOnly}
          onChange={(value): void => setOpenOnly(value || 'false')}
          width={150}
          options={[{ value: 'true', label: 'Not closed' }]}
        />
        <FilterSelect label="Severity" value={severity} onChange={setSeverity} width={140} options={options('severity')} />
        <FilterSelect label="Status" value={status} onChange={setStatus} width={140} options={options('status')} />
        <Box className="flex-1" />
        <CustomButton label="Refresh" variant="outlined" fullWidth={false} startIcon={<RefreshIcon />} isLoading={loading} handleAction={load} />
      </FilterBar>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <CustomTable columns={columns} data={filtered} isLoading={loading} />
    </Box>
  );
}

function UdmTab(props: { customerId: string; via: SecopsViaChoice; query: string; setQuery: (query: string) => void }): ReactElement {
  const { hasPermission } = useSession();
  const canHunt = hasPermission('threat-hunting.manage');
  const { run } = useTiAction();
  const [days, setDays] = useState('1');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'search' | 'translate' | null>(null);
  const [result, setResult] = useState<IUdmSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [eventType, setEventType] = useState('');

  const search = async (): Promise<void> => {
    setBusy('search');
    setError(null);
    const response = await run<IUdmSearchResult>(
      'post',
      '/api/secops/udm',
      { customerId: props.customerId, via: props.via, query: props.query, days: Number(days) },
      '',
      { silent: true }
    );
    setBusy(null);
    if (response.isSuccess && response.data) setResult(response.data);
    else setError(response.message);
  };
  const translate = async (): Promise<void> => {
    setBusy('translate');
    const response = await run<{ query: string }>(
      'post',
      '/api/secops/translate',
      { customerId: props.customerId, via: props.via, text },
      '',
      { silent: true }
    );
    setBusy(null);
    if (response.isSuccess && response.data) {
      props.setQuery(response.data.query);
      toast.success(response.message, { autoClose: 2000 });
    } else setError(response.message);
  };
  const saveHunt = async (): Promise<void> => {
    await run('post', '/api/threat-hunting/hunt', {
      type: 'hypothesis',
      title: (text || 'UDM search').slice(0, 300),
      hypothesis: text.trim() || `Find activity matching this UDM search: ${props.query.trim().slice(0, 500)}`,
      customerId: props.customerId,
      secopsQuery: props.query
    });
  };

  const events = (result?.events ?? []).filter(
    (event) =>
      (!eventType || event.eventType === eventType) &&
      includesText(
        [event.principal ?? '', event.target ?? '', event.detail ?? '', event.product ?? ''],
        filter
      )
  );
  const eventTypes = [...new Set((result?.events ?? []).map((e) => e.eventType).filter((e): e is string => !!e))];

  return (
    <Box className="space-y-3">
      <Box className="flex gap-2">
        <TextField
          fullWidth
          size="small"
          label="Describe what to find (optional)"
          placeholder="e.g. PowerShell downloading files from the internet on servers"
          value={text}
          onChange={(event): void => setText(event.target.value)}
        />
        <Box className="w-48">
          <CustomButton
            label="Translate to UDM"
            variant="outlined"
            startIcon={<TranslateIcon />}
            isLoading={busy === 'translate'}
            isDisable={text.trim().length < 3}
            handleAction={translate}
          />
        </Box>
      </Box>
      <TextField
        fullWidth
        multiline
        minRows={4}
        label="UDM search query"
        value={props.query}
        onChange={(event): void => props.setQuery(event.target.value)}
        placeholder='metadata.event_type = "PROCESS_LAUNCH" AND principal.process.command_line = /powershell/ nocase'
        sx={{ '& textarea': { fontFamily: 'monospace', fontSize: 12 } }}
      />
      <FilterBar>
        <TextField select size="small" label="Time range" value={days} onChange={(event): void => setDays(event.target.value)} sx={{ minWidth: 150 }}>
          {['1', '3', '7', '14', '30'].map((d) => (
            <MenuItem key={d} value={d}>
              Last {d} day(s)
            </MenuItem>
          ))}
        </TextField>
        <CustomButton label="Search" fullWidth={false} startIcon={<RunIcon />} isLoading={busy === 'search'} isDisable={!props.query.trim()} handleAction={search} />
        {canHunt ? (
          <CustomButton label="Save as hunt" variant="outlined" fullWidth={false} startIcon={<AddIcon />} isDisable={!props.query.trim()} handleAction={saveHunt} />
        ) : null}
      </FilterBar>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {result ? (
        <Section title={`Results: ${result.hitCount}${result.moreAvailable ? '+' : ''} event(s)${result.via ? ` · via ${VIA_LABEL[result.via]}` : ''}`}>
          <Box className="space-y-2">
            <FilterBar>
              <SearchField value={filter} onChange={setFilter} placeholder="Host, user, IP, detail" />
              <FilterSelect label="Event type" value={eventType} onChange={setEventType} options={eventTypes.map((e) => ({ value: e, label: e }))} />
            </FilterBar>
            <UdmEventsTable events={events} raw={result.raw} />
          </Box>
        </Section>
      ) : null}
    </Box>
  );
}

function AnalysesTab(props: { customerId: string; onRunQuery: (query: string) => void; openId?: string | null }): ReactElement {
  const { data, isLoading } = useTiData<ISecopsAnalysis[]>('/api/secops/analysis', (latest) =>
    latest?.some((a) => a.status === 'running') ? 5000 : 0
  );
  const [kind, setKind] = useState('');
  const [verdict, setVerdict] = useState('');
  const [onlyClient, setOnlyClient] = useState(props.customerId ? 'true' : '');
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [open, setOpen] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    if (props.openId) setOpen({ id: props.openId, title: 'AI triage' });
  }, [props.openId]);

  const rows = (data ?? []).filter(
    (row) =>
      (onlyClient !== 'true' || row.customerId === props.customerId) &&
      (!source || (row.source ?? 'manual') === source) &&
      (!kind || row.kind === kind) &&
      (!verdict || row.result?.assessment?.verdict === verdict) &&
      includesText([row.title, row.externalId, row.result?.assessment?.summary ?? ''], search)
  );
  const columns: GridColDef<ISecopsAnalysis>[] = [
    {
      field: 'startedAt',
      headerName: 'Started',
      type: 'string',
      width: 150,
      renderCell: (params) => <Box className="text-sm">{fmtDate(params.row.startedAt)}</Box>
    },
    { field: 'customerName', headerName: 'Client', width: 150 },
    { field: 'kind', headerName: 'Type', width: 80 },
    {
      field: 'source',
      headerName: 'From',
      width: 100,
      valueGetter: (_value, row) => (row.source === 'playbook' ? 'Playbook' : row.source === 'auto' ? 'Automatic' : row.source === 'mdr' ? 'MDR' : 'Manual')
    },
    {
      field: 'title',
      headerName: 'Case / alert',
      flex: 1,
      minWidth: 260,
      renderCell: (params) => (
        <Box className="cursor-pointer py-2 font-bold hover:underline" onClick={(): void => setOpen({ id: params.row.id, title: params.row.title })}>
          {params.row.title}
        </Box>
      )
    },
    {
      field: 'verdict',
      headerName: 'Verdict',
      width: 190,
      valueGetter: (_value, row) => (row.result?.assessment ? VERDICT_LABEL[row.result.assessment.verdict] ?? row.result.assessment.verdict : ''),
      renderCell: (params) =>
        params.row.result?.assessment ? (
          <Chip size="small" color={VERDICT_COLOR[params.row.result.assessment.verdict] ?? 'default'} label={VERDICT_LABEL[params.row.result.assessment.verdict] ?? params.row.result.assessment.verdict} />
        ) : (
          <JobStatusChip status={params.row.status} error={params.row.error} />
        )
    },
    { field: 'tp', headerName: 'TP likelihood', width: 120, valueGetter: (_value, row) => row.result?.assessment?.true_positive_likelihood ?? '' },
    { field: 'confidence', headerName: 'Confidence', width: 110, valueGetter: (_value, row) => row.result?.assessment?.confidence ?? '' }
  ];

  return (
    <Box className="space-y-3">
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Title, ID, summary" />
        <FilterSelect label="Clients" value={onlyClient} onChange={setOnlyClient} width={170} options={[{ value: 'true', label: 'Selected client only' }]} />
        <FilterSelect label="Type" value={kind} onChange={setKind} width={120} options={[{ value: 'case', label: 'Case' }, { value: 'alert', label: 'Alert' }]} />
        <FilterSelect label="From" value={source} onChange={setSource} width={130} options={[{ value: 'playbook', label: 'Playbook' }, { value: 'auto', label: 'Automatic' }, { value: 'mdr', label: 'MDR' }, { value: 'manual', label: 'Manual' }]} />
        <FilterSelect label="Verdict" value={verdict} onChange={setVerdict} width={200} options={Object.entries(VERDICT_LABEL).map(([value, label]) => ({ value, label }))} />
      </FilterBar>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
      {open ? (
        <Dialog open onClose={(): void => setOpen(null)} fullWidth maxWidth="lg">
          <DialogTitle>{(data ?? []).find((a) => a.id === open.id)?.title ?? open.title}</DialogTitle>
          <DialogContent>
            <AnalysisDetail
              id={open.id}
              onRunQuery={(query): void => {
                setOpen(null);
                props.onRunQuery(query);
              }}
            />
          </DialogContent>
          <DialogActions>
            <CustomButton label="Close" variant="text" fullWidth={false} handleAction={(): void => setOpen(null)} />
          </DialogActions>
        </Dialog>
      ) : null}
    </Box>
  );
}

// ===== Page =====

function SecopsPageInner(): ReactElement {
  const { data: clients, isLoading } = useTiData<ISecopsClient[]>('/api/secops/client?scope=cases');
  const { run, isAction } = useTiAction();
  const [customerId, setCustomerId] = useState('');
  const [via, setVia] = useState<SecopsViaChoice>('auto');
  const [tab, setTab] = useState(0);
  const [query, setQuery] = useState('');
  const [item, setItem] = useState<{ kind: 'case' | 'alert'; id: string } | null>(null);
  const [test, setTest] = useState<ISecopsTest | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const triageId = useSearchParams()?.get('triage') ?? null;
  useEffect(() => {
    if (triageId) setTab(3);
  }, [triageId]);

  useEffect(() => {
    if (!customerId && clients?.length) setCustomerId(clients[0].id);
  }, [clients, customerId]);
  useEffect(() => {
    if (clients && !clients.length) setTab((current) => (current < 3 ? 3 : current));
  }, [clients]);
  const client = useMemo(() => (clients ?? []).find((c) => c.id === customerId) ?? null, [clients, customerId]);
  const effective = resolveVia(via, client);

  const runQuery = (udm: string): void => {
    setItem(null);
    setQuery(udm);
    setTab(2);
  };
  const testConnection = async (): Promise<void> => {
    setTestError(null);
    const response = await run<ISecopsTest>('post', `/api/secops/test/${customerId}`, { via }, 'Connecting to Google SecOps...');
    if (response.isSuccess && response.data) setTest(response.data);
    else setTestError(response.message);
  };

  return (
    <Box className="space-y-3">
      <TiBreadcrumbs items={['SecOps Cases & Alerts']} />
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        Read-only access to each client&apos;s Google SecOps, through Google&apos;s SecOps MCP server (Admin &gt; AI Provider &gt;
        MCP Connectors) or the Chronicle API with the client&apos;s service account key (Manage &gt; Customer, GET requests only).
        Choose it in Source; Auto uses MCP when the client has it, else the API. Cases come from the SOAR API (GET only) for clients
        mapped in Manage &gt; SOAR Connections, otherwise from MCP (the Chronicle API has no case reads). AgenticSOC does not
        change, comment on or close cases and alerts.
      </Box>
      {isLoading ? <CircularProgress size={24} /> : null}
      {clients && clients.length === 0 ? (
        <Alert severity="info">
          No customer has a Chronicle service account key, a Google SecOps MCP connection or a SOAR mapping yet. Add the key in
          Manage &gt; Customer (Chronicle), a connection in Admin &gt; AI Provider &gt; MCP Connectors (Google SecOps), or map the
          client to its SOAR Environment in Manage &gt; SOAR Connections. Without it, a triage sent by a playbook uses only the data
          the playbook sends (no raw log lookup or related-event search in SecOps).
        </Alert>
      ) : null}
      {clients ? (
        <>
          {clients.length ? (
          <FilterBar>
            <TextField select size="small" label="Client" value={customerId} onChange={(event): void => { setCustomerId(event.target.value); setVia('auto'); setTest(null); setTestError(null); }} sx={{ minWidth: 260 }}>
              {clients.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name} ({[c.caseSource === 'soar' ? 'cases: SOAR API' : null, c.hasMcp === false ? null : 'MCP', c.hasApi ? 'API' : null, c.region || null].filter(Boolean).join(' · ')})
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Source"
              value={via}
              onChange={(event): void => { setVia(event.target.value as SecopsViaChoice); setTest(null); setTestError(null); }}
              sx={{ minWidth: 220 }}
              helperText={effective ? `Using ${VIA_LABEL[effective]}` : 'Not available for this client'}
            >
              <MenuItem value="auto">Auto</MenuItem>
              <MenuItem value="mcp" disabled={client?.hasMcp === false}>SecOps MCP</MenuItem>
              <MenuItem value="api" disabled={!client?.hasApi}>Chronicle API (GET only)</MenuItem>
            </TextField>
            <CustomButton label="Test connection" variant="outlined" fullWidth={false} startIcon={<TestIcon />} isLoading={isAction} handleAction={testConnection} />
          </FilterBar>
          ) : null}
          {testError ? <Alert severity="error">{testError}</Alert> : null}
          {test ? (
            <Alert severity="success" onClose={(): void => setTest(null)}>
              <Box className="space-y-1 text-sm">
                <Box>
                  {test.via === 'api' ? (
                    <>
                      Connected to the Chronicle API <b>{test.endpoint}</b> (read-only: GET requests only).
                    </>
                  ) : (
                    <>
                      Connected to <b>{test.endpoint}</b> - {test.toolCount} tool(s).
                    </>
                  )}
                </Box>
                <Box>
                  {Object.entries(test.operations).map(([op, tool]) => (
                    <Chip key={op} size="small" className="mr-1 mb-1" color={tool ? 'success' : 'default'} variant={tool ? 'filled' : 'outlined'} label={`${op}: ${tool ?? (test.via === 'api' ? (op === 'translateUdm' ? 'AI provider' : 'SOAR API / MCP only') : 'not available')}`} />
                  ))}
                </Box>
              </Box>
            </Alert>
          ) : null}
          <Tabs value={tab} onChange={(_event, value: number): void => setTab(value)} textColor="secondary" indicatorColor="secondary">
            <Tab label="Cases" />
            <Tab label="Alerts" />
            <Tab label="UDM Search" />
            <Tab label="AI Analyses" />
            <Tab label="Playbook" />
          </Tabs>
          {tab === 3 ? (
            <AnalysesTab customerId={customerId} onRunQuery={runQuery} openId={triageId} />
          ) : tab === 4 ? (
            <PlaybookTab />
          ) : customerId ? (
            tab === 0 ? (
              <CasesTab key={`${customerId}:${via}`} customerId={customerId} via={via} onOpen={(id): void => setItem({ kind: 'case', id })} />
            ) : tab === 1 ? (
              <AlertsTab key={`${customerId}:${via}`} customerId={customerId} via={via} onOpen={(id): void => setItem({ kind: 'alert', id })} />
            ) : tab === 2 ? (
              <UdmTab customerId={customerId} via={via} query={query} setQuery={setQuery} />
            ) : null
          ) : (
            <Alert severity="info">
              {tab === 0
                ? 'Cases lists the SOAR cases of the selected client, live from its Google SecOps.'
                : tab === 1
                  ? 'Alerts lists the SIEM alerts (detections) of the selected client, live from its Google SecOps.'
                  : 'UDM Search runs a UDM query in the selected client\'s Google SecOps and shows the events.'}{' '}
              It needs SecOps access for the client: a Chronicle service account key (Manage &gt; Customer) or a Google SecOps MCP
              connection (Admin &gt; AI Provider &gt; MCP Connectors). No client has one yet, so there is nothing to show. The same
              access lets the AI triage read alerts and search related events.
            </Alert>
          )}
          {item && customerId ? (
            <ItemDialog customerId={customerId} via={via} kind={item.kind} id={item.id} onClose={(): void => setItem(null)} onRunQuery={runQuery} />
          ) : null}
        </>
      ) : null}
    </Box>
  );
}

export default function SecopsPage(): ReactElement {
  return (
    <Suspense fallback={<CircularProgress size={24} />}>
      <SecopsPageInner />
    </Suspense>
  );
}
