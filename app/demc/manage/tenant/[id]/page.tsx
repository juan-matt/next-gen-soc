'use client';

import { T, useI18n } from '@/i18n';
import CustomTable from '@/components/custom/CustomTable';
import {
  Dot,
  duration,
  ITenantHost,
  ITenantSummary,
  since,
  SlaWindow,
  slaColor,
  slaText,
  Stat,
  tenantDot,
  WINDOWS,
  WindowToggle
} from '@/components/tenant/tenant-ui';
import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import {
  Edit as EditIcon,
  NavigateNext as NavigateNextIcon,
  OpenInNew as OpenIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  MenuItem,
  TextField,
  Tooltip
} from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ReactElement, useEffect, useMemo, useState } from 'react';

type StatusFilter = 'all' | 'down' | 'up' | 'unmonitored' | 'below';

export default function TenantDetailPage(): ReactElement {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const router = useRouter();
  const { hasPermission } = useSession();
  const { t, locale } = useI18n();
  const canEdit = hasPermission('customer.manage');
  const { run } = useTiAction();
  const [range, setRange] = useState<SlaWindow>('7d');
  const [source, setSource] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState('');

  useEffect((): void => {
    const value = new URLSearchParams(window.location.search).get('window');
    if (value && (WINDOWS as readonly string[]).includes(value)) setRange(value as SlaWindow);
  }, []);

  const { data, isLoading, mutate } = useTiData<{ days: number; tenant: ITenantSummary; hosts: ITenantHost[] }>(
    id ? `/api/tenant/${id}?window=${range}` : null,
    () => 60_000
  );
  const tenant = data?.tenant;
  const hosts = useMemo(
    () =>
      (data?.hosts ?? []).filter(
        (h) =>
          (source === 'all' || (h.logType ?? '(no log type)') === source) &&
          (status === 'all' ||
            (status === 'below' ? h.sla != null && h.sla < (tenant?.slaTarget ?? 99) : h.status === status))
      ),
    [data, source, status, tenant]
  );

  const columns = useMemo<GridColDef<ITenantHost>[]>(
    () => [
      {
        field: 'status',
        headerName: 'Status',
        minWidth: 110,
        renderCell: (p: GridRenderCellParams<ITenantHost>): ReactElement => (
          <Box className="flex h-full items-center gap-1.5">
            <Dot color={p.row.status === 'down' ? 'error.main' : p.row.status === 'up' ? 'success.main' : 'text.disabled'} />
            {t(p.row.status === 'down' ? 'Down' : p.row.status === 'up' ? 'Up' : 'Unmonitored')}
          </Box>
        )
      },
      { field: 'hostname', headerName: 'Hostname', minWidth: 200, valueGetter: (_v: never, r: ITenantHost) => r.hostname ?? '-' },
      { field: 'ipAddress', headerName: 'IP Address', minWidth: 140 },
      { field: 'logType', headerName: 'Log Type', minWidth: 180 },
      {
        field: 'product',
        headerName: 'Product',
        minWidth: 180,
        valueGetter: (_v: never, r: ITenantHost) => [r.vendor, r.product].filter(Boolean).join(' ') || '-'
      },
      {
        type: 'number',
        field: 'sla',
        headerName: `SLA ${t(range)}`,
        minWidth: 110,
        renderCell: (p: GridRenderCellParams<ITenantHost>): ReactElement => (
          <Box component="span" sx={{ color: slaColor(p.row.sla ?? null, tenant?.slaTarget ?? 99), fontWeight: 600 }}>
            {slaText(p.row.sla ?? null)}
          </Box>
        )
      },
      {
        type: 'number',
        field: 'downMinutes',
        headerName: 'Down time',
        minWidth: 110,
        valueFormatter: (value: number | undefined) => (value ? duration(value) : '-')
      },
      { type: 'number', field: 'incidents', headerName: 'Outages', minWidth: 90 },
      {
        field: 'openSince',
        headerName: 'Down for',
        minWidth: 110,
        valueGetter: (_v: never, r: ITenantHost) => (r.openSince ? since(r.openSince) : '')
      },
      { field: 'openTicket', headerName: 'Ticket', minWidth: 110 },
      { type: 'number', field: 'threshold', headerName: 'Threshold (h)', minWidth: 110 },
      {
        field: 'lastCheckedAt',
        headerName: 'Last checked',
        minWidth: 160,
        valueGetter: (_v: never, r: ITenantHost) =>
          r.lastCheckedAt ? `${new Date(r.lastCheckedAt).toLocaleString(locale)}${r.lastEventCount === -1 ? ` (${t('query error')})` : ''}` : '-'
      },
      {
        field: 'isSnoozed',
        headerName: 'Snoozed',
        minWidth: 100,
        valueGetter: (_v: never, r: ITenantHost) => (r.isSnoozed ? t('Snoozed') : '')
      }
    ],
    [range, tenant, t, locale]
  );

  const saveTarget = async (): Promise<void> => {
    const response = await run('put', `/api/tenant/${id}`, { slaTarget: target.trim() === '' ? null : Number(target) });
    if (response.isSuccess) {
      setEditing(false);
      await mutate();
    }
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Link href="/demc/manage/tenant" className="text-sm hover:underline">
          {t('Tenants')}
        </Link>
        <Box className="text-sm font-bold">{tenant?.name ?? '...'}</Box>
      </Breadcrumbs>
      {isLoading ? <LinearProgress color="secondary" /> : null}
      {tenant ? (
        <>
          <Box className="flex flex-wrap items-center gap-2">
            <Dot color={tenantDot(tenant)} size={10} />
            <Box className="text-2xl font-bold">{tenant.name}</Box>
            <Chip size="small" variant="outlined" label={tenant.code} />
            {!tenant.monitored ? <Chip size="small" label={t('Unmonitored client')} /> : null}
            {!tenant.hasSecops ? <Chip size="small" color="warning" variant="outlined" label={t('No Google SecOps set up')} /> : null}
            <Box className="ml-auto flex items-center gap-2">
              <WindowToggle value={range} onChange={setRange} />
              <Button
                size="small"
                variant="outlined"
                color="secondary"
                endIcon={<OpenIcon fontSize="small" />}
                onClick={(): void => router.push(`/demc/manage/asset?customer=${tenant.id}`)}
              >
                {t('Asset')}
              </Button>
            </Box>
          </Box>
          <Card variant="outlined" sx={{ borderRadius: 3 }} className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Sources" value={tenant.sources} />
            <Stat
              label="Hosts up"
              value={
                <>
                  <Box component="span" sx={{ color: tenant.up < tenant.monitoredHosts ? 'warning.main' : 'inherit' }}>
                    {tenant.up}
                  </Box>
                  /{tenant.monitoredHosts}
                  {tenant.hosts > tenant.monitoredHosts ? (
                    <Box component="span" className="text-xs font-normal" sx={{ color: 'text.secondary' }}>
                      {' '}
                      ({t('+{count} unmonitored', { count: tenant.hosts - tenant.monitoredHosts })})
                    </Box>
                  ) : null}
                </>
              }
            />
            <Stat label="Open" value={<Box component="span" sx={{ color: tenant.open ? 'error.main' : 'inherit' }}>{tenant.open}</Box>} />
            <Stat
              label={`SLA ${t(range)}`}
              value={<Box component="span" sx={{ color: slaColor(tenant.sla, tenant.slaTarget) }}>{slaText(tenant.sla)}</Box>}
            />
            <Stat
              label="SLA target"
              value={
                <Box className="flex items-center gap-1">
                  {tenant.slaTarget}%
                  {canEdit ? (
                    <Tooltip title={t('Change the SLA target')}>
                      <IconButton
                        size="small"
                        onClick={(): void => {
                          setTarget(String(tenant.slaTarget));
                          setEditing(true);
                        }}
                      >
                        <EditIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    </Tooltip>
                  ) : null}
                </Box>
              }
            />
            <Stat label={`${t('Outages')} ${t(range)}`} value={tenant.incidents} />
          </Card>

          <Box className="text-sm font-semibold">{t('Sources')}</Box>
          <Box className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {tenant.sourceList.map((s) => (
              <Card
                key={s.logType}
                variant="outlined"
                onClick={(): void => setSource(source === s.logType ? 'all' : s.logType)}
                className="cursor-pointer px-3 py-2"
                sx={{ borderRadius: 2, borderColor: source === s.logType ? 'secondary.main' : 'divider' }}
              >
                <Box className="flex items-center gap-1.5">
                  <Dot color={s.down ? 'error.main' : s.up ? 'success.main' : 'text.disabled'} />
                  <Box className="truncate text-sm font-semibold">{s.logType}</Box>
                </Box>
                <Box className="mt-1 flex justify-between text-xs" sx={{ color: 'text.secondary' }}>
                  <span>
                    {t('{up}/{hosts} up', { up: s.up, hosts: s.hosts })}{s.down ? <Box component="span" sx={{ color: 'error.main' }}> · {t('{count} down', { count: s.down })}</Box> : null}
                  </span>
                  <Box component="span" sx={{ color: slaColor(s.sla, tenant.slaTarget), fontWeight: 600 }}>
                    {slaText(s.sla)}
                  </Box>
                </Box>
              </Card>
            ))}
          </Box>

          <Box className="flex flex-wrap items-center gap-2 pt-2">
            <Box className="text-sm font-semibold">{t('Hosts')}</Box>
            <TextField select size="small" label={t('Source')} value={source} onChange={(e): void => setSource(e.target.value)} sx={{ minWidth: 200 }}>
              <MenuItem value="all">{t('All sources')}</MenuItem>
              {tenant.sourceList.map((s) => (
                <MenuItem key={s.logType} value={s.logType}>
                  {s.logType}
                </MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label={t('Status')} value={status} onChange={(e): void => setStatus(e.target.value as StatusFilter)} sx={{ minWidth: 180 }}>
              <MenuItem value="all">{t('All')}</MenuItem>
              <MenuItem value="down">{t('Down')}</MenuItem>
              <MenuItem value="up">{t('Up')}</MenuItem>
              <MenuItem value="below">{t('Below SLA target')}</MenuItem>
              <MenuItem value="unmonitored">{t('Unmonitored')}</MenuItem>
            </TextField>
          </Box>
          <CustomTable<ITenantHost>
            columns={columns}
            data={hosts}
            isLoading={isLoading}
            initialStateColumnVisibility={{ threshold: false, isSnoozed: false }}
          />
        </>
      ) : null}

      <Dialog open={editing} onClose={(): void => setEditing(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t('Ingestion SLA target')}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            type="number"
            margin="dense"
            label={t('Target (%)')}
            value={target}
            onChange={(e): void => setTarget(e.target.value)}
            helperText={t('50 to 100. Leave empty for the default (99%).')}
            slotProps={{ htmlInput: { min: 50, max: 100, step: 0.1 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={(): void => setEditing(false)}>{t('Cancel')}</Button>
          <Button variant="contained" color="secondary" onClick={(): Promise<void> => saveTarget()}>
            {t('Save')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
