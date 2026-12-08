'use client';

import { labelCase } from '@/utils/label-case';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import { HuntCard, NewHuntDialog } from '@/components/threat-intel/HuntPanel';
import {
  ChipList,
  fmtDate,
  FilterBar,
  FilterSelect,
  HUNT_RESULT_COLOR,
  HUNT_RESULT_LABEL,
  JobStatusChip,
  ORIGIN_LABEL,
  PLATFORM_LABEL,
  PRIORITY_ORDER,
  PriorityChip,
  SearchField,
  TiBreadcrumbs,
  TiLink
} from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import {
  IAiCapabilities,
  IAiSearchResult,
  ITiArticle,
  ITiClientOption,
  ITiHunt,
  ITiHuntLog,
  ITiHuntRow,
  LOG_RUNNING,
  RUNNING_STATUSES,
  useTiAction,
  useTiData
} from '@/hooks/useThreatIntel';
import {
  Add as AddIcon,
  AutoAwesome as AiIcon,
  Delete as DeleteIcon,
  Hub as MispIcon,
  Search as SearchIcon,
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
  Paper,
  Tab,
  Tabs,
  TextField
} from '@mui/material';
import {
  GridActionsCellItem,
  GridActionsCellItemProps,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter, useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useMemo, useState } from 'react';

const includesText = (haystack: (string | null | undefined)[], needle: string) =>
  !needle ||
  haystack.some((value) => value?.toLowerCase().includes(needle.toLowerCase()));

const useClients = () =>
  useTiData<ITiClientOption[]>('/api/threat-hunting/client').data ?? [];

// ===================== Add article / AI search =====================

function AddArticleDialog(props: {
  open: boolean;
  onClose: () => void;
  onAdded: (id: string) => void;
}): ReactElement {
  const { run, isAction } = useTiAction();
  const [form, setForm] = useState({ link: '', title: '', summary: '', content: '' });
  const submit = async (): Promise<void> => {
    const response = await run<{ id: string }>(
      'post',
      '/api/threat-hunting/article',
      { ...form, origin: 'manual' },
      'Reading the article...'
    );
    if (response.isSuccess && response.data) {
      setForm({ link: '', title: '', summary: '', content: '' });
      props.onAdded(response.data.id);
    }
  };
  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle>Add Article</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            Paste the link. AgenticSOC reads the page, matches it to keywords and clients, and AI
            extracts the summary, techniques, CVEs and IOCs. If the page cannot be read (login or
            bot protection), paste the article text into Content.
          </Box>
          <TextField
            fullWidth
            autoFocus
            label="Link"
            placeholder="https://"
            value={form.link}
            onChange={(event): void => setForm({ ...form, link: event.target.value })}
          />
          <TextField
            fullWidth
            label="Title (optional)"
            value={form.title}
            onChange={(event): void => setForm({ ...form, title: event.target.value })}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Summary (optional)"
            value={form.summary}
            onChange={(event): void => setForm({ ...form, summary: event.target.value })}
          />
          <TextField
            fullWidth
            multiline
            minRows={5}
            label="Content (optional)"
            value={form.content}
            onChange={(event): void => setForm({ ...form, content: event.target.value })}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton
          label="Add & Analyse"
          fullWidth={false}
          isLoading={isAction}
          isDisable={!/^https?:\/\//i.test(form.link.trim())}
          handleAction={submit}
        />
      </DialogActions>
    </Dialog>
  );
}

interface IMispEventRow {
  id: string;
  info: string;
  date: string | null;
  org: string | null;
  threatLevel: string | null;
  attributeCount: number;
  tags: string[];
}

// Search MISP events and import one as an article: its IDS attributes become
// the IOC list, ready for an IOC hunt in SecOps or Sentinel.
function MispImportDialog(props: { open: boolean; onClose: () => void; onAdded: () => void }): ReactElement {
  const router = useRouter();
  const { run } = useTiAction();
  const [query, setQuery] = useState('');
  const [days, setDays] = useState(30);
  const [results, setResults] = useState<IMispEventRow[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const search = async (): Promise<void> => {
    setSearching(true);
    setError(null);
    const response = await run<IMispEventRow[]>(
      'post',
      '/api/threat-hunting/misp',
      { action: 'search', query, days },
      'Searching MISP...',
      { silent: true }
    );
    setSearching(false);
    if (response.isSuccess) setResults(response.data ?? []);
    else setError(response.message);
  };
  const importEvent = async (event: IMispEventRow): Promise<void> => {
    setImporting(event.id);
    const response = await run<{ id: string }>('post', '/api/threat-hunting/misp', { eventId: event.id }, 'Importing...');
    setImporting(null);
    if (response.isSuccess && response.data?.id) {
      setAdded({ ...added, [event.id]: response.data.id });
      props.onAdded();
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle>Import from MISP</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            Search MISP events by title, or by tag (a value with &quot;:&quot;, e.g.
            misp-galaxy:ransomware=&quot;Akira&quot;). An imported event becomes an article whose IOCs are
            the event&apos;s IDS attributes, ready for an IOC hunt. Nothing is written to MISP.
          </Box>
          <Box className="flex flex-wrap gap-2">
            <TextField
              size="small"
              className="min-w-[260px] flex-1"
              label="Title text or tag (empty = latest events)"
              value={query}
              onChange={(e): void => setQuery(e.target.value)}
              onKeyDown={(e): void => {
                if (e.key === 'Enter') void search();
              }}
            />
            <TextField
              size="small"
              type="number"
              label="Days back"
              className="w-[120px]"
              value={days}
              onChange={(e): void => setDays(Number(e.target.value) || 30)}
              slotProps={{ htmlInput: { min: 1, max: 365 } }}
            />
            <CustomButton label="Search" fullWidth={false} startIcon={<SearchIcon />} isLoading={searching} handleAction={search} />
          </Box>
          {error ? <Alert severity="error">{error}</Alert> : null}
          {results ? (
            results.length ? (
              <Box className="max-h-[420px] space-y-2 overflow-auto">
                {results.map((event) => (
                  <Paper key={event.id} variant="outlined" className="flex items-start justify-between gap-3 p-3">
                    <Box className="min-w-0">
                      <Box className="font-semibold">
                        #{event.id} {event.info}
                      </Box>
                      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                        {[event.date, event.org, event.threatLevel ? `threat level ${event.threatLevel}` : null, `${event.attributeCount} attribute(s)`]
                          .filter(Boolean)
                          .join(' · ')}
                      </Box>
                      {event.tags.length ? <ChipList items={event.tags} /> : null}
                    </Box>
                    {added[event.id] ? (
                      <CustomButton
                        label="Open"
                        variant="outlined"
                        fullWidth={false}
                        handleAction={(): void => router.push(`/demc/threat-intel/hunting/${added[event.id]}`)}
                      />
                    ) : (
                      <CustomButton
                        label="Import"
                        fullWidth={false}
                        isLoading={importing === event.id}
                        isDisable={!!importing}
                        handleAction={(): Promise<void> => importEvent(event)}
                      />
                    )}
                  </Paper>
                ))}
              </Box>
            ) : (
              <Box className="text-sm">No MISP event found.</Box>
            )
          ) : null}
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Close" variant="text" fullWidth={false} handleAction={props.onClose} />
      </DialogActions>
    </Dialog>
  );
}

function AiSearchDialog(props: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}): ReactElement {
  const { run, isAction } = useTiAction();
  const ai = useTiData<IAiCapabilities>('/api/threat-hunting/capability').data;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<IAiSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [added, setAdded] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const search = async (): Promise<void> => {
    setSearching(true);
    setError(null);
    const response = await run<IAiSearchResult[]>(
      'post',
      '/api/threat-hunting/search',
      { query },
      'AI is searching the web...',
      { silent: true }
    );
    setSearching(false);
    if (response.isSuccess) setResults(response.data ?? []);
    else setError(response.message);
  };
  const add = async (item: IAiSearchResult): Promise<void> => {
    const response = await run<{ id: string }>(
      'post',
      '/api/threat-hunting/article',
      { link: item.url, title: item.title, summary: item.summary, source: item.source, origin: 'ai_search' },
      'Adding the article...'
    );
    if (response.isSuccess && response.data) {
      setAdded({ ...added, [item.url]: response.data.id });
      props.onAdded();
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle>Find Articles with AI</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            AI searches the web ({ai?.webSearch?.label ?? 'web search'}) for
            recent articles, advisories and research on a threat, CVE, product or campaign. Pick
            the ones to add; each is then analysed for IOCs.
          </Box>
          <Box className="flex gap-2">
            <TextField
              fullWidth
              autoFocus
              size="small"
              label="Topic"
              placeholder="e.g. Fortinet FortiGate zero-day, Scattered Spider, CVE-2026-1234"
              value={query}
              onChange={(event): void => setQuery(event.target.value)}
              onKeyDown={(event): void => {
                if (event.key === 'Enter' && query.trim().length >= 3 && !searching) void search();
              }}
            />
            <Box className="w-40">
              <CustomButton
                label="Search"
                startIcon={<SearchIcon />}
                isLoading={searching}
                isDisable={query.trim().length < 3}
                handleAction={search}
              />
            </Box>
          </Box>
          {ai && !ai.webSearch ? (
            <Alert severity="warning">
              Needs web search: an Anthropic, Gemini, OpenRouter or OpenAI provider in Admin &gt; AI Provider, or a search backend in Admin &gt; Integrations.
            </Alert>
          ) : null}
          {searching ? (
            <Alert severity="info" icon={<CircularProgress size={18} />}>
              Searching. This can take up to a minute.
            </Alert>
          ) : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
          {results && results.length === 0 ? (
            <Alert severity="warning">No articles found. Try a different topic.</Alert>
          ) : null}
          {(results ?? []).map((item) => (
            <Paper key={item.url} variant="outlined" className="flex items-start gap-3 p-3">
              <Box className="flex-1">
                <Box className="font-bold">{item.title}</Box>
                <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                  {item.source} ·{' '}
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="break-all hover:underline">
                    {item.url}
                  </a>
                </Box>
                {item.summary ? <Box className="mt-1 text-sm">{item.summary}</Box> : null}
              </Box>
              <Box className="w-28">
                {added[item.url] ? (
                  <TiLink href={`/demc/threat-intel/hunting/${added[item.url]}`}>
                    <Chip color="success" label="Added · open" size="small" clickable />
                  </TiLink>
                ) : (
                  <CustomButton
                    label="Add"
                    variant="outlined"
                    startIcon={<AddIcon />}
                    isLoading={isAction}
                    handleAction={(): Promise<void> => add(item)}
                  />
                )}
              </Box>
            </Paper>
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Close" variant="text" fullWidth={false} handleAction={props.onClose} />
      </DialogActions>
    </Dialog>
  );
}

// ===================== Articles tab =====================

function ArticlesTab(): ReactElement {
  const ai = useTiData<IAiCapabilities>('/api/threat-hunting/capability').data;
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-hunting.manage');
  const clients = useClients();
  const { data, isLoading, mutate } = useTiData<ITiArticle[]>(
    '/api/threat-hunting/article',
    (latest) =>
      latest?.some((a) => RUNNING_STATUSES.includes(a.analysisStatus)) ? 5000 : 0
  );
  const { run } = useTiAction();
  const [dialog, setDialog] = useState<'add' | 'search' | 'misp' | null>(null);
  const [client, setClient] = useState('');
  const [priority, setPriority] = useState('');
  const [status, setStatus] = useState('');
  const [origin, setOrigin] = useState('');
  const [iocs, setIocs] = useState('');
  const [search, setSearch] = useState('');

  const rows = (data ?? []).filter(
    (article) =>
      (!client || article.matchedClients.some((c) => c.id === client)) &&
      (!priority ||
        (priority === 'none' ? !article.priority : article.priority === priority)) &&
      (!status || article.analysisStatus === status) &&
      (!origin || article.origin === origin) &&
      (!iocs || (iocs === 'yes' ? article.iocCount > 0 : article.iocCount === 0)) &&
      includesText([article.title, article.summary, article.source], search)
  );

  const columns: GridColDef<ITiArticle>[] = [
    {
      field: 'publishedAt',
      headerName: 'Published',
      type: 'string',
      width: 150,
      renderCell: (params) => <Box className="text-sm">{fmtDate(params.row.publishedAt)}</Box>
    },
    {
      field: 'title',
      headerName: 'Article',
      flex: 2,
      minWidth: 320,
      renderCell: (params: GridRenderCellParams<ITiArticle>) => (
        <Box className="py-2">
          <Box className="font-bold">
            <TiLink href={`/demc/threat-intel/hunting/${params.row.id}`}>{params.row.title}</TiLink>
          </Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {params.row.source} · {ORIGIN_LABEL[params.row.origin] ?? params.row.origin}
          </Box>
        </Box>
      )
    },
    {
      field: 'matchedClients',
      headerName: 'Clients',
      flex: 1,
      minWidth: 180,
      valueGetter: (_value, row) => row.matchedClients.map((c) => c.name).join(', '),
      renderCell: (params: GridRenderCellParams<ITiArticle>) =>
        params.row.matchedClients.length ? (
          <ChipList items={params.row.matchedClients.map((c) => c.name)} max={3} color="secondary" />
        ) : (
          <Box sx={{ color: 'text.secondary' }}>No match</Box>
        )
    },
    {
      field: 'priority',
      headerName: 'Priority',
      width: 110,
      sortComparator: (a: string | null, b: string | null) =>
        (PRIORITY_ORDER[a ?? ''] ?? 9) - (PRIORITY_ORDER[b ?? ''] ?? 9),
      renderCell: (params) => <PriorityChip priority={params.row.priority} />
    },
    {
      field: 'analysisStatus',
      headerName: 'AI analysis',
      width: 120,
      renderCell: (params) => (
        <JobStatusChip status={params.row.analysisStatus} error={params.row.analysisError} />
      )
    },
    { field: 'iocCount', headerName: 'IOCs', type: 'number', width: 80 },
    { field: 'huntCount', headerName: 'Hunts', type: 'number', width: 80 },
    {
      field: 'actions',
      type: 'actions',
      headerName: 'Actions',
      width: 110,
      getActions: (params: GridRowParams<ITiArticle>): ReactElement<GridActionsCellItemProps>[] => [
        <GridActionsCellItem
          key="open"
          icon={<ViewIcon />}
          label="Open"
          title="Open"
          onClick={(): void => router.push(`/demc/threat-intel/hunting/${params.row.id}`)}
        />,
        ...(canManage
          ? [
              <GridActionsCellItem
                key="analyze"
                icon={<AiIcon />}
                label="Analyse with AI"
                title={params.row.analysisStatus === 'done' ? 'Re-analyse with AI' : 'Analyse with AI'}
                disabled={params.row.analysisStatus === 'running'}
                onClick={async (): Promise<void> => {
                  await run('post', `/api/threat-hunting/analyze/${params.row.id}`, {}, 'Starting AI analysis...');
                  await mutate();
                }}
              />
            ]
          : [])
      ]
    }
  ];

  return (
    <Box className="space-y-3">
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Title, summary, source" />
        <FilterSelect
          label="Client"
          value={client}
          onChange={setClient}
          options={clients.map((c) => ({ value: c.id, label: c.name }))}
        />
        <FilterSelect
          label="Priority"
          value={priority}
          onChange={setPriority}
          width={130}
          options={[
            { value: 'critical', label: 'Critical' },
            { value: 'high', label: 'High' },
            { value: 'medium', label: 'Medium' },
            { value: 'low', label: 'Low' },
            { value: 'none', label: 'Not rated' }
          ]}
        />
        <FilterSelect
          label="AI analysis"
          value={status}
          onChange={setStatus}
          width={140}
          options={['pending', 'running', 'done', 'failed'].map((s) => ({ value: s, label: labelCase(s) }))}
        />
        <FilterSelect
          label="Origin"
          value={origin}
          onChange={setOrigin}
          width={140}
          options={Object.entries(ORIGIN_LABEL).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          label="IOCs"
          value={iocs}
          onChange={setIocs}
          width={120}
          options={[
            { value: 'yes', label: 'Has IOCs' },
            { value: 'no', label: 'No IOCs' }
          ]}
        />
        <Box className="flex-1" />
        {canManage ? (
          <Box className="flex gap-2">
            {ai?.enrichment?.misp ? (
              <CustomButton
                label="Import from MISP"
                variant="outlined"
                fullWidth={false}
                startIcon={<MispIcon />}
                handleAction={(): void => setDialog('misp')}
              />
            ) : null}
            <CustomButton
              label="Find with AI"
              variant="outlined"
              fullWidth={false}
              startIcon={<AiIcon />}
              handleAction={(): void => setDialog('search')}
            />
            <CustomButton
              label="Add Article"
              fullWidth={false}
              startIcon={<AddIcon />}
              handleAction={(): void => setDialog('add')}
            />
          </Box>
        ) : null}
      </FilterBar>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
      <AddArticleDialog
        open={dialog === 'add'}
        onClose={(): void => setDialog(null)}
        onAdded={(id): void => {
          setDialog(null);
          router.push(`/demc/threat-intel/hunting/${id}`);
        }}
      />
      <MispImportDialog
        open={dialog === 'misp'}
        onClose={(): void => setDialog(null)}
        onAdded={(): void => void mutate()}
      />
      <AiSearchDialog
        open={dialog === 'search'}
        onClose={(): void => setDialog(null)}
        onAdded={(): void => void mutate()}
      />
    </Box>
  );
}

// ===================== Hunts tab =====================

function HuntDialog(props: {
  huntId: string;
  onClose: () => void;
  onChanged: () => void;
  clients: ITiClientOption[];
  canManage: boolean;
}): ReactElement {
  const { data, mutate } = useTiData<ITiHunt & { article: { id: string; title: string } | null }>(
    `/api/threat-hunting/hunt/${props.huntId}`,
    (latest) =>
      latest?.queryStatus === 'running' ||
      latest?.logs.some((log) => LOG_RUNNING.includes(log.status ?? ''))
        ? 4000
        : 0
  );
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="xl">
      <DialogTitle>Hunt</DialogTitle>
      <DialogContent>
        {data ? (
          <HuntCard
            hunt={data}
            clients={props.clients}
            canManage={props.canManage}
            articleLink={data.article}
            onChanged={(): void => {
              void mutate();
              props.onChanged();
            }}
          />
        ) : (
          <Box className="flex justify-center p-6">
            <CircularProgress />
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <CustomButton label="Close" variant="text" fullWidth={false} handleAction={props.onClose} />
      </DialogActions>
    </Dialog>
  );
}

function HuntsTab(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-hunting.manage');
  const clients = useClients();
  const { data, isLoading, mutate } = useTiData<ITiHuntRow[]>(
    '/api/threat-hunting/hunt',
    (latest) => (latest?.some((h) => h.queryStatus === 'running') ? 5000 : 0)
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [client, setClient] = useState('');
  const [lastResult, setLastResult] = useState('');
  const [search, setSearch] = useState('');

  const rows = (data ?? []).filter(
    (hunt) =>
      (!type || hunt.type === type) &&
      (!status || hunt.status === status) &&
      (!client || hunt.customerId === client || !hunt.customerId) &&
      (!lastResult ||
        (lastResult === 'never' ? !hunt.lastLog : hunt.lastLog?.result === lastResult)) &&
      includesText([hunt.title, hunt.hypothesis, hunt.article?.title], search)
  );

  const columns: GridColDef<ITiHuntRow>[] = [
    {
      field: 'title',
      headerName: 'Hunt',
      flex: 2,
      minWidth: 300,
      renderCell: (params: GridRenderCellParams<ITiHuntRow>) => (
        <Box className="py-2">
          <Box className="cursor-pointer font-bold hover:underline" onClick={(): void => setOpenId(params.row.id)}>
            {params.row.title}
          </Box>
          {params.row.article ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              <TiLink href={`/demc/threat-intel/hunting/${params.row.article.id}`}>
                {params.row.article.title}
              </TiLink>
            </Box>
          ) : null}
        </Box>
      )
    },
    {
      field: 'type',
      headerName: 'Type',
      width: 140,
      valueGetter: (_value, row) => (row.type === 'ioc' ? 'IOC-based' : 'Hypothesis-based'),
      renderCell: (params) => (
        <Chip
          size="small"
          color={params.row.type === 'ioc' ? 'secondary' : 'primary'}
          label={params.row.type === 'ioc' ? 'IOC-based' : 'Hypothesis'}
        />
      )
    },
    {
      field: 'customerName',
      headerName: 'Client',
      width: 160,
      valueGetter: (_value, row) => row.customerName ?? 'All matched',
    },
    {
      field: 'queries',
      headerName: 'Queries',
      width: 170,
      valueGetter: (_value, row) =>
        [row.hasSecops ? 'SecOps' : '', row.hasSentinel ? 'Sentinel' : ''].filter(Boolean).join(', '),
      renderCell: (params) =>
        params.row.queryStatus === 'running' || params.row.queryStatus === 'failed' ? (
          <JobStatusChip status={params.row.queryStatus} error={params.row.queryError} />
        ) : (
          <Box className="flex gap-1">
            {params.row.hasSecops ? <Chip size="small" variant="outlined" label="SecOps" /> : null}
            {params.row.hasSentinel ? <Chip size="small" variant="outlined" label="Sentinel" /> : null}
            {!params.row.hasSecops && !params.row.hasSentinel ? (
              <Box sx={{ color: 'text.secondary' }}>None</Box>
            ) : null}
          </Box>
        )
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 100,
      renderCell: (params) => (
        <Chip
          size="small"
          color={params.row.status === 'ready' ? 'warning' : params.row.status === 'closed' ? 'default' : 'info'}
          label={labelCase(params.row.status)}
        />
      )
    },
    {
      field: 'lastLog',
      headerName: 'Last result',
      width: 220,
      valueGetter: (_value, row) =>
        row.lastLog ? HUNT_RESULT_LABEL[row.lastLog.result] : 'Not run',
      renderCell: (params) =>
        params.row.lastLog ? (
          <Box className="py-1">
            <Chip
              size="small"
              color={HUNT_RESULT_COLOR[params.row.lastLog.result] ?? 'default'}
              label={HUNT_RESULT_LABEL[params.row.lastLog.result] ?? params.row.lastLog.result}
            />
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {params.row.lastLog.customerName ?? ''} · {fmtDate(params.row.lastLog.ranAt)} ·{' '}
              {params.row.logCount} run(s)
            </Box>
          </Box>
        ) : (
          <Box sx={{ color: 'text.secondary' }}>Not run</Box>
        )
    },
    {
      field: 'updatedAt',
      headerName: 'Updated',
      type: 'string',
      width: 150,
      renderCell: (params) => <Box className="text-sm">{fmtDate(params.row.updatedAt)}</Box>
    },
    {
      field: 'actions',
      type: 'actions',
      headerName: '',
      width: 60,
      getActions: (params: GridRowParams<ITiHuntRow>): ReactElement<GridActionsCellItemProps>[] => [
        <GridActionsCellItem
          key="open"
          icon={<ViewIcon />}
          label="Open"
          title="Open"
          onClick={(): void => setOpenId(params.row.id)}
        />
      ]
    }
  ];

  return (
    <Box className="space-y-3">
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Title, hypothesis, article" />
        <FilterSelect
          label="Type"
          value={type}
          onChange={setType}
          width={150}
          options={[
            { value: 'ioc', label: 'IOC-based' },
            { value: 'hypothesis', label: 'Hypothesis-based' }
          ]}
        />
        <FilterSelect
          label="Status"
          value={status}
          onChange={setStatus}
          width={120}
          options={['draft', 'ready', 'closed'].map((s) => ({ value: s, label: labelCase(s) }))}
        />
        <FilterSelect
          label="Client"
          value={client}
          onChange={setClient}
          options={clients.map((c) => ({ value: c.id, label: c.name }))}
        />
        <FilterSelect
          label="Last result"
          value={lastResult}
          onChange={setLastResult}
          width={150}
          options={[
            ...Object.entries(HUNT_RESULT_LABEL).map(([value, label]) => ({ value, label })),
            { value: 'never', label: 'Not run' }
          ]}
        />
        <Box className="flex-1" />
        {canManage ? (
          <Box>
            <CustomButton
              label="New Hypothesis Hunt"
              fullWidth={false}
              startIcon={<AddIcon />}
              handleAction={(): void => setCreating(true)}
            />
          </Box>
        ) : null}
      </FilterBar>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
      <NewHuntDialog
        open={creating}
        clients={clients}
        onClose={(): void => setCreating(false)}
        onCreated={(id): void => {
          setCreating(false);
          void mutate();
          setOpenId(id);
        }}
      />
      {openId ? (
        <HuntDialog
          huntId={openId}
          clients={clients}
          canManage={canManage}
          onClose={(): void => setOpenId(null)}
          onChanged={(): void => void mutate()}
        />
      ) : null}
    </Box>
  );
}

// ===================== Hunt log tab =====================

function HuntLogTab(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-hunting.manage');
  const clients = useClients();
  const { run } = useTiAction();
  const { data, isLoading, mutate } = useTiData<ITiHuntLog[]>('/api/threat-hunting/hunt-log', (latest) =>
    latest?.some((log) => LOG_RUNNING.includes(log.status ?? '')) ? 5000 : 0
  );
  const [client, setClient] = useState('');
  const [platform, setPlatform] = useState('');
  const [result, setResult] = useState('');
  const [search, setSearch] = useState('');

  const rows = (data ?? []).filter(
    (log) =>
      (!client || log.customerId === client) &&
      (!platform || log.platform === platform) &&
      (!result || log.result === result) &&
      includesText([log.hunt?.title, log.hunt?.article?.title, log.notes], search)
  );

  const columns: GridColDef<ITiHuntLog>[] = [
    {
      field: 'ranAt',
      headerName: 'Ran at',
      type: 'string',
      width: 150,
      renderCell: (params) => <Box className="text-sm">{fmtDate(params.row.ranAt)}</Box>
    },
    {
      field: 'hunt',
      headerName: 'Hunt',
      flex: 2,
      minWidth: 260,
      valueGetter: (_value, row) => row.hunt?.title ?? '',
      renderCell: (params: GridRenderCellParams<ITiHuntLog>) => (
        <Box className="py-2">
          <Box className="font-bold">{params.row.hunt?.title}</Box>
          {params.row.hunt?.article ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              <TiLink href={`/demc/threat-intel/hunting/${params.row.hunt.article.id}`}>
                {params.row.hunt.article.title}
              </TiLink>
            </Box>
          ) : null}
        </Box>
      )
    },
    {
      field: 'customerName',
      headerName: 'Client',
      width: 160,
      valueGetter: (_value, row) => row.customerName ?? '-'
    },
    {
      field: 'platform',
      headerName: 'Platform',
      width: 180,
      valueGetter: (_value, row) =>
        `${PLATFORM_LABEL[row.platform] ?? row.platform}${row.source === 'secops_mcp' ? ' (MCP)' : ''}`
    },
    {
      field: 'result',
      headerName: 'Result',
      width: 150,
      valueGetter: (_value, row) =>
        row.status === 'running' ? 'Running' : HUNT_RESULT_LABEL[row.result] ?? row.result,
      renderCell: (params) =>
        params.row.status === 'running' ? (
          <JobStatusChip status="running" />
        ) : (
          <Chip
            size="small"
            color={HUNT_RESULT_COLOR[params.row.result] ?? 'default'}
            label={`${HUNT_RESULT_LABEL[params.row.result] ?? params.row.result}${params.row.hitCount ? ` (${params.row.hitCount})` : ''}`}
            title={params.row.error ?? undefined}
          />
        )
    },
    { field: 'timeRange', headerName: 'Range', width: 130 },
    {
      field: 'notes',
      headerName: 'Notes',
      flex: 1,
      minWidth: 220,
      renderCell: (params) => <Box className="py-1 text-xs whitespace-pre-wrap">{params.row.notes}</Box>
    },
    ...(canManage
      ? [
          {
            field: 'actions',
            type: 'actions',
            headerName: '',
            width: 60,
            getActions: (params: GridRowParams<ITiHuntLog>): ReactElement<GridActionsCellItemProps>[] => [
              <GridActionsCellItem
                key="delete"
                icon={<DeleteIcon />}
                label="Delete"
                title="Delete"
                onClick={async (): Promise<void> => {
                  const response = await run('delete', `/api/threat-hunting/hunt-log/${params.row.id}`, undefined, 'Deleting...');
                  if (response.isSuccess) await mutate();
                }}
              />
            ]
          } as GridColDef<ITiHuntLog>
        ]
      : [])
  ];

  return (
    <Box className="space-y-3">
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Hunt, article, notes" />
        <FilterSelect
          label="Client"
          value={client}
          onChange={setClient}
          options={clients.map((c) => ({ value: c.id, label: c.name }))}
        />
        <FilterSelect
          label="Platform"
          value={platform}
          onChange={setPlatform}
          options={Object.entries(PLATFORM_LABEL).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          label="Result"
          value={result}
          onChange={setResult}
          width={150}
          options={Object.entries(HUNT_RESULT_LABEL).map(([value, label]) => ({ value, label }))}
        />
      </FilterBar>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
    </Box>
  );
}

// ===================== Page =====================

const TABS = ['articles', 'hunts', 'log'];

function HuntingContent(): ReactElement {
  const params = useSearchParams();
  const router = useRouter();
  const initial = Math.max(0, TABS.indexOf(params?.get('tab') ?? 'articles'));
  const [tab, setTab] = useState(initial);
  const summary = useMemo(
    () => [
      'IOC-based: AI extracts the indicators from an article and AgenticSOC builds sweep queries.',
      'Hypothesis-based: describe the behaviour and AI writes the queries for each platform.'
    ],
    []
  );

  return (
    <Box className="space-y-3">
      <TiBreadcrumbs items={['Threat Hunting']} />
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {summary.join(' ')}
      </Box>
      <Tabs
        value={tab}
        onChange={(_event, value: number): void => {
          setTab(value);
          router.replace(`/demc/threat-intel/hunting?tab=${TABS[value]}`);
        }}
        textColor="secondary"
        indicatorColor="secondary"
      >
        <Tab label="Articles" />
        <Tab label="Hunts" />
        <Tab label="Hunt Log" />
      </Tabs>
      {tab === 0 ? <ArticlesTab /> : tab === 1 ? <HuntsTab /> : <HuntLogTab />}
    </Box>
  );
}

export default function ThreatHuntingPage(): ReactElement {
  return (
    <Suspense fallback={null}>
      <HuntingContent />
    </Suspense>
  );
}
