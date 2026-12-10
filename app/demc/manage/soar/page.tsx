'use client';

import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Lock as LockIcon,
  NavigateNext as NavigateNextIcon,
  NetworkCheck as TestIcon
} from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip
} from '@mui/material';
import { ReactElement, useState } from 'react';

interface ISoarInstanceRow {
  id: string;
  name: string;
  url: string;
  baseUrl: string;
  hasKey: boolean;
  isActive: boolean;
  lastTestedAt: string | null;
  lastTestSuccess: boolean | null;
  lastTestMessage: string | null;
  capabilities: { environments?: string[]; fullDetails?: boolean | null } | null;
  clients: number;
}

interface ISoarClientRow {
  id: string;
  code: string;
  name: string;
  mapping: { instanceId: string; environments: string[]; isActive: boolean; updatedAt: string } | null;
}

interface ISoarData {
  readOnly: string;
  instances: ISoarInstanceRow[];
  clients: ISoarClientRow[];
}

function InstanceDialog(props: { row: ISoarInstanceRow | 'new' | null; onClose: (saved: boolean) => void }): ReactElement {
  const { t } = useI18n();
  const { run, isAction } = useTiAction();
  const editing = props.row && props.row !== 'new' ? props.row : null;
  const [form, setForm] = useState({ name: editing?.name ?? '', url: editing?.url ?? '', appKey: '', isActive: editing?.isActive ?? true });
  if (!props.row) return <></>;
  const save = async (): Promise<void> => {
    const response = editing
      ? await run('put', '/api/soar', { id: editing.id, ...form })
      : await run('post', '/api/soar', form);
    if (response.isSuccess) props.onClose(true);
  };
  return (
    <Dialog open onClose={(): void => props.onClose(false)} maxWidth="sm" fullWidth>
      <DialogTitle>{editing ? t('Edit SOAR instance') : t('Add SOAR instance')}</DialogTitle>
      <DialogContent className="space-y-3 !pt-2">
        <TextField fullWidth size="small" label={t('Name')} value={form.name} onChange={(e): void => setForm({ ...form, name: e.target.value })} />
        <TextField
          fullWidth
          size="small"
          label={t('SOAR URL')}
          placeholder="https://example.siemplify-soar.com"
          helperText={t('The full https address, or only the instance name before .siemplify-soar.com.')}
          value={form.url}
          onChange={(e): void => setForm({ ...form, url: e.target.value })}
        />
        <TextField
          fullWidth
          size="small"
          type="password"
          autoComplete="new-password"
          label={editing ? t('AppKey (leave empty to keep the stored key)') : t('AppKey')}
          helperText={t('Stored encrypted and never shown again. Use a key of a SOAR user with read access only.')}
          value={form.appKey}
          onChange={(e): void => setForm({ ...form, appKey: e.target.value })}
        />
        <FormControlLabel control={<Switch checked={form.isActive} onChange={(e): void => setForm({ ...form, isActive: e.target.checked })} />} label={t('Active')} />
      </DialogContent>
      <DialogActions>
        <Button onClick={(): void => props.onClose(false)}>{t('Cancel')}</Button>
        <Button variant="contained" color="secondary" loading={isAction} disabled={!form.name || !form.url || (!editing && !form.appKey)} onClick={save}>
          {t('Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ClientDialog(props: { client: ISoarClientRow | null; instances: ISoarInstanceRow[]; onClose: (saved: boolean) => void }): ReactElement {
  const { t } = useI18n();
  const { run, isAction } = useTiAction();
  const m = props.client?.mapping;
  const [instanceId, setInstanceId] = useState(m?.instanceId ?? props.instances[0]?.id ?? '');
  const [environments, setEnvironments] = useState<string[]>(m?.environments ?? []);
  const [isActive, setIsActive] = useState(m?.isActive ?? true);
  if (!props.client) return <></>;
  const seen = props.instances.find((i) => i.id === instanceId)?.capabilities?.environments ?? [];
  const save = async (): Promise<void> => {
    const response = await run('put', '/api/soar/clients', { customerId: props.client!.id, instanceId, environments, isActive });
    if (response.isSuccess) props.onClose(true);
  };
  return (
    <Dialog open onClose={(): void => props.onClose(false)} maxWidth="sm" fullWidth>
      <DialogTitle>
        {t('SOAR for')} {props.client.name}
      </DialogTitle>
      <DialogContent className="space-y-3 !pt-2">
        <TextField select fullWidth size="small" label={t('SOAR instance')} value={instanceId} onChange={(e): void => setInstanceId(e.target.value)}>
          {props.instances.map((i) => (
            <MenuItem key={i.id} value={i.id}>
              {i.name}
            </MenuItem>
          ))}
        </TextField>
        <Autocomplete
          multiple
          freeSolo
          options={seen}
          value={environments}
          onChange={(_e, value): void => setEnvironments(value.map((v) => v.trim()).filter(Boolean))}
          renderInput={(params): ReactElement => (
            <TextField
              {...params}
              size="small"
              label={t('SOAR Environment(s)')}
              helperText={t('Only cases of these Environments are read for this client. Type a name and press Enter; names seen in the last test are suggested.')}
            />
          )}
        />
        <FormControlLabel control={<Switch checked={isActive} onChange={(e): void => setIsActive(e.target.checked)} />} label={t('Read this client’s cases from SOAR')} />
      </DialogContent>
      <DialogActions>
        <Button onClick={(): void => props.onClose(false)}>{t('Cancel')}</Button>
        <Button variant="contained" color="secondary" loading={isAction} disabled={!instanceId || !environments.length} onClick={save}>
          {t('Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function SoarConnectionsPage(): ReactElement {
  const { t, locale } = useI18n();
  const { hasPermission } = useSession();
  const canManage = hasPermission('soar.manage');
  const { run } = useTiAction();
  const { data, mutate, isLoading } = useTiData<ISoarData>('/api/soar');
  const [instanceDialog, setInstanceDialog] = useState<ISoarInstanceRow | 'new' | null>(null);
  const [clientDialog, setClientDialog] = useState<ISoarClientRow | null>(null);
  const [testing, setTesting] = useState('');

  const test = async (id: string): Promise<void> => {
    setTesting(id);
    await run('post', `/api/soar/test/${id}`, {}, t('Testing the SOAR connection (GET only)...'));
    setTesting('');
    await mutate();
  };
  const removeInstance = async (row: ISoarInstanceRow): Promise<void> => {
    if (!window.confirm(t('Remove {name} and its client mappings?', { name: row.name }))) return;
    const response = await run('delete', `/api/soar?id=${row.id}`, undefined, t('Removing...'));
    if (response.isSuccess) await mutate();
  };
  const removeMapping = async (row: ISoarClientRow): Promise<void> => {
    if (!window.confirm(t('Stop reading the cases of {name} from SOAR?', { name: row.name }))) return;
    const response = await run('delete', `/api/soar/clients?customerId=${row.id}`, undefined, t('Removing...'));
    if (response.isSuccess) await mutate();
  };
  const instanceName = (id: string): string => data?.instances.find((i) => i.id === id)?.name ?? '-';

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Manage</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>SOAR Connections</T>
        </Box>
      </Breadcrumbs>
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t(
          'Google SecOps SOAR (Siemplify) API for cases, case alerts, events and comments. One SOAR instance can serve several clients: each client reads only the cases of its own SOAR Environment(s). Clients mapped here use SOAR for SecOps Cases & Alerts, the SOC Metrics case sync, AI triage and AI Chat; other clients keep the SecOps MCP connection.'
        )}
      </Box>
      <Alert severity="info" icon={<LockIcon fontSize="small" />}>
        {t(
          'Read-only: AgenticSOC only sends GET requests to SOAR. POST, PUT, PATCH and DELETE are blocked before they are sent; a write needs approval first.'
        )}
      </Alert>
      {isLoading && !data ? <LinearProgress /> : null}

      <Paper variant="outlined" className="p-3">
        <Box className="mb-2 flex items-center">
          <Box className="text-sm font-semibold">{t('SOAR instances')}</Box>
          <Box className="flex-1" />
          {canManage ? (
            <Button size="small" variant="contained" color="secondary" startIcon={<AddIcon />} onClick={(): void => setInstanceDialog('new')}>
              {t('Add')}
            </Button>
          ) : null}
        </Box>
        {data?.instances.length ? (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('Name')}</TableCell>
                <TableCell>{t('URL')}</TableCell>
                <TableCell>{t('Clients')}</TableCell>
                <TableCell>{t('Last test')}</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {data.instances.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <Box className="font-semibold">{row.name}</Box>
                    {!row.isActive ? <Chip size="small" label={t('Off')} /> : null}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{row.baseUrl}</TableCell>
                  <TableCell>{row.clients}</TableCell>
                  <TableCell sx={{ maxWidth: 420 }}>
                    {row.lastTestedAt ? (
                      <Box className="text-xs">
                        <Chip
                          size="small"
                          color={row.lastTestSuccess ? 'success' : 'error'}
                          variant="outlined"
                          label={row.lastTestSuccess ? t('OK') : t('Failed')}
                          sx={{ mr: 1 }}
                        />
                        {new Date(row.lastTestedAt).toLocaleString(locale)}
                        <Box sx={{ color: 'text.secondary' }}>{row.lastTestMessage}</Box>
                      </Box>
                    ) : (
                      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                        {t('Not tested yet')}
                      </Box>
                    )}
                  </TableCell>
                  <TableCell align="right" className="whitespace-nowrap">
                    {canManage ? (
                      <>
                        <Tooltip title={t('Test (GET only)')}>
                          <span>
                            <IconButton size="small" aria-label={t('Test (GET only)')} disabled={!!testing} onClick={(): Promise<void> => test(row.id)}>
                              <TestIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip title={t('Edit')}>
                          <IconButton size="small" aria-label={t('Edit')} onClick={(): void => setInstanceDialog(row)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t('Remove')}>
                          <IconButton size="small" color="error" aria-label={t('Remove')} onClick={(): Promise<void> => removeInstance(row)}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : data ? (
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            {t('No SOAR instance yet.')}
          </Box>
        ) : null}
      </Paper>

      <Paper variant="outlined" className="p-3">
        <Box className="mb-2 text-sm font-semibold">{t('Clients and SOAR Environments')}</Box>
        {data ? (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('Client')}</TableCell>
                <TableCell>{t('SOAR instance')}</TableCell>
                <TableCell>{t('SOAR Environment(s)')}</TableCell>
                <TableCell>{t('Cases from')}</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {data.clients.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <Box className="font-semibold">{row.name}</Box>
                    <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                      {row.code}
                    </Box>
                  </TableCell>
                  <TableCell>{row.mapping ? instanceName(row.mapping.instanceId) : '-'}</TableCell>
                  <TableCell>
                    <Box className="flex flex-wrap gap-1">
                      {(row.mapping?.environments ?? []).map((e) => (
                        <Chip key={e} size="small" variant="outlined" label={e} />
                      ))}
                    </Box>
                  </TableCell>
                  <TableCell>
                    {row.mapping?.isActive ? <Chip size="small" color="success" variant="outlined" label="SOAR API" /> : <Chip size="small" label={t('SecOps MCP (if connected)')} />}
                  </TableCell>
                  <TableCell align="right" className="whitespace-nowrap">
                    {canManage ? (
                      <>
                        <Tooltip title={data.instances.length ? t('Edit') : t('Add a SOAR instance first')}>
                          <span>
                            <IconButton size="small" aria-label={t('Edit')} disabled={!data.instances.length} onClick={(): void => setClientDialog(row)}>
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        {row.mapping ? (
                          <Tooltip title={t('Remove')}>
                            <IconButton size="small" color="error" aria-label={t('Remove')} onClick={(): Promise<void> => removeMapping(row)}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        ) : null}
                      </>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </Paper>

      {instanceDialog ? (
        <InstanceDialog
          row={instanceDialog}
          onClose={(saved): void => {
            setInstanceDialog(null);
            if (saved) void mutate();
          }}
        />
      ) : null}
      {clientDialog && data ? (
        <ClientDialog
          client={clientDialog}
          instances={data.instances}
          onClose={(saved): void => {
            setClientDialog(null);
            if (saved) void mutate();
          }}
        />
      ) : null}
    </Box>
  );
}
