'use client';

import CustomTable from '@/components/custom/CustomTable';
import { MdrHeader, MdrNotes, MdrSource, SEVERITY_COLOR, SOURCE_OPTIONS, SourceChip, Tile } from '@/components/mdr/MdrShared';
import { fmtDate, FilterSelect } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { OpenInNew as OpenIcon, Psychology as AiIcon, Refresh as RefreshIcon } from '@mui/icons-material';
import { Alert, Box, Button, Chip, Link as MuiLink, Paper, TextField } from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import Link from 'next/link';
import { ReactElement, useMemo, useState } from 'react';

interface IMdrAlert {
  key: string;
  source: MdrSource;
  id: string;
  customerId: string | null;
  clientName: string;
  sourceName: string;
  time: string | null;
  title: string;
  severity: string | null;
  status: string | null;
  verdict: string | null;
  hosts: string[];
  users: string[];
  ips: string[];
  hashes: string[];
  detail: string | null;
  url: string | null;
}

interface IMdrAlerts {
  alerts: IMdrAlert[];
  notes: string[];
  sources: number;
  clients: { id: string; name: string }[];
}

// MDR > Alerts: SentinelOne threats and Cortex XDR incidents of every client,
// read live (read-only), with an AI triage per alert.
export default function MdrAlertsPage(): ReactElement {
  const { t } = useI18n();
  const { hasPermission } = useSession();
  const canTriage = hasPermission('mdr-alerts.manage');
  const { run } = useTiAction();
  const [client, setClient] = useState('');
  const [source, setSource] = useState('');
  const [days, setDays] = useState('7');
  const [severity, setSeverity] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [started, setStarted] = useState<{ key: string; id: string } | null>(null);
  const params = new URLSearchParams({ days, ...(client && { customerId: client }), ...(source && { source }) });
  const { data, isLoading, mutate } = useTiData<IMdrAlerts>(`/api/mdr/alerts?${params.toString()}`);

  const rows = useMemo(
    () =>
      (data?.alerts ?? []).filter(
        (a) =>
          (!severity || (a.severity ?? '').toLowerCase() === severity) &&
          (!search ||
            [a.title, a.key, a.detail ?? '', ...a.hosts, ...a.users, ...a.ips, ...a.hashes].some((v) => v.toLowerCase().includes(search.toLowerCase())))
      ),
    [data, severity, search]
  );

  const triage = async (a: IMdrAlert): Promise<void> => {
    setBusy(a.key);
    const response = await run<{ id: string }>('post', '/api/mdr/alerts/triage', { source: a.source, id: a.key.slice(a.source.length + 1), customerId: a.customerId }, 'Starting the AI triage...');
    setBusy(null);
    if (response.isSuccess && response.data) setStarted({ key: a.key, id: response.data.id });
  };

  const columns: GridColDef<IMdrAlert>[] = [
    { field: 'time', headerName: 'Time', width: 150, renderCell: (p) => <Box className="text-sm">{fmtDate(p.row.time)}</Box> },
    { field: 'source', headerName: 'Source', width: 130, renderCell: (p) => <SourceChip source={p.row.source} /> },
    { field: 'clientName', headerName: 'Client', width: 150 },
    {
      field: 'title',
      headerName: 'Alert',
      flex: 1,
      minWidth: 260,
      renderCell: (p) => (
        <Box className="py-2">
          <Box className="font-semibold">{p.row.title}</Box>
          {p.row.detail ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {p.row.detail}
            </Box>
          ) : null}
        </Box>
      )
    },
    {
      field: 'severity',
      headerName: 'Severity',
      width: 100,
      renderCell: (p) =>
        p.row.severity ? <Chip size="small" color={SEVERITY_COLOR[p.row.severity.toLowerCase()] ?? 'default'} label={p.row.severity} /> : null
    },
    { field: 'status', headerName: 'Status', width: 140 },
    { field: 'hosts', headerName: 'Host', width: 170, valueGetter: (_v, row) => row.hosts.join(', ') },
    { field: 'users', headerName: 'User', width: 150, valueGetter: (_v, row) => row.users.join(', ') },
    {
      field: 'actions',
      headerName: '',
      width: 190,
      sortable: false,
      renderCell: (p) => (
        <Box className="flex items-center gap-1">
          {canTriage ? (
            started?.key === p.row.key ? (
              <Button size="small" component={Link} href={`/demc/threat-intel/secops?triage=${started.id}`}>
                {t('View triage')}
              </Button>
            ) : (
              <Button
                size="small"
                startIcon={<AiIcon />}
                disabled={!p.row.customerId}
                loading={busy === p.row.key}
                title={p.row.customerId ? undefined : t('Map the MDR customer / Cortex tenant to an AgenticSOC client first.')}
                onClick={(): Promise<void> => triage(p.row)}
              >
                {t('AI triage')}
              </Button>
            )
          ) : null}
          {p.row.url ? (
            <MuiLink href={p.row.url} target="_blank" rel="noreferrer" aria-label="Open in the console">
              <OpenIcon fontSize="small" />
            </MuiLink>
          ) : null}
        </Box>
      )
    }
  ];

  const open = rows.filter((a) => !/resolved|closed/i.test(a.status ?? ''));
  return (
    <Box className="space-y-3">
      <MdrHeader title="MDR Alerts" />
      <Alert severity="info">
        {t('Threats from SentinelOne and incidents from Cortex XDR, read live and read-only: nothing is changed in the consoles. AI triage uses the same pipeline as SecOps alerts; the result is in SecOps > AI triage.')}
      </Alert>
      <MdrNotes notes={data?.notes} sources={data?.sources} isLoading={isLoading} />
      <Paper variant="outlined" className="flex flex-wrap items-center gap-2 p-3" sx={{ borderRadius: 3 }}>
        <FilterSelect label={t('Client')} value={client} onChange={setClient} options={(data?.clients ?? []).map((c) => ({ value: c.id, label: c.name }))} />
        <FilterSelect label={t('Source')} value={source} onChange={setSource} width={150} options={SOURCE_OPTIONS} />
        <TextField select size="small" label={t('Period')} value={days} onChange={(e): void => setDays(e.target.value)} sx={{ minWidth: 130 }} slotProps={{ select: { native: true } }}>
          {['1', '7', '30', '90'].map((d) => (
            <option key={d} value={d}>
              {t('{days} days', { days: d })}
            </option>
          ))}
        </TextField>
        <FilterSelect
          label={t('Severity')}
          value={severity}
          onChange={setSeverity}
          width={140}
          options={['critical', 'high', 'medium', 'low'].map((s) => ({ value: s, label: s }))}
        />
        <TextField size="small" label={t('Search')} placeholder={t('Title, host, user, IP, hash')} value={search} onChange={(e): void => setSearch(e.target.value)} sx={{ minWidth: 220 }} />
        <Button startIcon={<RefreshIcon />} onClick={(): void => void mutate()} disabled={isLoading}>
          {t('Refresh')}
        </Button>
      </Paper>
      <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Alerts" value={rows.length} />
        <Tile label="Not resolved" value={open.length} tone={open.length ? 'warning' : undefined} />
        <Tile label="High / critical" value={rows.filter((a) => ['high', 'critical'].includes((a.severity ?? '').toLowerCase())).length} tone="error" />
        <Tile label="Hosts" value={new Set(rows.flatMap((a) => a.hosts)).size} />
      </Box>
      <CustomTable columns={columns} data={rows.map((r) => ({ ...r, id: r.key }))} isLoading={isLoading} />
    </Box>
  );
}
