'use client';

import CustomTable from '@/components/custom/CustomTable';
import { MdrHeader, MdrNotes, MdrSource, SOURCE_OPTIONS, SourceChip, Tile } from '@/components/mdr/MdrShared';
import { fmtDate, FilterSelect } from '@/components/threat-intel/TiShared';
import { useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Refresh as RefreshIcon } from '@mui/icons-material';
import { Alert, Box, Button, Chip, Paper, TextField } from '@mui/material';
import { GridColDef } from '@mui/x-data-grid';
import { ReactElement, useMemo, useState } from 'react';

interface IMdrAgent {
  source: MdrSource;
  id: string;
  customerId: string | null;
  clientName: string;
  sourceName: string;
  host: string;
  os: string | null;
  version: string | null;
  lastSeen: string | null;
  online: boolean;
  ips: string[];
  site: string | null;
  issues: string[];
}

interface IAgentHealth {
  agents: IMdrAgent[];
  notes: string[];
  sources: number;
  clients: { id: string; name: string }[];
}

const ISSUE_KINDS = [
  { value: 'offline', label: 'Offline / not seen', test: /offline|not seen|lost|uninstalled|decommissioned/i },
  { value: 'outdated', label: 'Outdated agent', test: /out of date|older than/i },
  { value: 'protection', label: 'Protection off', test: /detect only|unprotected|partially protected|operational state/i },
  { value: 'threats', label: 'Active threats', test: /active threats/i },
  { value: 'action', label: 'Action needed', test: /action needed/i }
];

// MDR > Agent Health: EDR agents with problems, read live from SentinelOne and Cortex XDR.
export default function MdrAgentHealthPage(): ReactElement {
  const { t } = useI18n();
  const [client, setClient] = useState('');
  const [source, setSource] = useState('');
  const [issue, setIssue] = useState('any');
  const [search, setSearch] = useState('');
  const params = new URLSearchParams({ ...(client && { customerId: client }), ...(source && { source }) });
  const { data, isLoading, mutate } = useTiData<IAgentHealth>(`/api/mdr/agent-health?${params.toString()}`);

  const agents = data?.agents ?? [];
  const rows = useMemo(() => {
    const kind = ISSUE_KINDS.find((k) => k.value === issue);
    return agents
      .filter((a) => (issue === '' ? true : issue === 'any' ? a.issues.length > 0 : kind ? a.issues.some((i) => kind.test.test(i)) : true))
      .filter((a) => !search || [a.host, a.os ?? '', a.version ?? '', a.site ?? '', ...a.ips].some((v) => v.toLowerCase().includes(search.toLowerCase())))
      .map((a) => ({ ...a, id: `${a.source}:${a.id}:${a.host}` }));
  }, [agents, issue, search]);
  const count = (test: RegExp): number => agents.filter((a) => a.issues.some((i) => test.test(i))).length;

  const columns: GridColDef<IMdrAgent>[] = [
    { field: 'host', headerName: 'Host', width: 200, renderCell: (p) => <Box className="font-semibold">{p.row.host}</Box> },
    { field: 'source', headerName: 'Source', width: 130, renderCell: (p) => <SourceChip source={p.row.source} /> },
    { field: 'clientName', headerName: 'Client', width: 150 },
    {
      field: 'online',
      headerName: 'Online',
      width: 90,
      renderCell: (p) => <Chip size="small" color={p.row.online ? 'success' : 'default'} label={p.row.online ? t('Yes') : t('No')} />
    },
    { field: 'lastSeen', headerName: 'Last seen', width: 150, renderCell: (p) => <Box className="text-sm">{fmtDate(p.row.lastSeen)}</Box> },
    { field: 'version', headerName: 'Agent version', width: 130 },
    { field: 'os', headerName: 'OS', width: 160 },
    {
      field: 'issues',
      headerName: 'Problems',
      flex: 1,
      minWidth: 260,
      sortComparator: (a: string[], b: string[]): number => a.length - b.length,
      renderCell: (p) => (
        <Box className="flex flex-wrap gap-1 py-2">
          {p.row.issues.length ? (
            p.row.issues.map((i) => <Chip key={i} size="small" color={/threat|unprotected|detect only/i.test(i) ? 'error' : 'warning'} variant="outlined" label={i} />)
          ) : (
            <Chip size="small" color="success" variant="outlined" label={t('Healthy')} />
          )}
        </Box>
      )
    }
  ];

  return (
    <Box className="space-y-3">
      <MdrHeader title="MDR Agent Health" />
      <Alert severity="info">
        {t('EDR agents that are offline, out of date, without protection or with active threats. Read live and read-only from SentinelOne and Cortex XDR.')}
      </Alert>
      <MdrNotes notes={data?.notes} sources={data?.sources} isLoading={isLoading} />
      <Paper variant="outlined" className="flex flex-wrap items-center gap-2 p-3" sx={{ borderRadius: 3 }}>
        <FilterSelect label={t('Client')} value={client} onChange={setClient} options={(data?.clients ?? []).map((c) => ({ value: c.id, label: c.name }))} />
        <FilterSelect label={t('Source')} value={source} onChange={setSource} width={150} options={SOURCE_OPTIONS} />
        <FilterSelect
          label={t('Show')}
          value={issue}
          onChange={setIssue}
          width={190}
          options={[{ value: 'any', label: t('With a problem') }, ...ISSUE_KINDS.map((k) => ({ value: k.value, label: t(k.label) }))]}
        />
        <TextField size="small" label={t('Search')} placeholder={t('Host, OS, version, IP')} value={search} onChange={(e): void => setSearch(e.target.value)} sx={{ minWidth: 220 }} />
        <Button startIcon={<RefreshIcon />} onClick={(): void => void mutate()} disabled={isLoading}>
          {t('Refresh')}
        </Button>
      </Paper>
      <Box className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Agents" value={agents.length} />
        <Tile label="Offline / not seen" value={count(ISSUE_KINDS[0].test)} tone="warning" />
        <Tile label="Outdated agent" value={count(ISSUE_KINDS[1].test)} tone="warning" />
        <Tile label="Protection off" value={count(ISSUE_KINDS[2].test)} tone="error" />
        <Tile label="Active threats" value={count(ISSUE_KINDS[3].test)} tone="error" />
      </Box>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
    </Box>
  );
}
