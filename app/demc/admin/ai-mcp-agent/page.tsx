'use client';

import CustomTable from '@/components/custom/CustomTable';
import { FilterBar, FilterSelect, SearchField, TiLink } from '@/components/threat-intel/TiShared';
import { useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Chip, MenuItem, Paper, Tab, Tabs, TextField } from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { ReactElement, useMemo, useState } from 'react';

type Access = 'Read' | 'Write';

interface IAgent {
  name: string;
  description: string;
  mode: 'Tool calling' | 'Pipeline';
  where: string;
  path: string | null;
  tools: string[];
  access: Access;
}
interface IChatTool {
  name: string;
  label: string;
  description: string;
  params: { name: string; type: string; required: boolean; description: string }[];
  permissions: string[];
  access: Access;
  usedBy: string[];
}
interface ISecopsOp {
  op: string;
  toolNames: string[];
  description: string;
  access: Access;
  usedBy: string[];
}
interface IConnector {
  id: string;
  name: string;
  description: string | null;
  url: string;
  isActive: boolean;
  lastTestSuccess: boolean | null;
  tools: string[];
}
interface ICatalog {
  agents: IAgent[];
  chatTools: IChatTool[];
  secopsOps: ISecopsOp[];
  secopsClients: { id: string; name: string; code: string }[];
  connectors: IConnector[];
}
interface IServerTool {
  name: string;
  description: string;
  params: string[];
  access: Access;
  usedByDemc: boolean;
  usedBy: string[];
}

// A row in one of the tables: every tool AgenticSOC knows of, from any source.
interface IToolRow {
  id: string;
  source: string;
  name: string;
  description: string;
  params: string;
  access: Access;
  usedBy: string[];
  note?: string;
}

const AccessChip = (props: { access: Access }): ReactElement => (
  <Chip size="small" variant="outlined" color={props.access === 'Read' ? 'success' : 'error'} label={props.access} />
);

const UsedBy = (props: { items: string[] }): ReactElement => (
  <Box className="flex flex-wrap gap-1 py-2">
    {props.items.length ? (
      props.items.map((item) => <Chip key={item} size="small" label={item} />)
    ) : (
      <Box sx={{ color: 'text.secondary' }}>-</Box>
    )}
  </Box>
);

const Wrap = (props: { children: ReactElement | string }): ReactElement => (
  <Box className="py-2 text-sm whitespace-normal">{props.children}</Box>
);

const toolColumns: GridColDef<IToolRow>[] = [
  { field: 'source', headerName: 'Source', width: 150, renderCell: (p: GridRenderCellParams<IToolRow>) => <Wrap>{p.row.source}</Wrap> },
  {
    field: 'name',
    headerName: 'Tool / function',
    width: 230,
    renderCell: (p: GridRenderCellParams<IToolRow>) => <Box className="py-2 font-mono text-xs whitespace-normal break-all">{p.row.name}</Box>
  },
  {
    field: 'description',
    headerName: 'Description',
    flex: 2,
    minWidth: 300,
    renderCell: (p: GridRenderCellParams<IToolRow>) => (
      <Box className="py-2 text-sm whitespace-normal">
        {p.row.description || '-'}
        {p.row.params ? (
          <Box className="mt-1 font-mono text-xs" sx={{ color: 'text.secondary' }}>
            ({p.row.params})
          </Box>
        ) : null}
        {p.row.note ? (
          <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
            {p.row.note}
          </Box>
        ) : null}
      </Box>
    )
  },
  { field: 'access', headerName: 'Access', width: 90, renderCell: (p: GridRenderCellParams<IToolRow>) => <AccessChip access={p.row.access} /> },
  {
    field: 'usedBy',
    headerName: 'Used by',
    flex: 1,
    minWidth: 220,
    valueGetter: (_v, row) => row.usedBy.join(', '),
    renderCell: (p: GridRenderCellParams<IToolRow>) => <UsedBy items={p.row.usedBy} />
  }
];

function ServerTools(props: { clients: ICatalog['secopsClients'] }): ReactElement {
  const { t } = useI18n();
  const [client, setClient] = useState('');
  const { data, isLoading } = useTiData<IServerTool[]>(client ? `/api/ai-catalog/secops/${client}` : null);
  const rows: IToolRow[] = (data ?? []).map((tool) => ({
    id: tool.name,
    source: tool.usedByDemc ? 'Used by AgenticSOC' : 'Not used by AgenticSOC',
    name: tool.name,
    description: tool.description,
    params: tool.params.join(', '),
    access: tool.access,
    usedBy: tool.usedBy
  }));
  const writeCount = rows.filter((row) => row.access === 'Write').length;

  return (
    <Paper variant="outlined" className="space-y-3 p-4">
      <Box className="font-bold">{t('All tools on the Google SecOps MCP server')}</Box>
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t('Asks the client\'s SecOps MCP server for its tool list (tools/list). Nothing is run. AgenticSOC only calls the tools marked "Used by AgenticSOC", all of them read-only.')}
      </Box>
      {props.clients.length ? (
        <TextField select size="small" label={t('Client')} value={client} onChange={(e): void => setClient(e.target.value)} sx={{ minWidth: 260 }}>
          {props.clients.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.name} ({c.code})
            </MenuItem>
          ))}
        </TextField>
      ) : (
        <Alert severity="info">{t('No client has a Google SecOps MCP connection yet (Admin > AI Provider > MCP Connectors).')}</Alert>
      )}
      {client && writeCount ? (
        <Alert severity="info">
          {t('{count} tool(s) on this server can change SecOps. AgenticSOC never calls them.', { count: writeCount })}
        </Alert>
      ) : null}
      {client ? <CustomTable columns={toolColumns} data={rows} isLoading={isLoading} /> : null}
    </Paper>
  );
}

export default function AiMcpAgentPage(): ReactElement {
  const { t } = useI18n();
  const { data, isLoading } = useTiData<ICatalog>('/api/ai-catalog');
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [usedBy, setUsedBy] = useState('');

  const tools: IToolRow[] = useMemo(() => {
    if (!data) return [];
    return [
      ...data.chatTools.map((tool) => ({
        id: `chat:${tool.name}`,
        source: 'AgenticSOC AI Chat tool',
        name: tool.name,
        description: tool.description,
        params: tool.params.map((p) => `${p.name}${p.required ? '*' : ''}`).join(', '),
        access: tool.access,
        usedBy: tool.usedBy,
        note: `${t('Permission')}: ${tool.permissions.join(' / ')}`
      })),
      ...data.secopsOps.map((op) => ({
        id: `secops:${op.op}`,
        source: 'Google SecOps MCP',
        name: op.toolNames[0],
        description: op.description,
        params: '',
        access: op.access,
        usedBy: op.usedBy,
        note: op.toolNames.length > 1 ? `${t('Also accepted')}: ${op.toolNames.slice(1).join(', ')}` : undefined
      })),
      ...data.connectors.flatMap((c) =>
        c.tools.map((name) => ({
          id: `mcp:${c.id}:${name}`,
          source: `MCP: ${c.name}`,
          name,
          description: '',
          params: '',
          access: 'Read' as Access,
          usedBy: [],
          note: t('Saved connector; no AgenticSOC feature calls it yet.')
        }))
      )
    ];
  }, [data, t]);

  const sources = [...new Set(tools.map((row) => row.source))];
  const features = [...new Set(tools.flatMap((row) => row.usedBy))].sort();
  const toolRows = tools.filter(
    (row) =>
      (!source || row.source === source) &&
      (!usedBy || row.usedBy.includes(usedBy)) &&
      (!search || [row.name, row.description, row.note ?? ''].join(' ').toLowerCase().includes(search.toLowerCase()))
  );

  const agentRows = (data?.agents ?? []).map((agent) => ({ ...agent, id: agent.name }));
  const agentColumns: GridColDef<IAgent & { id: string }>[] = [
    {
      field: 'name',
      headerName: 'Agent / AI feature',
      width: 230,
      renderCell: (p) => (
        <Box className="py-2 whitespace-normal">
          <Box className="font-bold">{p.row.path ? <TiLink href={p.row.path}>{p.row.name}</TiLink> : p.row.name}</Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {p.row.where}
          </Box>
        </Box>
      )
    },
    {
      field: 'mode',
      headerName: 'How it works',
      width: 130,
      renderCell: (p) => (
        <Chip size="small" variant="outlined" color={p.row.mode === 'Tool calling' ? 'primary' : 'default'} label={t(p.row.mode)} />
      )
    },
    { field: 'description', headerName: 'Description', flex: 2, minWidth: 300, renderCell: (p) => <Wrap>{p.row.description}</Wrap> },
    {
      field: 'tools',
      headerName: 'Tools',
      flex: 1,
      minWidth: 240,
      valueGetter: (_v, row) => row.tools.join(', '),
      renderCell: (p) => (
        <Box className="flex flex-wrap gap-1 py-2">
          {p.row.tools.length ? (
            p.row.tools.map((tool) => <Chip key={tool} size="small" variant="outlined" className="font-mono" label={tool.replace(/^secops:/, 'SecOps MCP: ')} />)
          ) : (
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {t('None (AI only)')}
            </Box>
          )}
        </Box>
      )
    },
    { field: 'access', headerName: 'Access', width: 90, renderCell: (p) => <AccessChip access={p.row.access} /> }
  ];

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Admin</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>AI MCP & Agent</T>
        </Box>
      </Breadcrumbs>
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t('What the AI features of AgenticSOC can call: the agents, their tools and functions, the MCP servers and their access. Everything here is read-only: AgenticSOC never changes SecOps.')}
      </Box>
      <Tabs value={tab} onChange={(_e, value: number): void => setTab(value)}>
        <Tab label={`${t('Agents')} (${agentRows.length})`} />
        <Tab label={`${t('Tools & functions')} (${tools.length})`} />
        <Tab label={t('SecOps MCP server')} />
      </Tabs>
      {tab === 0 ? (
        <>
          <Alert severity="info">
            {t('Tool calling: the AI chooses which tools to call. Pipeline: AgenticSOC runs fixed steps and gives the AI only what they returned.')}
          </Alert>
          <CustomTable columns={agentColumns} data={agentRows} isLoading={isLoading} />
        </>
      ) : null}
      {tab === 1 ? (
        <>
          <FilterBar>
            <SearchField value={search} onChange={setSearch} placeholder="Tool, description" />
            <FilterSelect label="Source" value={source} onChange={setSource} width={200} options={sources.map((v) => ({ value: v, label: v }))} />
            <FilterSelect label="Used by" value={usedBy} onChange={setUsedBy} width={260} options={features.map((v) => ({ value: v, label: v }))} />
          </FilterBar>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {t('* required argument')}
          </Box>
          <CustomTable columns={toolColumns} data={toolRows} isLoading={isLoading} />
        </>
      ) : null}
      {tab === 2 ? <ServerTools clients={data?.secopsClients ?? []} /> : null}
    </Box>
  );
}
