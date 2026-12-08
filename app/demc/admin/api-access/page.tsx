'use client';

import CustomTable from '@/components/custom/CustomTable';
import { copyText } from '@/components/threat-intel/TiShared';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { API_ENDPOINTS, API_SCOPES, ApiScope, INCIDENT_FIELDS } from '@/utils/api-scopes';
import {
  Add as AddIcon,
  ContentCopy as CopyIcon,
  DeleteOutlined as DeleteIcon,
  NavigateNext as NavigateNextIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip
} from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import { ReactElement, useEffect, useState } from 'react';

interface IApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiScope[];
  customerId: string | null;
  client: string | null;
  expiresAt: string | null;
  isActive: boolean;
  expired: boolean;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  useCount: number;
  createdBy: string | null;
  createdAt: string;
}
interface IApiLog {
  id: string;
  key: string | null;
  method: string;
  path: string;
  statusCode: number;
  ms: number;
  ipAddress: string | null;
  message: string | null;
  createdAt: string;
}

const EXPIRY_OPTIONS = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '1 year' },
  { value: '', label: 'Never' }
];

function CodeBlock(props: { code: string }): ReactElement {
  const { t } = useI18n();
  return (
    <Box className="relative">
      <Box
        component="pre"
        className="overflow-x-auto rounded-lg p-3 pr-10 text-xs"
        sx={{ bgcolor: 'action.hover', fontFamily: 'monospace', whiteSpace: 'pre' }}
      >
        {props.code}
      </Box>
      <Tooltip title={t('Copy')}>
        <IconButton size="small" className="!absolute top-1 right-1" onClick={(): Promise<void> => copyText(props.code)}>
          <CopyIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  );
}

function CreateKeyDialog(props: {
  open: boolean;
  clients: { id: string; name: string }[];
  onClose: () => void;
  onCreated: (key: string) => void;
}): ReactElement {
  const { t } = useI18n();
  const { run } = useTiAction();
  const [name, setName] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [expiry, setExpiry] = useState('365');
  const [scopes, setScopes] = useState<ApiScope[]>(['incidents:write']);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (props.open) {
      setName('');
      setCustomerId('');
      setExpiry('365');
      setScopes(['incidents:write']);
    }
  }, [props.open]);

  const create = async (): Promise<void> => {
    setSaving(true);
    const response = await run<{ id: string; key: string }>(
      'post',
      '/api/api-key',
      {
        name,
        customerId: customerId || null,
        scopes,
        expiresAt: expiry ? new Date(Date.now() + Number(expiry) * 86_400_000).toISOString() : null
      },
      'Creating the key...'
    );
    setSaving(false);
    if (response.isSuccess && response.data) props.onCreated(response.data.key);
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('Create API key')}</DialogTitle>
      <DialogContent dividers className="space-y-3">
        <TextField
          label={t('Name')}
          value={name}
          onChange={(e): void => setName(e.target.value)}
          fullWidth
          autoFocus
          helperText={t('Who or what uses it, for example "SOAR playbook" or "Grafana".')}
          slotProps={{ htmlInput: { maxLength: 100 } }}
        />
        <TextField
          select
          label={t('Client')}
          value={customerId}
          onChange={(e): void => setCustomerId(e.target.value)}
          fullWidth
          helperText={t('A key tied to a client can only read and send that client\'s data.')}
        >
          <MenuItem value="">
            <em>{t('All clients')}</em>
          </MenuItem>
          {props.clients.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField select label={t('Expires after')} value={expiry} onChange={(e): void => setExpiry(e.target.value)} fullWidth>
          {EXPIRY_OPTIONS.map((o) => (
            <MenuItem key={o.value} value={o.value}>
              {t(o.label)}
            </MenuItem>
          ))}
        </TextField>
        <Box>
          <Box className="mb-1 text-sm font-semibold">{t('Scopes')}</Box>
          {API_SCOPES.map((s) => (
            <Box key={s.scope}>
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    checked={scopes.includes(s.scope)}
                    onChange={(e): void =>
                      setScopes(e.target.checked ? [...scopes, s.scope] : scopes.filter((x) => x !== s.scope))
                    }
                  />
                }
                label={
                  <Box className="text-sm">
                    <b>{t(s.label)}</b> <code className="text-xs">{s.scope}</code>
                    <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                      {t(s.help)}
                    </Box>
                  </Box>
                }
              />
            </Box>
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>{t('Cancel')}</Button>
        <Button variant="contained" color="secondary" loading={saving} disabled={!name.trim() || !scopes.length} onClick={create}>
          {t('Create')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Docs(props: { origin: string }): ReactElement {
  const { t } = useI18n();
  const base = props.origin;
  const postExample = `curl -X POST "${base}/api/v1/incidents" \\
  -H "Authorization: Bearer demc_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
  "incidents": [{
    "externalId": "SOC-1234",
    "title": "Malware detected on finance laptop",
    "customerId": "ACME",
    "priority": "P2",
    "verdict": "true_positive",
    "useCase": "Malware",
    "ruleName": "EDR malware detection not remediated",
    "logSource": "CS_EDR",
    "firstEventAt": "2026-12-01T02:10:00Z",
    "detectedAt": "2026-12-01T02:22:00Z",
    "acknowledgedAt": "2026-12-01T02:27:00Z",
    "notifiedAt": "2026-12-01T02:51:00Z",
    "remediatedAt": "2026-12-01T09:40:00Z",
    "closedAt": "2026-12-01T20:05:00Z",
    "isClosed": true
  }]
}'`;
  const getExample = `curl "${base}/api/v1/metrics?days=30" \\
  -H "Authorization: Bearer demc_YOUR_KEY"`;
  const response = `{
  "isSuccess": true,
  "message": "1 created, 0 updated, 0 rejected.",
  "data": { "created": 1, "updated": 0, "rejected": 0, "errors": [] }
}`;
  return (
    <Box className="space-y-4">
      <Paper variant="outlined" className="space-y-2 p-4" sx={{ borderRadius: 3 }}>
        <Box className="font-semibold">{t('How it works')}</Box>
        <Box component="ul" className="list-disc space-y-1 pl-5 text-sm">
          <li>
            {t('Base URL')}: <code>{base}/api/v1</code>
          </li>
          <li>
            {t('Send the key in the Authorization header')}: <code>Authorization: Bearer demc_…</code> {t('or')}{' '}
            <code>X-API-Key: demc_…</code>
          </li>
          <li>{t('Every answer is JSON: { isSuccess, message, data }. Errors use the HTTP status (400, 401, 403, 404, 429).')}</li>
          <li>{t('At most 120 requests a minute per key. Times in SOC metrics are in minutes, rates in percent.')}</li>
          <li>
            {t('The public address may sit behind Cloudflare Access. Callers outside it need a Cloudflare service token, or a route that skips Access for /api/v1.')}
          </li>
        </Box>
      </Paper>

      <Paper variant="outlined" className="overflow-x-auto p-2" sx={{ borderRadius: 3 }}>
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-left" style={{ opacity: 0.7 }}>
              <th className="p-2 font-medium">{t('Method')}</th>
              <th className="p-2 font-medium">{t('Path')}</th>
              <th className="p-2 font-medium">{t('Scope')}</th>
              <th className="p-2 font-medium">{t('What it does')}</th>
            </tr>
          </thead>
          <tbody>
            {API_ENDPOINTS.map((e) => (
              <tr key={`${e.method} ${e.path}`} className="border-t align-top" style={{ borderColor: 'rgba(128,128,128,0.2)' }}>
                <td className="p-2">
                  <Chip
                    size="small"
                    label={e.method}
                    color={e.method === 'GET' ? 'info' : e.method === 'POST' ? 'success' : 'error'}
                    variant="outlined"
                  />
                </td>
                <td className="p-2">
                  <code>{e.path}</code>
                </td>
                <td className="p-2">{e.scope ? <code>{e.scope}</code> : t('any key')}</td>
                <td className="p-2">
                  {t(e.summary)}
                  {e.params ? (
                    <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                      {e.params}
                    </Box>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Paper>

      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        <Paper variant="outlined" className="space-y-2 p-4" sx={{ borderRadius: 3 }}>
          <Box className="font-semibold">{t('Send incidents for SOC Metrics')}</Box>
          <CodeBlock code={postExample} />
          <Box className="text-sm font-semibold">{t('Answer')}</Box>
          <CodeBlock code={response} />
        </Paper>
        <Paper variant="outlined" className="space-y-2 p-4" sx={{ borderRadius: 3 }}>
          <Box className="font-semibold">{t('Incident fields')}</Box>
          <table className="w-full text-sm">
            <tbody>
              {INCIDENT_FIELDS.map((f) => (
                <tr key={f.name} className="border-t align-top" style={{ borderColor: 'rgba(128,128,128,0.2)' }}>
                  <td className="py-1.5 pr-2">
                    <code className="text-xs">{f.name}</code>
                    {f.required ? (
                      <Box component="span" className="ml-1 text-xs" sx={{ color: 'error.main' }}>
                        *
                      </Box>
                    ) : null}
                  </td>
                  <td className="py-1.5">{t(f.help)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Box className="pt-2 font-semibold">{t('Read SOC metrics')}</Box>
          <CodeBlock code={getExample} />
        </Paper>
      </Box>
    </Box>
  );
}

function Logs(): ReactElement {
  const { t, locale } = useI18n();
  const { data, isLoading } = useTiData<IApiLog[]>('/api/api-key/logs', () => 30_000);
  const columns: GridColDef<IApiLog>[] = [
    {
      field: 'createdAt',
      headerName: 'Time',
      width: 170,
      valueFormatter: (v: string) => new Date(v).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium' })
    },
    { field: 'key', headerName: 'Key', width: 220 },
    { field: 'method', headerName: 'Method', width: 90 },
    { field: 'path', headerName: 'Path', flex: 1, minWidth: 200 },
    {
      field: 'statusCode',
      headerName: 'Status',
      width: 90,
      renderCell: (p) => (
        <Chip size="small" variant="outlined" label={p.row.statusCode} color={p.row.statusCode < 300 ? 'success' : p.row.statusCode < 500 ? 'warning' : 'error'} />
      )
    },
    { field: 'ms', headerName: 'ms', width: 80 },
    { field: 'ipAddress', headerName: 'IP address', width: 140 },
    { field: 'message', headerName: 'Message', width: 260 }
  ];
  return (
    <Box className="space-y-2">
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t('The latest 300 requests. Requests are kept for 30 days.')}
      </Box>
      <CustomTable columns={columns} data={data ?? []} isLoading={isLoading} />
    </Box>
  );
}

export default function ApiAccessPage(): ReactElement {
  const { t, locale } = useI18n();
  const { run } = useTiAction();
  const [tab, setTab] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');
  const { data, isLoading, mutate } = useTiData<{ keys: IApiKeyRow[]; clients: { id: string; name: string }[] }>('/api/api-key');

  useEffect(() => setOrigin(window.location.origin), []);

  const toggle = async (row: IApiKeyRow): Promise<void> => {
    await run('put', `/api/api-key/${row.id}`, { isActive: !row.isActive }, row.isActive ? 'Disabling...' : 'Enabling...');
    await mutate();
  };
  const revoke = async (row: IApiKeyRow): Promise<void> => {
    if (!window.confirm(t('Revoke "{name}"? Anything using it stops working at once.', { name: row.name }))) return;
    await run('delete', `/api/api-key/${row.id}`, {}, 'Revoking...');
    await mutate();
  };

  const fmt = (iso: string | null): string => (iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '-');
  const columns: GridColDef<IApiKeyRow>[] = [
    {
      field: 'actions',
      headerName: 'Action',
      width: 110,
      sortable: false,
      renderCell: (p) => (
        <Box className="flex items-center">
          <Tooltip title={t(p.row.isActive ? 'Disable' : 'Enable')}>
            <Switch size="small" color="secondary" checked={p.row.isActive} onChange={(): Promise<void> => toggle(p.row)} />
          </Tooltip>
          <Tooltip title={t('Revoke')}>
            <IconButton size="small" color="error" onClick={(): Promise<void> => revoke(p.row)}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      )
    },
    { field: 'name', headerName: 'Name', width: 180 },
    { field: 'prefix', headerName: 'Key', width: 140, renderCell: (p) => <code>{p.row.prefix}…</code> },
    {
      field: 'status',
      headerName: 'Status',
      width: 110,
      valueGetter: (_v, row) => (row.expired ? t('Expired') : row.isActive ? t('Active') : t('Disabled')),
      renderCell: (p) => (
        <Chip size="small" variant="outlined" label={p.value as string} color={p.row.expired ? 'error' : p.row.isActive ? 'success' : 'default'} />
      )
    },
    {
      field: 'scopes',
      headerName: 'Scopes',
      flex: 1,
      minWidth: 260,
      valueGetter: (_v, row) => row.scopes.join(', '),
      renderCell: (p) => (
        <Box className="flex flex-wrap gap-0.5 py-1">
          {p.row.scopes.map((s) => (
            <Chip key={s} size="small" label={s} />
          ))}
        </Box>
      )
    },
    { field: 'client', headerName: 'Client', width: 140, valueGetter: (_v, row) => row.client ?? t('All clients') },
    { field: 'expiresAt', headerName: 'Expires', width: 160, valueFormatter: (v: string | null) => (v ? fmt(v) : t('Never')) },
    { field: 'lastUsedAt', headerName: 'Last used', width: 160, valueFormatter: (v: string | null) => fmt(v) },
    { field: 'lastUsedIp', headerName: 'Last IP', width: 130 },
    { field: 'useCount', headerName: 'Requests', width: 100 },
    { field: 'createdBy', headerName: 'Created by', width: 140 },
    { field: 'createdAt', headerName: 'Created at', width: 160, valueFormatter: (v: string) => fmt(v) }
  ];

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Admin</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>API Access</T>
        </Box>
      </Breadcrumbs>
      <Box className="flex flex-wrap items-end justify-between gap-2">
        <Box>
          <Box className="text-2xl font-bold">{t('API Access')}</Box>
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            {t('Keys for other systems to send data to AgenticSOC or read it. A key is shown once, when it is created.')}
          </Box>
        </Box>
        <Button variant="contained" color="secondary" startIcon={<AddIcon />} onClick={(): void => setCreateOpen(true)}>
          {t('Create API key')}
        </Button>
      </Box>

      {newKey ? (
        <Alert severity="success" onClose={(): void => setNewKey(null)}>
          <Box className="font-semibold">{t('Copy the key now. It is not shown again.')}</Box>
          <Box className="mt-1 flex items-center gap-1">
            <code className="rounded px-2 py-1 text-sm break-all" style={{ background: 'rgba(0,0,0,0.06)' }}>
              {newKey}
            </code>
            <IconButton size="small" onClick={(): Promise<void> => copyText(newKey)}>
              <CopyIcon fontSize="small" />
            </IconButton>
          </Box>
        </Alert>
      ) : null}

      <Tabs value={tab} onChange={(_e, v: number): void => setTab(v)} textColor="secondary" indicatorColor="secondary">
        <Tab label={t('Keys')} />
        <Tab label={t('Documentation')} />
        <Tab label={t('Request log')} />
      </Tabs>
      {tab === 0 ? (
        <CustomTable columns={columns} data={data?.keys ?? []} isLoading={isLoading} initialStateColumnVisibility={{ createdAt: false, lastUsedIp: false }} />
      ) : tab === 1 ? (
        <Docs origin={origin} />
      ) : (
        <Logs />
      )}

      <CreateKeyDialog
        open={createOpen}
        clients={data?.clients ?? []}
        onClose={(): void => setCreateOpen(false)}
        onCreated={(key): void => {
          setCreateOpen(false);
          setNewKey(key);
          void mutate();
        }}
      />
    </Box>
  );
}
