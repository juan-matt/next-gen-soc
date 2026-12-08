'use client';

import { labelCase } from '@/utils/label-case';
import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomTable from '@/components/custom/CustomTable';
import {
  ChipList,
  fmtDate,
  FilterBar,
  FilterSelect,
  HUNT_RESULT_COLOR,
  HUNT_RESULT_LABEL,
  JobStatusChip,
  KEYWORD_TYPE_HELP,
  KEYWORD_TYPE_LABEL,
  PLATFORM_LABEL,
  PRIORITY_ORDER,
  PriorityChip,
  SearchField,
  TiBreadcrumbs,
  TiLink
} from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import {
  ITiArticle,
  ITiClient,
  ITiKeyword,
  RUNNING_STATUSES,
  useTiAction,
  useTiData
} from '@/hooks/useThreatIntel';
import {
  Add as AddIcon,
  AutoAwesome as AiIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Sync as SyncIcon
} from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Paper,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip
} from '@mui/material';
import {
  GridActionsCellItem,
  GridActionsCellItemProps,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { ReactElement, useMemo, useState } from 'react';

const includesText = (haystack: (string | null | undefined)[], needle: string) =>
  !needle ||
  haystack.some((value) => value?.toLowerCase().includes(needle.toLowerCase()));

// ===================== Clients =====================

function ClientsTab(props: {
  onShowArticles: (clientId: string) => void;
}): ReactElement {
  const { data, isLoading } = useTiData<ITiClient[]>('/api/threat-intel/client');
  const noLogSources = (data ?? []).filter((client) => client.logTypeCount === 0);
  const [platform, setPlatform] = useState('');
  const [state, setState] = useState('');
  const [search, setSearch] = useState('');

  const platforms = useMemo(
    () => [...new Set((data ?? []).flatMap((client) => client.platforms))].sort(),
    [data]
  );
  const rows = (data ?? []).filter(
    (client) =>
      (!platform || client.platforms.includes(platform)) &&
      (!state ||
        (state === 'matches' && client.matches > 0) ||
        (state === 'ready' && client.readyToHunt > 0) ||
        (state === 'hits' && client.lastRun?.result === 'hits') ||
        (state === 'never' && !client.lastRun)) &&
      includesText([client.name, client.code], search)
  );

  const columns: GridColDef<ITiClient>[] = [
    {
      field: 'name',
      headerName: 'Client',
      flex: 1,
      minWidth: 180,
      renderCell: (params: GridRenderCellParams<ITiClient>) => (
        <Box className="py-1">
          <Box className="font-bold">{params.row.name}</Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {params.row.code} · {params.row.logTypeCount} log type(s)
          </Box>
        </Box>
      )
    },
    {
      field: 'platforms',
      headerName: 'Platforms',
      flex: 1,
      minWidth: 200,
      valueGetter: (_value, row) => row.platforms.join(', '),
      renderCell: (params: GridRenderCellParams<ITiClient>) =>
        params.row.platforms.length ? (
          <ChipList items={params.row.platforms} />
        ) : (
          <Box sx={{ color: 'text.secondary' }}>-</Box>
        )
    },
    {
      field: 'matches',
      headerName: 'Matches',
      type: 'number',
      width: 130,
      renderCell: (params: GridRenderCellParams<ITiClient>) =>
        params.row.matches ? (
          <Tooltip title="Show matched articles">
            <Box
              className="cursor-pointer hover:underline"
              onClick={(): void => props.onShowArticles(params.row.id)}
            >
              {params.row.matches}
              {params.row.highPriority ? (
                <Box component="span" className="ml-1 text-xs" sx={{ color: 'error.main' }}>
                  ({params.row.highPriority} high+)
                </Box>
              ) : null}
            </Box>
          </Tooltip>
        ) : (
          <Box>0</Box>
        )
    },
    {
      field: 'readyToHunt',
      headerName: 'Ready to hunt',
      type: 'number',
      width: 130,
      renderCell: (params: GridRenderCellParams<ITiClient>) =>
        params.row.readyToHunt ? (
          <Tooltip title="Hunts with queries ready that have not been run for this client yet">
            <Box className="font-bold" sx={{ color: 'warning.main' }}>
              <TiLink href="/demc/threat-intel/hunting?tab=hunts">
                {params.row.readyToHunt}
              </TiLink>
            </Box>
          </Tooltip>
        ) : (
          <Box>0</Box>
        )
    },
    {
      field: 'lastRun',
      headerName: 'Result last run',
      flex: 1,
      minWidth: 240,
      valueGetter: (_value, row) =>
        row.lastRun ? HUNT_RESULT_LABEL[row.lastRun.result] : 'Never run',
      renderCell: (params: GridRenderCellParams<ITiClient>) => {
        const run = params.row.lastRun;
        if (!run) return <Box sx={{ color: 'text.secondary' }}>Never run</Box>;
        return (
          <Box className="py-1">
            <Chip
              size="small"
              color={HUNT_RESULT_COLOR[run.result] ?? 'default'}
              label={`${HUNT_RESULT_LABEL[run.result] ?? run.result}${run.hitCount ? ` (${run.hitCount})` : ''}`}
            />
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {run.huntTitle} · {PLATFORM_LABEL[run.platform] ?? run.platform} ·{' '}
              {fmtDate(run.ranAt)}
            </Box>
          </Box>
        );
      }
    }
  ];

  return (
    <Box className="space-y-3">
      {noLogSources.length ? (
        <Alert severity="info">
          {noLogSources.map((client) => client.name).join(', ')}{' '}
          {noLogSources.length === 1 ? 'has' : 'have'} no log sources in Manage &gt; Asset yet, so
          no news can be matched to {noLogSources.length === 1 ? 'its' : 'their'} log sources. Add
          the assets with vendor and product (e.g. Fortinet FortiGate), or add keywords for the
          client in the Keywords tab.
        </Alert>
      ) : null}
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Client name or code" />
        <FilterSelect
          label="Platform"
          value={platform}
          onChange={setPlatform}
          options={platforms.map((p) => ({ value: p, label: p }))}
        />
        <FilterSelect
          label="Show"
          value={state}
          onChange={setState}
          width={200}
          options={[
            { value: 'matches', label: 'Has matched articles' },
            { value: 'ready', label: 'Has hunts ready' },
            { value: 'hits', label: 'Last run found hits' },
            { value: 'never', label: 'Never hunted' }
          ]}
        />
      </FilterBar>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
    </Box>
  );
}

// ===================== Articles =====================

function ArticlesTab(props: {
  clientFilter: string;
  setClientFilter: (value: string) => void;
}): ReactElement {
  const { hasPermission } = useSession();
  const canAnalyze = hasPermission('threat-hunting.manage');
  const canSync = hasPermission('threat-intel.manage');
  const { data, isLoading, mutate } = useTiData<ITiArticle[]>(
    '/api/threat-intel/article',
    (latest) =>
      latest?.some((a) => RUNNING_STATUSES.includes(a.analysisStatus)) ? 5000 : 0
  );
  const { data: clients } = useTiData<ITiClient[]>('/api/threat-intel/client');
  const { data: keywordList } = useTiData<ITiKeyword[]>('/api/threat-intel/keyword');
  const noKeywords = !!keywordList && !keywordList.some((k) => k.isActive);
  const { run, isAction } = useTiAction();
  const [keywordType, setKeywordType] = useState('');
  const [priority, setPriority] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const sources = useMemo(
    () => [...new Set((data ?? []).map((a) => a.source))].sort(),
    [data]
  );
  const rows = (data ?? []).filter(
    (article) =>
      (!props.clientFilter ||
        article.matchedClients.some((c) => c.id === props.clientFilter)) &&
      (!keywordType ||
        article.matchedKeywords.some((k) => k.type === keywordType)) &&
      (!priority ||
        (priority === 'none' ? !article.priority : article.priority === priority)) &&
      (!source || article.source === source) &&
      (!status || article.analysisStatus === status) &&
      includesText(
        [article.title, article.summary, ...article.matchedKeywords.map((k) => k.value)],
        search
      )
  );

  const analyze = async (id: string): Promise<void> => {
    await run('post', `/api/threat-hunting/analyze/${id}`, {}, 'Starting AI analysis...');
    await mutate();
  };
  const sync = async (): Promise<void> => {
    await run('post', '/api/threat-intel/article/sync', {}, 'Scanning news feeds...');
    await mutate();
  };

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
            <TiLink href={`/demc/threat-intel/hunting/${params.row.id}`}>
              {params.row.title}
            </TiLink>
          </Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {params.row.source} ·{' '}
            <a href={params.row.link} target="_blank" rel="noopener noreferrer" className="hover:underline">
              open original
            </a>
          </Box>
        </Box>
      )
    },
    {
      field: 'matchedKeywords',
      headerName: 'Keywords',
      flex: 1,
      minWidth: 200,
      valueGetter: (_value, row) => row.matchedKeywords.map((k) => k.value).join(', '),
      renderCell: (params: GridRenderCellParams<ITiArticle>) => (
        <ChipList items={params.row.matchedKeywords.map((k) => k.value)} max={4} />
      )
    },
    {
      field: 'matchedClients',
      headerName: 'Clients',
      flex: 1,
      minWidth: 180,
      valueGetter: (_value, row) => row.matchedClients.map((c) => c.name).join(', '),
      renderCell: (params: GridRenderCellParams<ITiArticle>) => (
        <ChipList
          items={params.row.matchedClients.map((c) => c.name)}
          max={3}
          color="secondary"
        />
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
    ...(canAnalyze
      ? [
          {
            field: 'actions',
            type: 'actions',
            headerName: 'Actions',
            width: 80,
            getActions: (params: GridRowParams<ITiArticle>): ReactElement<GridActionsCellItemProps>[] => [
              <GridActionsCellItem
                key="analyze"
                icon={<AiIcon />}
                label={params.row.analysisStatus === 'done' ? 'Re-analyse' : 'Analyse with AI'}
                title={params.row.analysisStatus === 'done' ? 'Re-analyse' : 'Analyse with AI'}
                disabled={params.row.analysisStatus === 'running'}
                onClick={(): Promise<void> => analyze(params.row.id)}
              />
            ]
          } as GridColDef<ITiArticle>
        ]
      : [])
  ];

  return (
    <Box className="space-y-3">
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Title, summary, keyword" />
        <FilterSelect
          label="Client"
          value={props.clientFilter}
          onChange={props.setClientFilter}
          options={(clients ?? []).map((c) => ({ value: c.id, label: c.name }))}
        />
        <FilterSelect
          label="Keyword group"
          value={keywordType}
          onChange={setKeywordType}
          options={Object.entries(KEYWORD_TYPE_LABEL).map(([value, label]) => ({ value, label }))}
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
          label="Source"
          value={source}
          onChange={setSource}
          options={sources.map((s) => ({ value: s, label: s }))}
        />
        <FilterSelect
          label="AI analysis"
          value={status}
          onChange={setStatus}
          width={140}
          options={['pending', 'running', 'done', 'failed'].map((s) => ({ value: s, label: labelCase(s) }))}
        />
        <Box className="flex-1" />
        {canSync ? (
          <Box>
            <CustomButton
              label="Scan feeds now"
              variant="outlined"
              startIcon={<SyncIcon />}
              isLoading={isAction}
              handleAction={sync}
            />
          </Box>
        ) : null}
      </FilterBar>
      {noKeywords ? (
        <Alert severity="warning" className="mb-2">
          There are no keywords yet, so no news article can be kept or linked to a client. Add
          keywords (technology, sector, region...) in the Keywords tab, or add your clients' log
          sources with their vendor and product in Manage &gt; Asset: those become keywords
          automatically.
        </Alert>
      ) : null}
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        Articles from the Cyber Security News feeds are kept when a keyword appears in the
        title or summary. Feeds are scanned automatically every 30 minutes while this page is used.
      </Box>
      <CustomTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        initialStateColumnVisibility={{ iocCount: false }}
      />
    </Box>
  );
}

// ===================== Keywords =====================

const STORED_TYPES = ['technology', 'region', 'sector', 'watch', 'msp'];

interface IKeywordForm {
  id: string | null;
  type: string;
  value: string;
  customerIds: string[];
  isActive: boolean;
}

function KeywordsTab(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-intel.manage');
  const { data, isLoading, mutate } = useTiData<ITiKeyword[]>('/api/threat-intel/keyword');
  const { data: clients } = useTiData<ITiClient[]>('/api/threat-intel/client');
  const { run, isAction } = useTiAction();
  const [type, setType] = useState('');
  const [client, setClient] = useState('');
  const [active, setActive] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<IKeywordForm | null>(null);
  const [toDelete, setToDelete] = useState<ITiKeyword | null>(null);

  const clientName = useMemo(
    () => new Map((clients ?? []).map((c) => [c.id, c.name])),
    [clients]
  );
  const keywords = data ?? [];
  const rows = keywords
    .map((keyword, index) => ({ ...keyword, rowId: keyword.id ?? `derived-${index}` }))
    .filter(
      (keyword) =>
        (!type || keyword.type === type) &&
        (!client ||
          keyword.customerIds.length === 0 ||
          keyword.customerIds.includes(client)) &&
        (!active || String(keyword.isActive) === active) &&
        includesText([keyword.value], search)
    );
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const keyword of keywords) result[keyword.type] = (result[keyword.type] ?? 0) + 1;
    return result;
  }, [keywords]);

  const save = async (): Promise<void> => {
    if (!form) return;
    const payload = {
      type: form.type,
      value: form.value,
      customerIds: form.customerIds,
      isActive: form.isActive
    };
    const response = form.id
      ? await run('put', `/api/threat-intel/keyword/${form.id}`, payload)
      : await run('post', '/api/threat-intel/keyword', payload);
    if (response.isSuccess) {
      setForm(null);
      await mutate();
    }
  };
  const remove = async (): Promise<void> => {
    if (!toDelete?.id) return;
    const response = await run('delete', `/api/threat-intel/keyword/${toDelete.id}`, undefined, 'Deleting...');
    if (response.isSuccess) {
      setToDelete(null);
      await mutate();
    }
  };

  const columns: GridColDef<(typeof rows)[number]>[] = [
    {
      field: 'type',
      headerName: 'Group',
      width: 170,
      valueGetter: (_value, row) => KEYWORD_TYPE_LABEL[row.type] ?? row.type,
      renderCell: (params) => (
        <Chip
          size="small"
          variant={params.row.isDerived ? 'outlined' : 'filled'}
          label={KEYWORD_TYPE_LABEL[params.row.type] ?? params.row.type}
        />
      )
    },
    { field: 'value', headerName: 'Keyword', flex: 1, minWidth: 200 },
    {
      field: 'customerIds',
      headerName: 'Clients',
      flex: 1,
      minWidth: 220,
      valueGetter: (_value, row) =>
        row.customerIds.length
          ? row.customerIds.map((id) => clientName.get(id) ?? id).join(', ')
          : 'All clients',
      renderCell: (params) =>
        params.row.customerIds.length ? (
          <ChipList
            items={params.row.customerIds.map((id) => clientName.get(id) ?? id)}
            max={4}
            color="secondary"
          />
        ) : (
          <Box sx={{ color: 'text.secondary' }}>All clients</Box>
        )
    },
    {
      field: 'isActive',
      headerName: 'Active',
      width: 90,
      type: 'boolean'
    },
    ...(canManage
      ? [
          {
            field: 'actions',
            type: 'actions',
            headerName: 'Actions',
            width: 100,
            getActions: (params: GridRowParams<(typeof rows)[number]>): ReactElement<GridActionsCellItemProps>[] =>
              params.row.isDerived
                ? []
                : [
                    <GridActionsCellItem
                      key="edit"
                      icon={<EditIcon />}
                      label="Edit"
                      title="Edit"
                      onClick={(): void =>
                        setForm({
                          id: params.row.id,
                          type: params.row.type,
                          value: params.row.value,
                          customerIds: params.row.customerIds,
                          isActive: params.row.isActive
                        })
                      }
                    />,
                    <GridActionsCellItem
                      key="delete"
                      icon={<DeleteIcon />}
                      label="Delete"
                      title="Delete"
                      onClick={(): void => setToDelete(params.row)}
                    />
                  ]
          } as GridColDef<(typeof rows)[number]>
        ]
      : [])
  ];

  return (
    <Box className="space-y-3">
      <Box className="grid grid-cols-1 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {Object.keys(KEYWORD_TYPE_LABEL).map((key) => (
          <Paper
            key={key}
            variant="outlined"
            className="cursor-pointer p-3"
            sx={{ borderColor: type === key ? 'secondary.main' : undefined }}
            onClick={(): void => setType(type === key ? '' : key)}
          >
            <Box className="flex items-center justify-between">
              <Box className="text-sm font-bold">{KEYWORD_TYPE_LABEL[key]}</Box>
              <Chip size="small" label={counts[key] ?? 0} />
            </Box>
            <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
              {KEYWORD_TYPE_HELP[key]}
            </Box>
          </Paper>
        ))}
      </Box>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Keyword" />
        <FilterSelect
          label="Group"
          value={type}
          onChange={setType}
          options={Object.entries(KEYWORD_TYPE_LABEL).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          label="Client"
          value={client}
          onChange={setClient}
          options={(clients ?? []).map((c) => ({ value: c.id, label: c.name }))}
        />
        <FilterSelect
          label="Active"
          value={active}
          onChange={setActive}
          width={120}
          options={[
            { value: 'true', label: 'Active' },
            { value: 'false', label: 'Inactive' }
          ]}
        />
        <Box className="flex-1" />
        {canManage ? (
          <Box>
            <CustomButton
              label="Add Keyword"
              startIcon={<AddIcon />}
              handleAction={(): void =>
                setForm({
                  id: null,
                  type: type && type !== 'log_source' ? type : 'technology',
                  value: '',
                  customerIds: [],
                  isActive: true
                })
              }
            />
          </Box>
        ) : null}
      </FilterBar>
      <CustomTable
        columns={columns}
        data={rows.map((row) => ({ ...row, id: row.rowId }))}
        isLoading={isLoading}
      />

      <Dialog open={!!form} onClose={(): void => setForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{form?.id ? 'Edit Keyword' : 'Add Keyword'}</DialogTitle>
        <DialogContent>
          {form ? (
            <Box className="space-y-4 pt-2">
              <TextField
                select
                fullWidth
                label="Group"
                value={form.type}
                onChange={(event): void => setForm({ ...form, type: event.target.value })}
                helperText={KEYWORD_TYPE_HELP[form.type]}
              >
                {STORED_TYPES.map((key) => (
                  <MenuItem key={key} value={key}>
                    {KEYWORD_TYPE_LABEL[key]}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                fullWidth
                autoFocus
                label="Keyword"
                value={form.value}
                onChange={(event): void => setForm({ ...form, value: event.target.value })}
                helperText="Matched as a whole word in the article title and summary (case-insensitive)."
              />
              <Autocomplete
                multiple
                options={(clients ?? []).map((c) => c.id)}
                getOptionLabel={(id): string => clientName.get(id) ?? id}
                value={form.customerIds}
                onChange={(_event, value): void => setForm({ ...form, customerIds: value })}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Clients"
                    helperText="Leave empty to apply this keyword to all clients."
                  />
                )}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={form.isActive}
                    onChange={(event): void => setForm({ ...form, isActive: event.target.checked })}
                  />
                }
                label="Active"
              />
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={(): void => setForm(null)} />
          <CustomButton
            label="Save"
            fullWidth={false}
            isLoading={isAction}
            isDisable={!form || form.value.trim().length < 2}
            handleAction={save}
          />
        </DialogActions>
      </Dialog>
      <CustomConfirmationDialog
        name={`keyword "${toDelete?.value ?? ''}"`}
        isOpenDialog={!!toDelete}
        isLoading={isAction}
        handleClose={(): void => setToDelete(null)}
        handleAction={remove}
      />
    </Box>
  );
}

// ===================== Page =====================

export default function ThreatIntelOverviewPage(): ReactElement {
  const [tab, setTab] = useState(0);
  const [clientFilter, setClientFilter] = useState('');

  return (
    <Box className="space-y-3">
      <TiBreadcrumbs items={['Overview']} />
      <Tabs
        value={tab}
        onChange={(_event, value: number): void => setTab(value)}
        textColor="secondary"
        indicatorColor="secondary"
      >
        <Tab label="Clients" />
        <Tab label="Articles" />
        <Tab label="Keywords" />
      </Tabs>
      {tab === 0 ? (
        <ClientsTab
          onShowArticles={(id): void => {
            setClientFilter(id);
            setTab(1);
          }}
        />
      ) : tab === 1 ? (
        <ArticlesTab clientFilter={clientFilter} setClientFilter={setClientFilter} />
      ) : (
        <KeywordsTab />
      )}
    </Box>
  );
}
