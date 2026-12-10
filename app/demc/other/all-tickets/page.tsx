'use client';

import CustomTable from '@/components/custom/CustomTable';
import { PRIORITY_LIST, PriorityBadge, priorityLabel } from '@/components/soc-metrics/soc-ui';
import { FilterSelect } from '@/components/threat-intel/TiShared';
import { useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { NavigateNext as NavigateNextIcon, OpenInNew as OpenIcon, Refresh as RefreshIcon, Search as SearchIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Button, Chip, Collapse, Link as MuiLink, MenuItem, Paper, TextField } from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { ReactElement, useState } from 'react';

interface ITicket {
  id: string;
  key: string;
  url: string;
  summary: string;
  type: string | null;
  project: string | null;
  clientId: string | null;
  client: string | null;
  status: string | null;
  isDone: boolean;
  priority: string | null;
  priorityRaw: string | null;
  assignee: string | null;
  reporter: string | null;
  caseId: string | null;
  created: string | null;
  updated: string | null;
  resolved: string | null;
}

interface IAllTickets {
  clients: { id: string; name: string }[];
  jql: string;
  truncated: boolean;
  max: number;
  jiraUrl: string;
  tickets: ITicket[];
}

const PERIODS = [7, 30, 90, 180, 365];

function Tile(props: { label: string; value: number | string; tone?: string }): ReactElement {
  const { t } = useI18n();
  return (
    <Paper variant="outlined" className="flex flex-col gap-1 p-4" sx={{ borderRadius: 3 }}>
      <Box className="text-xs font-medium" sx={{ color: 'text.secondary' }}>
        {t(props.label)}
      </Box>
      <Box className="font-heading text-2xl font-semibold tabular-nums" sx={{ color: props.tone }}>
        {props.value}
      </Box>
    </Paper>
  );
}

export default function AllTicketsPage(): ReactElement {
  const { t, locale } = useI18n();
  // Server-side filters (sent to Jira) apply on Search; the others filter the loaded list.
  const [form, setForm] = useState({ days: '30', status: '', client: '', text: '', jql: '' });
  const [applied, setApplied] = useState(form);
  const [advanced, setAdvanced] = useState(false);
  const [priority, setPriority] = useState('');
  const [assignee, setAssignee] = useState('');
  const params = new URLSearchParams(Object.entries(applied).filter(([, v]) => v) as [string, string][]);
  const { data, isLoading, mutate } = useTiData<IAllTickets>(`/api/all-tickets?${params.toString()}`);

  const tickets = data?.tickets ?? [];
  const assignees = [...new Set(tickets.map((x) => x.assignee ?? '').filter(Boolean))].sort();
  const rows = tickets.filter(
    (x) => (!priority || (priority === 'none' ? !x.priority : x.priority === priority)) && (!assignee || (assignee === '-' ? !x.assignee : x.assignee === assignee))
  );
  const open = rows.filter((x) => !x.isDone);
  const fmt = (value: string | null): string => (value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '-');

  const columns: GridColDef<ITicket>[] = [
    {
      field: 'key',
      headerName: 'Ticket',
      width: 130,
      renderCell: (p: GridRenderCellParams<ITicket>) => (
        <MuiLink href={p.row.url} target="_blank" rel="noreferrer" underline="hover" className="inline-flex items-center gap-1 py-2 font-mono text-sm font-semibold">
          {p.row.key}
          <OpenIcon sx={{ fontSize: 13 }} />
        </MuiLink>
      )
    },
    {
      field: 'summary',
      headerName: 'Summary',
      flex: 2,
      minWidth: 280,
      renderCell: (p: GridRenderCellParams<ITicket>) => (
        <Box className="py-2 text-sm leading-snug whitespace-normal">
          {p.row.summary}
          {p.row.type ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {p.row.type}
              {p.row.caseId ? ` · ${t('Case')} ${p.row.caseId}` : ''}
            </Box>
          ) : null}
        </Box>
      )
    },
    { field: 'client', headerName: 'Client', width: 150, valueGetter: (_v, row) => row.client ?? row.project ?? '-' },
    {
      field: 'priority',
      headerName: 'Priority',
      width: 140,
      valueGetter: (_v, row) => (row.priority ? priorityLabel(row.priority) : row.priorityRaw ?? ''),
      renderCell: (p: GridRenderCellParams<ITicket>) =>
        p.row.priority ? (
          <PriorityBadge priority={p.row.priority} />
        ) : (
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {p.row.priorityRaw ?? '-'}
          </Box>
        )
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 150,
      renderCell: (p: GridRenderCellParams<ITicket>) => (
        <Chip size="small" variant={p.row.isDone ? 'outlined' : 'filled'} color={p.row.isDone ? 'default' : 'primary'} label={p.row.status ?? '-'} />
      )
    },
    { field: 'assignee', headerName: 'Assignee', width: 150, valueGetter: (_v, row) => row.assignee ?? '-' },
    { field: 'reporter', headerName: 'Reporter', width: 150, valueGetter: (_v, row) => row.reporter ?? '-' },
    { field: 'createdAt', headerName: 'Created', width: 160, type: 'string', valueGetter: (_v, row) => row.created ?? '', renderCell: (p) => fmt(p.row.created) },
    { field: 'updatedAt', headerName: 'Updated', width: 160, type: 'string', valueGetter: (_v, row) => row.updated ?? '', renderCell: (p) => fmt(p.row.updated) },
    { field: 'resolvedAt', headerName: 'Resolved', width: 160, type: 'string', valueGetter: (_v, row) => row.resolved ?? '', renderCell: (p) => fmt(p.row.resolved) }
  ];

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Other</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>All Tickets</T>
        </Box>
      </Breadcrumbs>
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t(
          'Every Jira ticket, read live from Jira (search only, nothing is changed). It needs only the Jira connection in Admin > Integrations: no SOAR or Google SecOps. Ticket Checking (SOAR to Jira to email) is separate and unchanged.'
        )}
      </Box>

      <Paper variant="outlined" className="space-y-3 p-3">
        <Box className="flex flex-wrap items-center gap-2">
          <TextField select size="small" label={t('Created in the last')} value={form.days} onChange={(e): void => setForm({ ...form, days: e.target.value })} sx={{ minWidth: 150 }}>
            {PERIODS.map((d) => (
              <MenuItem key={d} value={String(d)}>
                {t('{days} days', { days: d })}
              </MenuItem>
            ))}
          </TextField>
          <TextField select size="small" label={t('Status')} value={form.status} onChange={(e): void => setForm({ ...form, status: e.target.value })} sx={{ minWidth: 130 }}>
            <MenuItem value="">{t('All')}</MenuItem>
            <MenuItem value="open">{t('Open')}</MenuItem>
            <MenuItem value="done">{t('Done')}</MenuItem>
          </TextField>
          <TextField select size="small" label={t('Client')} value={form.client} onChange={(e): void => setForm({ ...form, client: e.target.value })} sx={{ minWidth: 180 }}>
            <MenuItem value="">{t('All')}</MenuItem>
            {(data?.clients ?? []).map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label={t('Search text')}
            value={form.text}
            onChange={(e): void => setForm({ ...form, text: e.target.value })}
            onKeyDown={(e): void => {
              if (e.key === 'Enter') setApplied(form);
            }}
            sx={{ minWidth: 220 }}
          />
          <Button variant="contained" color="secondary" startIcon={<SearchIcon />} onClick={(): void => setApplied(form)}>
            {t('Search')}
          </Button>
          <Button startIcon={<RefreshIcon />} onClick={(): void => void mutate()} disabled={isLoading}>
            {t('Refresh')}
          </Button>
          <Box className="flex-1" />
          <Button size="small" onClick={(): void => setAdvanced(!advanced)}>
            {advanced ? t('Hide JQL') : t('Extra JQL')}
          </Button>
        </Box>
        <Collapse in={advanced}>
          <TextField
            fullWidth
            size="small"
            label={t('Extra JQL (added with AND)')}
            placeholder='issuetype = "Security Incident" AND labels = phishing'
            value={form.jql}
            onChange={(e): void => setForm({ ...form, jql: e.target.value })}
            helperText={t('Optional. Without ORDER BY. Read-only: a JQL search cannot change tickets.')}
          />
        </Collapse>
        <Box className="flex flex-wrap items-center gap-2 border-t pt-3" sx={{ borderColor: 'divider' }}>
          <FilterSelect
            label={t('Priority')}
            value={priority}
            onChange={setPriority}
            width={160}
            options={[...PRIORITY_LIST.map((p) => ({ value: p, label: priorityLabel(p, t) })), { value: 'none', label: t('No priority') }]}
          />
          <FilterSelect label={t('Assignee')} value={assignee} onChange={setAssignee} options={[{ value: '-', label: t('Unassigned') }, ...assignees.map((a) => ({ value: a, label: a }))]} />
        </Box>
      </Paper>

      {data?.truncated ? <Alert severity="warning">{t('Only the newest {max} tickets are shown. Narrow the period or filters.', { max: data.max })}</Alert> : null}

      <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Tickets" value={rows.length} />
        <Tile label="Open" value={open.length} />
        <Tile label="Done" value={rows.length - open.length} />
        <Tile label="Open P1 (Critical)" value={open.filter((x) => x.priority === 'P1').length} />
      </Box>

      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
      {data?.jql ? (
        <Box className="font-mono text-xs break-all" sx={{ color: 'text.secondary' }}>
          JQL: {data.jql}
        </Box>
      ) : null}
    </Box>
  );
}
