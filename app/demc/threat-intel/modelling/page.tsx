'use client';

import { labelCase } from '@/utils/label-case';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import {
  fmtDate,
  FilterBar,
  FilterSelect,
  JobStatusChip,
  PRIORITY_ORDER,
  PriorityChip,
  SearchField,
  TiBreadcrumbs,
  TiLink
} from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import {
  IAiCapabilities,
  ITiClientOption,
  ITiDemoPreset,
  ITiThreatModelRow,
  RUNNING_STATUSES,
  useTiAction,
  useTiData
} from '@/hooks/useThreatIntel';
import {
  Add as AddIcon,
  AttachFile as AttachIcon,
  Close as CloseIcon,
  Visibility as ViewIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  TextField
} from '@mui/material';
import {
  GridActionsCellItem,
  GridActionsCellItemProps,
  GridColDef, GridRowParams } from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ChangeEvent, ReactElement, useEffect, useState } from 'react';

const MAX_TOTAL = 8 * 1024 * 1024;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.drawio,.svg,.html';

const fmtSize = (bytes: number): string =>
  bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

function NewThreatModelDialog(props: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
  clients: ITiClientOption[];
}): ReactElement {
  const { run, isAction } = useTiAction();
  const ai = useTiData<IAiCapabilities>('/api/threat-model/capability').data;
  const [form, setForm] = useState({
    company: '',
    website: '',
    sector: '',
    countries: '',
    notes: '',
    searchWeb: true,
    compareLogs: false,
    customerId: ''
  });
  const [files, setFiles] = useState<File[]>([]);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  // Demo workspace: a sample company fills the form (prepared run, no AI).
  const presets = useTiData<ITiDemoPreset[]>('/api/threat-model/demo-presets').data ?? [];
  const [preset, setPreset] = useState('');
  const applyPreset = async (key: string): Promise<void> => {
    setPreset(key);
    const p = presets.find((x) => x.key === key);
    if (!p) {
      setForm({ company: '', website: '', sector: '', countries: '', notes: '', searchWeb: true, compareLogs: false, customerId: '' });
      setFiles([]);
      return;
    }
    setForm({ company: p.company, website: p.website, sector: p.sector, countries: p.countries, notes: p.notes, searchWeb: p.searchWeb, compareLogs: p.compareLogs, customerId: p.customerId });
    const loaded = await Promise.all(
      p.files.map(async (f) => {
        const blob = await (await fetch(f.url)).blob();
        return new File([blob], f.name, { type: blob.type || 'image/png' });
      })
    );
    setFiles(loaded);
  };
  useEffect(() => {
    if (props.open && presets.length && !preset && !form.company) void applyPreset(presets[0].key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open, presets.length]);
  const websiteError = !!form.website && !/^https:\/\/\S+$/i.test(form.website);

  const addFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const picked = Array.from(event.target.files ?? []);
    setFiles([...files, ...picked].slice(0, 10));
    event.target.value = '';
  };
  const submit = async (): Promise<void> => {
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => body.append(key, String(value)));
    if (preset) body.append('demoPreset', preset);
    files.forEach((file) => body.append('files', file, file.name));
    const response = await run<{ id: string }>('post', '/api/threat-model', body, 'Uploading...', {
      multipart: true
    });
    if (response.isSuccess && response.data) props.onCreated(response.data.id);
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle>New Threat Model</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          {presets.length ? (
            <Box className="space-y-2">
              <TextField
                select
                fullWidth
                size="small"
                label="Sample customer (demo)"
                value={preset}
                onChange={(event): void => void applyPreset(event.target.value)}
              >
                {presets.map((p) => (
                  <MenuItem key={p.key} value={p.key}>
                    {p.label}
                  </MenuItem>
                ))}
                <MenuItem value="">Empty form (real AI run)</MenuItem>
              </TextField>
              {preset ? (
                <Alert severity="success">
                  Demo sample: the profile and attack map are ready in about 20 seconds from prepared data, without AI or web search. Refine it afterwards with the prepared rev 3 diagram to show a new version. Add your own diagram instead to have the AI draw the map.
                </Alert>
              ) : null}
            </Box>
          ) : null}
          <TextField
            fullWidth
            autoFocus
            required
            label="Company"
            value={form.company}
            onChange={(event): void => setForm({ ...form, company: event.target.value })}
          />
          <Box className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <TextField
              label="Website (optional)"
              placeholder="https://"
              value={form.website}
              error={websiteError}
              helperText={websiteError ? 'Must start with https://' : ' '}
              onChange={(event): void => setForm({ ...form, website: event.target.value })}
            />
            <TextField
              label="Sector (optional)"
              placeholder="e.g. Banking"
              value={form.sector}
              helperText=" "
              onChange={(event): void => setForm({ ...form, sector: event.target.value })}
            />
            <TextField
              label="Countries (optional)"
              placeholder="e.g. Indonesia, Singapore"
              value={form.countries}
              helperText=" "
              onChange={(event): void => setForm({ ...form, countries: event.target.value })}
            />
          </Box>
          <TextField
            fullWidth
            multiline
            minRows={3}
            label="Notes (optional)"
            value={form.notes}
            onChange={(event): void => setForm({ ...form, notes: event.target.value })}
            placeholder="Context from the customer: critical systems, recent incidents, concerns, scope..."
          />

          <Box>
            <Box className="mb-1 text-sm font-bold">Files (optional)</Box>
            <Box className="mb-2 text-xs" sx={{ color: 'text.secondary' }}>
              Network diagrams, the list of monitored use cases, architecture documents. PDF,
              images or text files; up to 10 files and 8 MB in total.
            </Box>
            <Box className="flex flex-wrap items-center gap-2">
              <CustomButton
                label="Choose files"
                variant="outlined"
                fullWidth={false}
                startIcon={<AttachIcon />}
                handleAction={(): void => document.getElementById('tm-files')?.click()}
              />
              <input id="tm-files" type="file" multiple hidden accept={ACCEPT} onChange={addFiles} />
              {files.map((file, index) => (
                <Chip
                  key={`${file.name}-${index}`}
                  label={`${file.name} (${fmtSize(file.size)})`}
                  onDelete={(): void => setFiles(files.filter((_f, i) => i !== index))}
                  deleteIcon={<CloseIcon />}
                />
              ))}
            </Box>
            {total > MAX_TOTAL ? (
              <Alert severity="error" className="mt-2">
                Files are {fmtSize(total)} in total; the limit is 8 MB.
              </Alert>
            ) : null}
          </Box>

          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={form.searchWeb}
                  onChange={(event): void => setForm({ ...form, searchWeb: event.target.checked })}
                />
              }
              label="Search the web"
            />
            <Box className="ml-8 text-xs" sx={{ color: 'text.secondary' }}>
              Sends only the company&apos;s name, website, sector and countries to{' '}
              {ai?.webSearch ? ai.webSearch.label : 'the web search of your AI provider'}. Your
              notes and files are not sent.
            </Box>
            {form.searchWeb && ai && !ai.webSearch ? (
              <Alert severity="warning" className="mt-1 ml-8">
                No web search is available: the AI provider cannot search by itself and no search backend is set in Admin &gt; Integrations, so the web will not be searched.
              </Alert>
            ) : null}
          </Box>
          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={form.compareLogs}
                  onChange={(event): void => setForm({ ...form, compareLogs: event.target.checked })}
                />
              }
              label="Compare with the logs we receive"
            />
            <Box className="ml-8 text-xs" sx={{ color: 'text.secondary' }}>
              Marks which logs each use case already has in the demo instance, and which to onboard.
            </Box>
            {form.compareLogs ? (
              <TextField
                select
                fullWidth
                size="small"
                label="Client whose logs to compare"
                className="mt-2"
                value={form.customerId}
                onChange={(event): void => setForm({ ...form, customerId: event.target.value })}
              >
                {props.clients.map((client) => (
                  <MenuItem key={client.id} value={client.id}>
                    {client.name} ({client.logTypeCount} log types)
                  </MenuItem>
                ))}
              </TextField>
            ) : null}
          </Box>
          <Alert severity={ai && !ai.provider && !preset ? 'error' : 'info'}>
            {ai && !ai.provider && !preset ? (
              <>No active AI provider. Add one in Admin &gt; AI Provider first.</>
            ) : (
              <>
                Notes and files are sent only to the AI provider
                {ai?.provider ? ` (${ai.provider.name}, ${ai.provider.model})` : ''}, which drafts
                the profile. They are never sent to web search.
                {ai?.provider && !ai.readsFiles && files.some((file) => !/\.(txt|md|csv|json|xml|ya?ml|log|drawio|svg|html?)$/i.test(file.name))
                  ? ' This provider (Ollama) gets only the text of PDFs; images are skipped.'
                  : ''}
              </>
            )}
          </Alert>
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton
          label="Create & Research"
          fullWidth={false}
          isLoading={isAction}
          isDisable={
            form.company.trim().length < 2 ||
            websiteError ||
            total > MAX_TOTAL ||
            (form.compareLogs && !form.customerId)
          }
          handleAction={submit}
        />
      </DialogActions>
    </Dialog>
  );
}

export default function ThreatModellingPage(): ReactElement {
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-modelling.manage');
  const clients = useTiData<ITiClientOption[]>('/api/threat-model/client').data ?? [];
  const { data, isLoading, mutate } = useTiData<ITiThreatModelRow[]>('/api/threat-model', (latest) =>
    latest?.some((row) => RUNNING_STATUSES.includes(row.status)) ? 5000 : 0
  );
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');
  const [risk, setRisk] = useState('');
  const [sector, setSector] = useState('');
  const [search, setSearch] = useState('');

  const sectors = [...new Set((data ?? []).map((row) => row.sector).filter((s): s is string => !!s))].sort();
  const rows = (data ?? []).filter(
    (row) =>
      (!status ||
        (status === 'running' ? RUNNING_STATUSES.includes(row.status) : row.status === status)) &&
      (!risk || row.riskLevel === risk) &&
      (!sector || row.sector === sector) &&
      (!search ||
        [row.company, row.website, row.countries, row.customerName].some((v) =>
          v?.toLowerCase().includes(search.toLowerCase())
        ))
  );

  const columns: GridColDef<ITiThreatModelRow>[] = [
    {
      field: 'company',
      headerName: 'Company',
      flex: 1,
      minWidth: 220,
      renderCell: (params) => (
        <Box className="py-2">
          <Box className="font-bold">
            <TiLink href={`/demc/threat-intel/modelling/${params.row.id}`}>{params.row.company}</TiLink>
            {params.row.version > 1 ? <Chip size="small" variant="outlined" label={`v${params.row.version}`} sx={{ ml: 1, height: 18, fontSize: 11 }} /> : null}
          </Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {params.row.website ?? 'no website'}
          </Box>
        </Box>
      )
    },
    { field: 'sector', headerName: 'Sector', width: 150 },
    { field: 'countries', headerName: 'Countries', width: 170 },
    {
      field: 'options',
      headerName: 'Options',
      width: 200,
      valueGetter: (_value, row) =>
        [row.searchWeb ? 'Web search' : '', row.compareLogs ? `Logs: ${row.customerName ?? ''}` : '']
          .filter(Boolean)
          .join(', '),
      renderCell: (params) => (
        <Box className="flex flex-wrap gap-1 py-1">
          {params.row.searchWeb ? <Chip size="small" variant="outlined" label="Web search" /> : null}
          {params.row.compareLogs ? (
            <Chip size="small" variant="outlined" color="secondary" label={`Logs: ${params.row.customerName ?? '?'}`} />
          ) : null}
          {params.row.fileNames.length ? (
            <Chip size="small" variant="outlined" label={`${params.row.fileNames.length} file(s)`} />
          ) : null}
        </Box>
      )
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 130,
      renderCell: (params) => <JobStatusChip status={params.row.status} error={params.row.error} />
    },
    {
      field: 'riskLevel',
      headerName: 'Risk',
      width: 110,
      sortComparator: (a: string | null, b: string | null) =>
        (PRIORITY_ORDER[a ?? ''] ?? 9) - (PRIORITY_ORDER[b ?? ''] ?? 9),
      renderCell: (params) =>
        params.row.riskLevel ? <PriorityChip priority={params.row.riskLevel} /> : <Box>-</Box>
    },
    { field: 'threatCount', headerName: 'Threats', type: 'number', width: 90 },
    {
      field: 'gapCount',
      headerName: 'Gaps',
      type: 'number',
      width: 80,
      renderCell: (params) => (
        <Box sx={{ color: params.row.gapCount ? 'warning.main' : undefined }}>{params.row.gapCount}</Box>
      )
    },
    {
      field: 'createdAt',
      headerName: 'Created',
      type: 'string',
      width: 150,
      renderCell: (params) => <Box className="text-sm">{fmtDate(params.row.createdAt)}</Box>
    },
    {
      field: 'actions',
      type: 'actions',
      headerName: '',
      width: 60,
      getActions: (params: GridRowParams<ITiThreatModelRow>): ReactElement<GridActionsCellItemProps>[] => [
        <GridActionsCellItem
          key="open"
          icon={<ViewIcon />}
          label="Open"
          title="Open"
          onClick={(): void => router.push(`/demc/threat-intel/modelling/${params.row.id}`)}
        />
      ]
    }
  ];

  return (
    <Box className="space-y-3">
      <TiBreadcrumbs items={['Threat Modelling']} />
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        Add an organisation and AI researches it and drafts a Cyber Threat Profile in the MSSP
        template: executive summary, organisation, crown jewels, attack surface, threat landscape,
        actors, scenarios, rule coverage (worked out from the rule library), detection priorities,
        workshop questions and sources. It can be downloaded as Word.
      </Box>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Company, website, country" />
        <FilterSelect
          label="Status"
          value={status}
          onChange={setStatus}
          width={130}
          options={[
            { value: 'running', label: 'Running' },
            { value: 'done', label: 'Done' },
            { value: 'failed', label: 'Failed' }
          ]}
        />
        <FilterSelect
          label="Risk"
          value={risk}
          onChange={setRisk}
          width={130}
          options={['critical', 'high', 'medium', 'low'].map((r) => ({ value: r, label: labelCase(r) }))}
        />
        <FilterSelect
          label="Sector"
          value={sector}
          onChange={setSector}
          options={sectors.map((s) => ({ value: s, label: s }))}
        />
        <Box className="flex-1" />
        {canManage ? (
          <Box>
            <CustomButton
              label="New Threat Model"
              fullWidth={false}
              startIcon={<AddIcon />}
              handleAction={(): void => setCreating(true)}
            />
          </Box>
        ) : null}
      </FilterBar>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
      {creating ? (
        <NewThreatModelDialog
          open
          clients={clients}
          onClose={(): void => setCreating(false)}
          onCreated={(id): void => {
            setCreating(false);
            void mutate();
            router.push(`/demc/threat-intel/modelling/${id}`);
          }}
        />
      ) : null}
    </Box>
  );
}
