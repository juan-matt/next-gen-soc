'use client';

import CustomTable from '@/components/custom/CustomTable';
import { fmtDate, FilterBar, FilterSelect, SearchField } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { NavigateNext as NavigateNextIcon, OpenInNew as OpenIcon, Radar as InvestigateIcon, Sync as SyncIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Button, Checkbox, Chip, FormControlLabel, Paper, Tab, Tabs, Tooltip } from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ReactElement, useEffect, useState } from 'react';

type Group = 'vulnerability' | 'c2' | 'ip' | 'url';

interface ISource {
  id: string;
  name: string;
  group: Group;
  description: string;
  url: string;
  everyHours: number;
  verdict: string;
  needsKey: boolean;
  lastSyncAt: string | null;
  lastStatus: 'ok' | 'error' | 'skipped' | null;
  lastError: string | null;
  itemCount: number;
}
interface IItem {
  id: string;
  source: string;
  name: string;
  kind: string;
  value: string;
  title: string | null;
  description: string | null;
  meta: Record<string, unknown>;
  publishedAt: string | null;
  firstSeen: string;
  lastSeen: string;
}
interface IFeedData {
  syncing: boolean;
  sources: ISource[];
  total: number;
  items: IItem[];
}

const GROUPS: { key: Group; label: string }[] = [
  { key: 'vulnerability', label: 'CISA KEV (CVE)' },
  { key: 'c2', label: 'Botnet C2' },
  { key: 'ip', label: 'Malicious IPs' },
  { key: 'url', label: 'Phishing & malware URLs' }
];

const defang = (value: string): string => value.replace(/^http/i, 'hxxp').replace(/\./g, '[.]');

export default function ThreatFeedsPage(): ReactElement {
  const { t } = useI18n();
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-feed.manage');
  const { run } = useTiAction();
  const [group, setGroup] = useState<Group>('vulnerability');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('');
  const [ransomware, setRansomware] = useState(false);

  // Search on the server, a moment after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const key = `/api/threat-feed?group=${group}&search=${encodeURIComponent(query)}&source=${source}&ransomware=${ransomware}`;
  const { data, isLoading, mutate } = useTiData<IFeedData>(key, (latest) => (latest?.syncing ? 5000 : 0), { keepPreviousData: true });
  const sources = data?.sources ?? [];
  const groupSources = sources.filter((s) => s.group === group);
  const countOf = (g: Group): number => sources.filter((s) => s.group === g).reduce((n, s) => n + s.itemCount, 0);

  const investigate = (value: string): void => router.push(`/demc/other/ioc-check?q=${encodeURIComponent(value)}`);
  const sync = async (): Promise<void> => {
    await run('post', '/api/threat-feed/sync', {}, 'Starting the sync...');
    await mutate();
  };

  const investigateCol: GridColDef<IItem> = {
    field: 'actions',
    headerName: '',
    width: 140,
    sortable: false,
    filterable: false,
    renderCell: (p: GridRenderCellParams<IItem>) =>
      p.row.kind === 'cidr' ? null : (
        <Button size="small" variant="outlined" startIcon={<InvestigateIcon fontSize="small" />} onClick={(): void => investigate(p.row.value)}>
          {t(p.row.kind === 'url' ? 'Scan URL' : 'Investigate')}
        </Button>
      )
  };
  const sourceCol: GridColDef<IItem> = { field: 'name', headerName: 'Source', width: 190 };
  const seenCol: GridColDef<IItem> = {
    field: 'publishedAt',
    headerName: 'First seen',
    width: 150,
    valueGetter: (_v, row) => row.publishedAt ?? row.firstSeen,
    valueFormatter: (v: string) => fmtDate(v)
  };

  const columns: Record<Group, GridColDef<IItem>[]> = {
    vulnerability: [
      {
        field: 'value',
        headerName: 'CVE',
        width: 160,
        renderCell: (p) => (
          <Box className="font-mono font-bold" sx={{ color: 'error.main' }}>
            {p.row.value}
          </Box>
        )
      },
      {
        field: 'title',
        headerName: 'Vulnerability',
        flex: 3,
        minWidth: 360,
        renderCell: (p) => (
          <Box className="space-y-1 py-2 whitespace-normal">
            <Box className="flex flex-wrap items-center gap-1">
              <Chip size="small" variant="outlined" className="font-mono" label={`${p.row.meta.vendor ?? ''} · ${p.row.meta.product ?? ''}`} />
              {p.row.meta.ransomware ? <Chip size="small" color="error" variant="outlined" label="Ransomware" /> : null}
            </Box>
            <Box className="font-semibold">{p.row.title}</Box>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {p.row.description}
            </Box>
          </Box>
        )
      },
      {
        field: 'epss',
        headerName: 'EPSS',
        width: 100,
        type: 'number',
        valueGetter: (_v, row) => (typeof row.meta.epss === 'number' ? row.meta.epss : null),
        renderCell: (p) =>
          typeof p.row.meta.epss === 'number' ? (
            <Box className="font-mono" sx={{ color: (p.row.meta.epss as number) >= 0.5 ? 'error.main' : undefined }}>
              {((p.row.meta.epss as number) * 100).toFixed(2)}%
            </Box>
          ) : (
            '-'
          )
      },
      { field: 'publishedAt', headerName: 'Added', width: 120, valueFormatter: (v: string) => (v ? v.slice(0, 10) : '-') },
      { field: 'due', headerName: 'Due', width: 120, valueGetter: (_v, row) => String(row.meta.dueDate ?? '-') },
      investigateCol
    ],
    c2: [
      { field: 'value', headerName: 'IP / host', width: 220, renderCell: (p) => <Box className="font-mono">{p.row.kind === 'url' ? defang(p.row.value) : p.row.value}</Box> },
      { field: 'port', headerName: 'Port', width: 80, valueGetter: (_v, row) => String(row.meta.port ?? '-') },
      { field: 'malware', headerName: 'Malware', flex: 1, minWidth: 160, valueGetter: (_v, row) => String(row.meta.malware ?? row.title ?? '-') },
      { field: 'status', headerName: 'Status', width: 100, valueGetter: (_v, row) => String(row.meta.status ?? '-') },
      sourceCol,
      seenCol,
      investigateCol
    ],
    ip: [
      { field: 'value', headerName: 'IP / netblock', width: 200, renderCell: (p) => <Box className="font-mono">{p.row.value}</Box> },
      { field: 'title', headerName: 'Detail', flex: 1, minWidth: 160, valueGetter: (_v, row) => row.title ?? '' },
      sourceCol,
      seenCol,
      investigateCol
    ],
    url: [
      {
        field: 'value',
        headerName: 'URL',
        flex: 3,
        minWidth: 360,
        renderCell: (p) => <Box className="py-2 font-mono text-sm break-all whitespace-normal">{defang(p.row.value)}</Box>
      },
      { field: 'title', headerName: 'Threat', width: 160, valueGetter: (_v, row) => row.title ?? '' },
      sourceCol,
      seenCol,
      investigateCol
    ]
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Threat Intel</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>Threat Feeds</T>
        </Box>
      </Breadcrumbs>
      <Paper variant="outlined" className="space-y-3 p-4">
        <Box className="flex flex-wrap items-start gap-3">
          <Box className="flex-1">
            <Box className="font-mono text-xs tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
              {t('Global threat intelligence feeds')}
            </Box>
            <Box className="text-sm">
              {t('Public lists AgenticSOC downloads on a schedule: exploited CVEs, botnet C2 servers, malicious IP addresses and phishing / malware URLs. Only downloads: nothing is sent to the feeds. The IP / URL check (Other > IOC Check) looks values up here.')}
            </Box>
          </Box>
          {canManage ? (
            <Button variant="outlined" startIcon={<SyncIcon />} loading={!!data?.syncing} loadingPosition="start" onClick={sync}>
              {t(data?.syncing ? 'Syncing...' : 'Sync feeds')}
            </Button>
          ) : null}
        </Box>
        <Box className="grid gap-2" sx={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
          {sources.map((s) => (
            <Tooltip key={s.id} title={s.lastError ?? s.description}>
              <Paper variant="outlined" className="p-2">
                <Box className="flex items-center gap-1">
                  <Box
                    className="h-2 w-2 shrink-0 rounded-full"
                    sx={{ backgroundColor: s.lastStatus === 'ok' ? 'success.main' : s.lastStatus === 'error' ? 'error.main' : 'text.disabled' }}
                  />
                  <Box className="flex-1 truncate text-sm font-semibold">{s.name}</Box>
                  <Box component="a" href={s.url} target="_blank" rel="noreferrer" sx={{ color: 'text.secondary', display: 'flex' }}>
                    <OpenIcon sx={{ fontSize: 14 }} />
                  </Box>
                </Box>
                <Box className="font-mono text-xs" sx={{ color: 'text.secondary' }}>
                  {s.needsKey
                    ? t('Needs abuse.ch key')
                    : s.lastStatus === 'error'
                      ? t('Sync failed')
                      : `${s.itemCount.toLocaleString()} · ${s.lastSyncAt ? fmtDate(s.lastSyncAt) : t('not synced yet')}`}
                </Box>
              </Paper>
            </Tooltip>
          ))}
        </Box>
        {sources.some((s) => s.needsKey) ? (
          <Alert severity="info">
            {t('URLhaus and ThreatFox need a free abuse.ch Auth-Key. Add it in Admin > Integrations > abuse.ch.')}
          </Alert>
        ) : null}
        {sources.length && sources.every((s) => !s.lastSyncAt) ? (
          <Alert severity="info">{t('The feeds have not been synced yet. The first sync starts a minute or two after the server starts, or press Sync feeds.')}</Alert>
        ) : null}
      </Paper>
      <Tabs
        value={group}
        onChange={(_e, v: Group): void => {
          setGroup(v);
          setSource('');
          setRansomware(false);
        }}
        variant="scrollable"
      >
        {GROUPS.map((g) => (
          <Tab key={g.key} value={g.key} label={`${t(g.label)} (${countOf(g.key).toLocaleString()})`} />
        ))}
      </Tabs>
      <FilterBar>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder={group === 'vulnerability' ? 'CVE, vendor, product (Fortinet, Ivanti...)' : group === 'url' ? 'URL, domain, brand' : 'IP, malware'}
        />
        {groupSources.length > 1 ? (
          <FilterSelect label="Source" value={source} onChange={setSource} width={220} options={groupSources.map((s) => ({ value: s.id, label: s.name }))} />
        ) : null}
        {group === 'vulnerability' ? (
          <FormControlLabel control={<Checkbox size="small" checked={ransomware} onChange={(e): void => setRansomware(e.target.checked)} />} label={t('Ransomware only')} />
        ) : null}
        <Box className="flex-1" />
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          {data ? t('{shown} of {total} shown', { shown: data.items.length.toLocaleString(), total: data.total.toLocaleString() }) : ''}
        </Box>
      </FilterBar>
      <CustomTable columns={columns[group]} data={data?.items ?? []} isLoading={isLoading} />
    </Box>
  );
}
