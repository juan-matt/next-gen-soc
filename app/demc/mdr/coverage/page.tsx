'use client';

import CustomTable from '@/components/custom/CustomTable';
import { MDR_SOURCE_LABEL, MdrHeader, MdrNotes, MdrSource, Tile } from '@/components/mdr/MdrShared';
import { FilterSelect } from '@/components/threat-intel/TiShared';
import { useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Refresh as RefreshIcon } from '@mui/icons-material';
import { Alert, Box, Button, Chip, MenuItem, Paper, TextField } from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import { ReactElement, useEffect, useMemo, useState } from 'react';

interface ICoverageRow {
  id: string;
  hostname: string | null;
  ipAddress: string | null;
  vendor: string | null;
  product: string | null;
  dataSource: string | null;
  logType: string | null;
  isMonitored: boolean;
  covered: boolean;
  agent: { source: MdrSource; host: string; online: boolean; issues: string[] } | null;
}

interface ICoverage {
  clients: { id: string; name: string }[];
  rows: ICoverageRow[];
  notes: string[];
  sources: number;
  agents: number;
  covered: number;
  total: number;
}

// MDR > Coverage: assets of a client (Manage > Asset) with and without an EDR agent.
export default function MdrCoveragePage(): ReactElement {
  const { t } = useI18n();
  const [client, setClient] = useState('');
  const [show, setShow] = useState('missing');
  const [search, setSearch] = useState('');
  const { data: list } = useTiData<ICoverage>('/api/mdr/coverage');
  const { data, isLoading, mutate } = useTiData<ICoverage>(client ? `/api/mdr/coverage?customerId=${client}` : null);
  useEffect(() => {
    if (!client && list?.clients.length) setClient(list.clients[0].id);
  }, [client, list]);

  const rows = useMemo(
    () =>
      (data?.rows ?? [])
        .filter((r) => (show === 'missing' ? !r.covered : show === 'covered' ? r.covered : true))
        .filter(
          (r) =>
            !search ||
            [r.hostname ?? '', r.ipAddress ?? '', r.vendor ?? '', r.product ?? '', r.dataSource ?? ''].some((v) => v.toLowerCase().includes(search.toLowerCase()))
        ),
    [data, show, search]
  );
  const pct = data?.total ? Math.round((data.covered / data.total) * 100) : 0;

  const columns: GridColDef<ICoverageRow>[] = [
    { field: 'hostname', headerName: 'Host name', width: 220, renderCell: (p) => <Box className="font-semibold">{p.row.hostname}</Box> },
    { field: 'ipAddress', headerName: 'IP address', width: 140 },
    { field: 'vendor', headerName: 'Vendor', width: 140 },
    { field: 'product', headerName: 'Product', width: 160 },
    { field: 'dataSource', headerName: 'Data source', width: 160 },
    {
      field: 'covered',
      headerName: 'EDR agent',
      flex: 1,
      minWidth: 240,
      valueGetter: (_v, row) => (row.covered ? 1 : 0),
      renderCell: (p) =>
        p.row.agent ? (
          <Box className="flex flex-wrap items-center gap-1 py-2">
            <Chip size="small" color={p.row.agent.online ? 'success' : 'warning'} label={`${MDR_SOURCE_LABEL[p.row.agent.source]}: ${p.row.agent.host}`} />
            {p.row.agent.issues.map((i) => (
              <Chip key={i} size="small" variant="outlined" color="warning" label={i} />
            ))}
          </Box>
        ) : (
          <Chip size="small" color="error" variant="outlined" label={t('No agent found')} />
        )
    }
  ];

  return (
    <Box className="space-y-3">
      <MdrHeader title="MDR Coverage" />
      <Alert severity="info">
        {t('Assets of the client (Manage > Asset) matched to EDR agents by host name (domain and case ignored) or IP address. Network devices and SaaS log sources usually cannot run an agent: judge them by vendor and product.')}
      </Alert>
      <MdrNotes notes={data?.notes} sources={data ? data.sources : list?.clients.length === 0 ? 0 : undefined} isLoading={isLoading} />
      <Paper variant="outlined" className="flex flex-wrap items-center gap-2 p-3" sx={{ borderRadius: 3 }}>
        <TextField select size="small" label={t('Client')} value={client} onChange={(e): void => setClient(e.target.value)} sx={{ minWidth: 200 }}>
          {(list?.clients ?? []).map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.name}
            </MenuItem>
          ))}
        </TextField>
        <FilterSelect
          label={t('Show')}
          value={show}
          onChange={setShow}
          width={170}
          options={[
            { value: 'missing', label: t('Without an agent') },
            { value: 'covered', label: t('With an agent') }
          ]}
        />
        <TextField size="small" label={t('Search')} placeholder={t('Host, IP, vendor, product')} value={search} onChange={(e): void => setSearch(e.target.value)} sx={{ minWidth: 220 }} />
        <Button startIcon={<RefreshIcon />} onClick={(): void => void mutate()} disabled={isLoading || !client}>
          {t('Refresh')}
        </Button>
      </Paper>
      {data ? (
        <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Assets with a host name / IP" value={data.total} />
          <Tile label="With an agent" value={`${data.covered} (${pct}%)`} tone="success" />
          <Tile label="Without an agent" value={data.total - data.covered} tone={data.total - data.covered ? 'error' : undefined} />
          <Tile label="Agents of the client" value={data.agents} />
        </Box>
      ) : null}
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
    </Box>
  );
}
