'use client';

import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomTable from '@/components/custom/CustomTable';
import BulkAbuseIpdb from '@/components/ioc-check/BulkAbuseIpdb';
import IocResult, { IIocCheckResult, VERDICT_COLOR } from '@/components/ioc-check/IocResult';
import ThreatStreams from '@/components/ioc-check/ThreatStreams';
import { fmtDate, FilterBar, FilterSelect, SearchField } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import {
  DeleteOutlined as DeleteIcon,
  NavigateNext as NavigateNextIcon,
  Refresh as RerunIcon,
  Search as SearchIcon,
  Visibility as OpenIcon
} from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Button, Chip, IconButton, InputAdornment, MenuItem, Paper, Tab, Tabs, TextField, Tooltip } from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useEffect, useRef, useState } from 'react';

interface IHistoryRow {
  id: string;
  type: string;
  value: string;
  mode: string;
  score: number;
  verdict: string;
  hits: number;
  modulesRun: number;
  createdById: string | null;
  createdBy: string;
  createdAt: string;
}

// Client-side guess of the type, for the chip next to the input.
const guessType = (raw: string): string | null => {
  const v = raw
    .trim()
    .replace(/^hxxp/i, 'http')
    .replace(/\[\.\]|\(\.\)/g, '.');
  if (!v) return null;
  if (/^CVE-\d{4}-\d{4,}$/i.test(v)) return 'CVE';
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(v) || /^[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}$/i.test(v)) return 'IP';
  if (/^https?:\/\//i.test(v)) return 'URL';
  if (/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(v)) return 'DOMAIN';
  return '?';
};

function CheckPage(): ReactElement {
  const { t } = useI18n();
  const { session, hasPermission } = useSession();
  const params = useSearchParams();
  const { run } = useTiAction();
  const { data: history, isLoading, mutate } = useTiData<IHistoryRow[]>('/api/ioc-check');
  const [tab, setTab] = useState(0);
  const [value, setValue] = useState('');
  const [mode, setMode] = useState<'deep' | 'quick'>('deep');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<IIocCheckResult | null>(null);
  const [search, setSearch] = useState('');
  const [verdict, setVerdict] = useState('');
  const [type, setType] = useState('');
  const [toDelete, setToDelete] = useState<IHistoryRow | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const analyze = async (input = value, inputMode = mode): Promise<void> => {
    if (!input.trim()) return;
    setValue(input);
    setBusy(true);
    const response = await run<{ id: string; result: IIocCheckResult }>(
      'post',
      '/api/ioc-check',
      { value: input.trim(), mode: inputMode },
      inputMode === 'deep' ? 'Checking every source. This takes up to a minute...' : 'Checking...'
    );
    setBusy(false);
    if (response.isSuccess && response.data) {
      setResult(response.data.result);
      await mutate();
      top.current?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // A saved check: loaded through the data hook, shown when it arrives.
  const [openId, setOpenId] = useState<string | null>(null);
  const { data: opened } = useTiData<{ id: string; result: IIocCheckResult }>(openId ? `/api/ioc-check/${openId}` : null);
  useEffect(() => {
    if (!opened) return;
    setResult(opened.result);
    setValue(opened.result.value);
    top.current?.scrollIntoView({ behavior: 'smooth' });
  }, [opened]);
  const open = async (id: string): Promise<void> => {
    setOpenId(id);
  };

  // From Threat Feeds: ?q=value (&mode=quick) runs a check; ?id= opens a saved one.
  useEffect(() => {
    if (started.current) return;
    const q = params?.get('q');
    const id = params?.get('id');
    if (q) {
      started.current = true;
      const m = params?.get('mode') === 'quick' ? 'quick' : 'deep';
      setMode(m);
      void analyze(q, m);
    } else if (id) {
      started.current = true;
      void open(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const rows = (history ?? []).filter(
    (r) => (!verdict || r.verdict === verdict) && (!type || r.type === type) && (!search || r.value.toLowerCase().includes(search.toLowerCase()))
  );

  const columns: GridColDef<IHistoryRow>[] = [
    {
      field: 'value',
      headerName: 'Value',
      flex: 2,
      minWidth: 260,
      renderCell: (p: GridRenderCellParams<IHistoryRow>) => (
        <Box className="cursor-pointer py-2 font-mono text-sm break-all hover:underline" onClick={(): Promise<void> => open(p.row.id)}>
          {p.row.value}
        </Box>
      )
    },
    { field: 'type', headerName: 'Type', width: 90, valueFormatter: (v: string) => v.toUpperCase() },
    {
      field: 'verdict',
      headerName: 'Verdict',
      width: 120,
      renderCell: (p: GridRenderCellParams<IHistoryRow>) => (
        <Chip size="small" color={VERDICT_COLOR[p.row.verdict]} variant={p.row.verdict === 'malicious' ? 'filled' : 'outlined'} label={p.row.verdict.charAt(0).toUpperCase() + p.row.verdict.slice(1)} />
      )
    },
    {
      field: 'score',
      headerName: 'Score',
      width: 90,
      type: 'number',
      renderCell: (p: GridRenderCellParams<IHistoryRow>) => (
        <Box className="font-mono font-bold" sx={{ color: p.row.score >= 75 ? 'error.main' : p.row.score >= 40 ? 'warning.main' : 'success.main' }}>
          {p.row.score}
        </Box>
      )
    },
    { field: 'hits', headerName: 'Hits / run', width: 100, valueGetter: (_v, row) => `${row.hits} / ${row.modulesRun}` },
    { field: 'mode', headerName: 'Mode', width: 90, valueFormatter: (v: string) => (v === 'deep' ? 'Deep' : 'Quick') },
    { field: 'createdBy', headerName: 'Checked by', width: 150 },
    { field: 'createdAt', headerName: 'Checked at', width: 160, valueFormatter: (v: string) => fmtDate(v) },
    {
      field: 'actions',
      headerName: 'Actions',
      width: 130,
      sortable: false,
      filterable: false,
      renderCell: (p: GridRenderCellParams<IHistoryRow>) => (
        <Box className="flex items-center">
          <Tooltip title={t('Open')}>
            <IconButton size="small" onClick={(): Promise<void> => open(p.row.id)}>
              <OpenIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('Check again')}>
            <IconButton size="small" onClick={(): Promise<void> => analyze(p.row.value, p.row.mode as 'deep' | 'quick')}>
              <RerunIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {!p.row.createdById || p.row.createdById === session?.id ? (
            <Tooltip title={t('Delete')}>
              <IconButton size="small" color="error" onClick={(): void => setToDelete(p.row)}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : null}
        </Box>
      )
    }
  ];

  const detected = guessType(value);

  return (
    <Box className="space-y-3" ref={top}>
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Other</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>AbuseIPDB</T>
        </Box>
      </Breadcrumbs>
      <Tabs value={tab} onChange={(_e, v: number): void => setTab(v)}>
        <Tab label={t('IP / URL / domain check')} />
        <Tab label={t('Bulk AbuseIPDB')} />
      </Tabs>
      {tab === 1 ? (
        <BulkAbuseIpdb />
      ) : (
        <>
          <Paper variant="outlined" className="space-y-2 p-3">
            <Box className="flex flex-wrap items-center gap-2">
              <TextField
                size="small"
                className="min-w-[280px] flex-1"
                placeholder={t('IP address, domain, URL or CVE (defanged is fine: hxxps://evil[.]com)')}
                value={value}
                onChange={(e): void => setValue(e.target.value)}
                onKeyDown={(e): void => {
                  if (e.key === 'Enter') void analyze();
                }}
                slotProps={{
                  input: {
                    className: 'font-mono',
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    endAdornment: detected ? (
                      <InputAdornment position="end">
                        <Chip size="small" color={detected === '?' ? 'default' : 'info'} variant="outlined" className="font-mono" label={detected} />
                      </InputAdornment>
                    ) : null
                  }
                }}
              />
              <TextField select size="small" value={mode} onChange={(e): void => setMode(e.target.value as 'deep' | 'quick')} sx={{ width: 200 }}>
                <MenuItem value="deep">{t('Deep + pivot')}</MenuItem>
                <MenuItem value="quick">{t('Quick (local only)')}</MenuItem>
              </TextField>
              <Button variant="contained" loading={busy} disabled={!value.trim()} onClick={(): Promise<void> => analyze()}>
                {t('Analyze')}
              </Button>
            </Box>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {mode === 'deep'
                ? t('Deep: AgenticSOC threat feeds, MISP, AgenticSOC threat intel and AbuseIPDB, plus Shodan InternetDB, GreyNoise, SANS ISC, ipinfo, Google DNS, RDAP, crt.sh, FIRST EPSS, CVE.org and PoC-in-GitHub. Those public services receive the value. A domain or URL is pivoted to its IP address.')
                : t('Quick: only the downloaded threat feeds, MISP, AgenticSOC threat intel and AbuseIPDB. No other service receives the value.')}
            </Box>
          </Paper>
          {result ? (
            <IocResult
              result={result}
              onPivot={(v): void => {
                void analyze(v, 'deep');
              }}
            />
          ) : (
            <Alert severity="info">{t('Enter a value and press Analyze, or open a past check from the history below.')}</Alert>
          )}
          {hasPermission('threat-feed.view') ? (
            <ThreatStreams
              onInvestigate={(v): void => {
                setMode('deep');
                void analyze(v, 'deep');
              }}
            />
          ) : null}
          <Box className="pt-2 text-lg font-semibold">{t('History')}</Box>
          <FilterBar>
            <SearchField value={search} onChange={setSearch} placeholder="Value" />
            <FilterSelect
              label="Verdict"
              value={verdict}
              onChange={setVerdict}
              width={150}
              options={['malicious', 'suspicious', 'clean', 'unknown'].map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) }))}
            />
            <FilterSelect label="Type" value={type} onChange={setType} width={130} options={['ip', 'domain', 'url', 'cve'].map((v) => ({ value: v, label: v.toUpperCase() }))} />
          </FilterBar>
          <CustomTable columns={columns} data={rows} isLoading={isLoading} />
          <CustomConfirmationDialog
            name={`check "${toDelete?.value ?? ''}"`}
            isOpenDialog={!!toDelete}
            isLoading={false}
            handleClose={(): void => setToDelete(null)}
            handleAction={async (): Promise<void> => {
              const target = toDelete;
              setToDelete(null);
              if (!target) return;
              await run('delete', `/api/ioc-check/${target.id}`, undefined, 'Deleting...');
              await mutate();
            }}
          />
        </>
      )}
    </Box>
  );
}

export default function OtherAbuseIPDBPage(): ReactElement {
  return (
    <Suspense>
      <CheckPage />
    </Suspense>
  );
}
