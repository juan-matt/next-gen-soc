'use client';

import { labelCase } from '@/utils/label-case';
import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import {
  fmtDate,
  HUNT_RESULT_COLOR,
  HUNT_RESULT_LABEL,
  PLATFORM_LABEL,
  QueryBlock,
  TiLink
} from '@/components/threat-intel/TiShared';
import {
  IHuntRunSample,
  ITiClientOption,
  ITiHunt,
  ITiHuntLog,
  IUdmEventSummary,
  LOG_RUNNING,
  useTiAction,
  useTiData
} from '@/hooks/useThreatIntel';
import {
  AutoAwesome as AiIcon,
  Build as BuildIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  KeyboardArrowDown as ExpandIcon,
  KeyboardArrowUp as CollapseIcon,
  PlayArrow as RunIcon,
  PlaylistAddCheck as LogIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip
} from '@mui/material';
import { Fragment, ReactElement, useState } from 'react';

const toLocalInput = (date: Date): string => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

// ===================== New hunt =====================

export function NewHuntDialog(props: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
  clients: ITiClientOption[];
  articleId?: string;
  articleTitle?: string;
  defaultType?: 'ioc' | 'hypothesis';
  iocCount?: number;
}): ReactElement {
  const { run, isAction } = useTiAction();
  const [type, setType] = useState<'ioc' | 'hypothesis'>(props.defaultType ?? 'hypothesis');
  const [title, setTitle] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [customerId, setCustomerId] = useState('');

  const effectiveType = props.articleId ? type : 'hypothesis';
  const submit = async (): Promise<void> => {
    const response = await run<{ id: string }>('post', '/api/threat-hunting/hunt', {
      type: effectiveType,
      title:
        title.trim() ||
        (props.articleTitle
          ? `${effectiveType === 'ioc' ? 'IOC sweep' : 'Hunt'}: ${props.articleTitle}`.slice(0, 300)
          : ''),
      hypothesis,
      customerId: customerId || null,
      articleId: props.articleId ?? null
    });
    if (response.isSuccess && response.data) {
      setTitle('');
      setHypothesis('');
      setCustomerId('');
      props.onCreated(response.data.id);
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle>New Hunt</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          {props.articleId ? (
            <TextField
              select
              fullWidth
              label="Hunt type"
              value={type}
              onChange={(event): void => setType(event.target.value as 'ioc' | 'hypothesis')}
              helperText={
                type === 'ioc'
                  ? `Sweeps the article's ${props.iocCount ?? 0} IOC(s). Queries are built at once from the IOC list.`
                  : 'Behaviour-based hunt. AI writes Google SecOps and Sentinel queries from your hypothesis and the article.'
              }
            >
              <MenuItem value="ioc">IOC-based</MenuItem>
              <MenuItem value="hypothesis">Hypothesis-based</MenuItem>
            </TextField>
          ) : (
            <Alert severity="info">
              Hypothesis-based hunt. AI writes Google SecOps and Microsoft Sentinel queries from
              your hypothesis and the log sources of the selected client.
            </Alert>
          )}
          <TextField
            fullWidth
            label="Title"
            value={title}
            onChange={(event): void => setTitle(event.target.value)}
            placeholder={props.articleTitle ? 'Leave empty to use the article title' : 'e.g. Suspicious RMM tool installs'}
          />
          {effectiveType === 'hypothesis' ? (
            <TextField
              fullWidth
              multiline
              minRows={4}
              label="Hypothesis"
              value={hypothesis}
              onChange={(event): void => setHypothesis(event.target.value)}
              placeholder="e.g. An attacker has installed a remote-support tool (AnyDesk, ScreenConnect) on servers outside the approved change window to keep access."
              helperText={props.articleId ? 'Optional: AI proposes one from the article if empty.' : 'Required.'}
            />
          ) : null}
          <TextField
            select
            fullWidth
            label="Client"
            value={customerId}
            onChange={(event): void => setCustomerId(event.target.value)}
            helperText={
              props.articleId
                ? 'Empty = every client this article matched.'
                : 'Empty = all clients.'
            }
          >
            <MenuItem value="">
              {props.articleId ? 'All matched clients' : 'All clients'}
            </MenuItem>
            {props.clients.map((client) => (
              <MenuItem key={client.id} value={client.id}>
                {client.name}
              </MenuItem>
            ))}
          </TextField>
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton
          label="Create Hunt"
          fullWidth={false}
          isLoading={isAction}
          isDisable={
            (!props.articleId && (!title.trim() || !hypothesis.trim())) ||
            (effectiveType === 'ioc' && !props.iocCount)
          }
          handleAction={submit}
        />
      </DialogActions>
    </Dialog>
  );
}

// ===================== Log a result =====================

function LogResultDialog(props: {
  hunt: ITiHunt;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  clients: ITiClientOption[];
}): ReactElement {
  const { run, isAction } = useTiAction();
  const [form, setForm] = useState(() => ({
    customerId: props.hunt.customerId ?? '',
    platform: props.hunt.secopsQuery ? 'secops' : 'sentinel',
    result: 'no_hits',
    hitCount: '',
    timeRange: 'Last 30 days',
    notes: '',
    ranAt: toLocalInput(new Date())
  }));

  const submit = async (): Promise<void> => {
    const response = await run('post', '/api/threat-hunting/hunt-log', {
      huntId: props.hunt.id,
      ...form,
      customerId: form.customerId || null,
      ranAt: new Date(form.ranAt).toISOString()
    });
    if (response.isSuccess) props.onSaved();
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Log Hunt Result</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            Record what happened when the query ran in the client&apos;s SIEM.
          </Box>
          <TextField
            select
            fullWidth
            label="Client"
            value={form.customerId}
            onChange={(event): void => setForm({ ...form, customerId: event.target.value })}
          >
            <MenuItem value="">(not client-specific)</MenuItem>
            {props.clients.map((client) => (
              <MenuItem key={client.id} value={client.id}>
                {client.name}
              </MenuItem>
            ))}
          </TextField>
          <Box className="grid grid-cols-2 gap-3">
            <TextField
              select
              label="Platform"
              value={form.platform}
              onChange={(event): void => setForm({ ...form, platform: event.target.value })}
            >
              {Object.entries(PLATFORM_LABEL).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Result"
              value={form.result}
              onChange={(event): void => setForm({ ...form, result: event.target.value })}
            >
              {Object.entries(HUNT_RESULT_LABEL).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Hit count"
              type="number"
              value={form.hitCount}
              onChange={(event): void => setForm({ ...form, hitCount: event.target.value })}
            />
            <TextField
              label="Time range searched"
              value={form.timeRange}
              onChange={(event): void => setForm({ ...form, timeRange: event.target.value })}
            />
          </Box>
          <TextField
            fullWidth
            type="datetime-local"
            label="Ran at"
            value={form.ranAt}
            onChange={(event): void => setForm({ ...form, ranAt: event.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            fullWidth
            multiline
            minRows={3}
            label="Notes"
            value={form.notes}
            onChange={(event): void => setForm({ ...form, notes: event.target.value })}
            placeholder="What was found, hosts involved, ticket number, follow-up..."
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton label="Save" fullWidth={false} isLoading={isAction} handleAction={submit} />
      </DialogActions>
    </Dialog>
  );
}

// ===================== Edit queries =====================

function EditQueriesDialog(props: {
  hunt: ITiHunt;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}): ReactElement {
  const { run, isAction } = useTiAction();
  const [form, setForm] = useState({
    title: props.hunt.title,
    hypothesis: props.hunt.hypothesis ?? '',
    secopsQuery: props.hunt.secopsQuery ?? '',
    sentinelQuery: props.hunt.sentinelQuery ?? '',
    queryNotes: props.hunt.queryNotes ?? ''
  });
  const submit = async (): Promise<void> => {
    const response = await run('put', `/api/threat-hunting/hunt/${props.hunt.id}`, form);
    if (response.isSuccess) props.onSaved();
  };
  const mono = { '& textarea': { fontFamily: 'monospace', fontSize: 12 } };
  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="lg">
      <DialogTitle>Edit Hunt</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          <TextField
            fullWidth
            label="Title"
            value={form.title}
            onChange={(event): void => setForm({ ...form, title: event.target.value })}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Hypothesis"
            value={form.hypothesis}
            onChange={(event): void => setForm({ ...form, hypothesis: event.target.value })}
          />
          <TextField
            fullWidth
            multiline
            minRows={6}
            label="Google SecOps (UDM search)"
            value={form.secopsQuery}
            onChange={(event): void => setForm({ ...form, secopsQuery: event.target.value })}
            sx={mono}
          />
          <TextField
            fullWidth
            multiline
            minRows={6}
            label="Microsoft Sentinel (KQL)"
            value={form.sentinelQuery}
            onChange={(event): void => setForm({ ...form, sentinelQuery: event.target.value })}
            sx={mono}
          />
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Notes"
            value={form.queryNotes}
            onChange={(event): void => setForm({ ...form, queryNotes: event.target.value })}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton label="Save" fullWidth={false} isLoading={isAction} handleAction={submit} />
      </DialogActions>
    </Dialog>
  );
}

// ===================== UDM events =====================

export function UdmEventsTable(props: {
  events: IUdmEventSummary[];
  raw?: string[];
}): ReactElement {
  const [showRaw, setShowRaw] = useState(false);
  return (
    <Box className="space-y-2">
      {props.events.length ? (
        <Box className="max-h-96 overflow-auto">
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Time</TableCell>
                <TableCell>Event type</TableCell>
                <TableCell>Product</TableCell>
                <TableCell>Principal</TableCell>
                <TableCell>Target</TableCell>
                <TableCell>Detail</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {props.events.map((event, index) => (
                <TableRow key={index}>
                  <TableCell className="text-xs whitespace-nowrap">{event.time ? fmtDate(event.time) : '-'}</TableCell>
                  <TableCell className="text-xs">{event.eventType ?? '-'}</TableCell>
                  <TableCell className="text-xs">{event.product ?? '-'}</TableCell>
                  <TableCell className="text-xs break-all">{event.principal ?? '-'}</TableCell>
                  <TableCell className="text-xs break-all">{event.target ?? '-'}</TableCell>
                  <TableCell className="text-xs break-all">{event.detail ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      ) : (
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          No events returned.
        </Box>
      )}
      {props.raw?.length ? (
        <Box>
          <Box
            className="cursor-pointer text-xs hover:underline"
            sx={{ color: 'secondary.main' }}
            onClick={(): void => setShowRaw(!showRaw)}
          >
            {showRaw ? 'Hide' : 'Show'} raw events ({props.raw.length})
          </Box>
          {showRaw ? (
            <Box
              component="pre"
              className="mt-1 max-h-80 overflow-auto rounded p-2 text-xs whitespace-pre-wrap break-all"
              sx={{ bgcolor: 'action.hover', fontFamily: 'monospace' }}
            >
              {props.raw.join('\n\n')}
            </Box>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
}

// ===================== Run in Google SecOps =====================

function RunInSecopsDialog(props: {
  hunt: ITiHunt;
  open: boolean;
  onClose: () => void;
  onStarted: () => void;
}): ReactElement {
  const { run, isAction } = useTiAction();
  const { data: clients, isLoading } = useTiData<{ id: string; name: string }[]>(
    props.open ? `/api/threat-hunting/hunt/run/${props.hunt.id}` : null
  );
  const [selected, setSelected] = useState<string[] | null>(null);
  const [days, setDays] = useState('7');
  const chosen = selected ?? (clients ?? []).map((client) => client.id);

  const submit = async (): Promise<void> => {
    const response = await run('post', `/api/threat-hunting/hunt/run/${props.hunt.id}`, {
      customerIds: chosen,
      days: Number(days)
    }, 'Starting the hunt in Google SecOps...');
    if (response.isSuccess) props.onStarted();
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Run in Google SecOps</DialogTitle>
      <DialogContent>
        <Box className="space-y-3 pt-2">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            Runs this hunt&apos;s UDM query through the Google SecOps MCP server of each client,
            read-only, and records the result in the Hunt Log.
          </Box>
          {isLoading ? <CircularProgress size={20} /> : null}
          {clients && clients.length === 0 ? (
            <Alert severity="warning">
              No client in this hunt&apos;s scope has a Google SecOps MCP connection (Admin &gt;
              AI Provider &gt; MCP Connectors).
            </Alert>
          ) : null}
          {(clients ?? []).map((client) => (
            <FormControlLabel
              key={client.id}
              className="block"
              control={
                <Checkbox
                  checked={chosen.includes(client.id)}
                  onChange={(event): void =>
                    setSelected(
                      event.target.checked
                        ? [...chosen, client.id]
                        : chosen.filter((id) => id !== client.id)
                    )
                  }
                />
              }
              label={client.name}
            />
          ))}
          <TextField
            select
            fullWidth
            size="small"
            label="Time range"
            value={days}
            onChange={(event): void => setDays(event.target.value)}
            helperText="Google notes that searches over about a month may not finish."
          >
            {['1', '3', '7', '14', '30'].map((value) => (
              <MenuItem key={value} value={value}>
                Last {value} day(s)
              </MenuItem>
            ))}
          </TextField>
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton
          label="Run"
          fullWidth={false}
          isLoading={isAction}
          isDisable={chosen.length === 0}
          handleAction={submit}
        />
      </DialogActions>
    </Dialog>
  );
}

// ===================== Hunt log table =====================

function HuntRunDetail(props: {
  log: ITiHuntLog;
  canManage: boolean;
  onChanged: () => void;
}): ReactElement {
  const { run, isAction } = useTiAction();
  // A sample in another shape (or broken JSON) is ignored instead of crashing the page.
  const sample = ((): IHuntRunSample | null => {
    if (!props.log.sample) return null;
    try {
      const parsed = JSON.parse(props.log.sample) as Partial<IHuntRunSample> | null;
      if (!parsed || !Array.isArray(parsed.events)) return null;
      return { moreAvailable: !!parsed.moreAvailable, events: parsed.events, raw: Array.isArray(parsed.raw) ? parsed.raw : [], aiSummary: parsed.aiSummary };
    } catch {
      return null;
    }
  })();
  return (
    <Box className="space-y-2 p-2">
      {props.log.error ? <Alert severity="error">{props.log.error}</Alert> : null}
      {props.log.query ? <QueryBlock title="Query that was run" query={props.log.query} /> : null}
      {sample?.aiSummary ? (
        <Alert severity="info" icon={<AiIcon />}>
          <Box className="text-sm whitespace-pre-wrap">{sample.aiSummary}</Box>
        </Alert>
      ) : null}
      {props.log.status === 'summarizing' ? (
        <Alert severity="info" icon={<CircularProgress size={16} />}>
          AI is summarising the results...
        </Alert>
      ) : null}
      {sample ? <UdmEventsTable events={sample.events} raw={sample.raw} /> : null}
      {props.canManage && sample && (sample.events.length || sample.raw.length) && props.log.status === 'done' ? (
        <CustomButton
          label={sample.aiSummary ? 'Summarise again with AI' : 'Summarise with AI'}
          variant="outlined"
          fullWidth={false}
          startIcon={<AiIcon />}
          isLoading={isAction}
          handleAction={async (): Promise<void> => {
            const response = await run('post', `/api/threat-hunting/hunt-log/summarize/${props.log.id}`, {}, 'Starting AI...');
            if (response.isSuccess) props.onChanged();
          }}
        />
      ) : null}
    </Box>
  );
}

export function HuntLogTable(props: {
  logs: ITiHuntLog[];
  canManage: boolean;
  onChanged: () => void;
  showHunt?: boolean;
}): ReactElement {
  const { run } = useTiAction();
  const [open, setOpen] = useState<string | null>(null);
  if (props.logs.length === 0) {
    return (
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        No results logged yet.
      </Box>
    );
  }
  const columns = 7 + (props.showHunt ? 1 : 0) + (props.canManage ? 1 : 0);
  return (
    <Box className="overflow-x-auto">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell />
            <TableCell>Ran at</TableCell>
            {props.showHunt ? <TableCell>Hunt</TableCell> : null}
            <TableCell>Client</TableCell>
            <TableCell>Platform</TableCell>
            <TableCell>Result</TableCell>
            <TableCell>Range</TableCell>
            <TableCell>Notes</TableCell>
            {props.canManage ? <TableCell /> : null}
          </TableRow>
        </TableHead>
        <TableBody>
          {props.logs.map((log) => {
            const viaMcp = log.source === 'secops_mcp';
            const busy = LOG_RUNNING.includes(log.status ?? '');
            return (
              <Fragment key={log.id}>
                <TableRow>
                  <TableCell padding="checkbox">
                    {viaMcp ? (
                      <IconButton size="small" onClick={(): void => setOpen(open === log.id ? null : log.id)}>
                        {open === log.id ? <CollapseIcon fontSize="small" /> : <ExpandIcon fontSize="small" />}
                      </IconButton>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDate(log.ranAt)}</TableCell>
                  {props.showHunt ? <TableCell>{log.hunt?.title ?? '-'}</TableCell> : null}
                  <TableCell>{log.customerName ?? '-'}</TableCell>
                  <TableCell>
                    {PLATFORM_LABEL[log.platform] ?? log.platform}
                    {viaMcp ? <Chip size="small" variant="outlined" label="MCP" className="ml-1" /> : null}
                  </TableCell>
                  <TableCell>
                    {log.status === 'running' ? (
                      <Chip size="small" variant="outlined" color="info" icon={<CircularProgress size={12} />} label="running" />
                    ) : (
                      <Tooltip title={log.error ?? ''}>
                        <Chip
                          size="small"
                          color={HUNT_RESULT_COLOR[log.result] ?? 'default'}
                          label={`${HUNT_RESULT_LABEL[log.result] ?? log.result}${log.hitCount ? ` (${log.hitCount})` : ''}`}
                        />
                      </Tooltip>
                    )}
                  </TableCell>
                  <TableCell>{log.timeRange ?? '-'}</TableCell>
                  <TableCell className="text-xs whitespace-pre-wrap">{log.notes ?? ''}</TableCell>
                  {props.canManage ? (
                    <TableCell>
                      <IconButton
                        size="small"
                        title="Delete entry"
                        disabled={busy}
                        onClick={async (): Promise<void> => {
                          const response = await run('delete', `/api/threat-hunting/hunt-log/${log.id}`, undefined, 'Deleting...');
                          if (response.isSuccess) props.onChanged();
                        }}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  ) : null}
                </TableRow>
                {open === log.id ? (
                  <TableRow>
                    <TableCell colSpan={columns}>
                      <HuntRunDetail log={log} canManage={props.canManage} onChanged={props.onChanged} />
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
}

// ===================== Hunt card =====================

export function HuntCard(props: {
  hunt: ITiHunt;
  clients: ITiClientOption[];
  canManage: boolean;
  onChanged: () => void;
  articleLink?: { id: string; title: string } | null;
  inArticle?: boolean;
}): ReactElement {
  const { hunt } = props;
  const { run, isAction } = useTiAction();
  const [dialog, setDialog] = useState<'log' | 'edit' | 'delete' | 'secops' | null>(null);
  const running = hunt.queryStatus === 'running';

  const action = async (
    method: 'post' | 'put' | 'delete',
    url: string,
    payload: unknown,
    message: string
  ): Promise<void> => {
    const response = await run(method, url, payload, message);
    if (response.isSuccess) {
      setDialog(null);
      props.onChanged();
    }
  };

  return (
    <Paper variant="outlined" className="space-y-3 p-4">
      <Box className="flex flex-wrap items-start justify-between gap-2">
        <Box className="space-y-1">
          <Box className="flex flex-wrap items-center gap-2">
            <Chip
              size="small"
              color={hunt.type === 'ioc' ? 'secondary' : 'primary'}
              label={hunt.type === 'ioc' ? 'IOC-based' : 'Hypothesis-based'}
            />
            <Box className="font-bold">{hunt.title}</Box>
          </Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            Client: {hunt.customerName ?? (props.inArticle || props.articleLink ? 'all matched clients' : 'all clients')}
            {props.articleLink ? (
              <>
                {' · '}Article:{' '}
                <TiLink href={`/demc/threat-intel/hunting/${props.articleLink.id}`}>
                  {props.articleLink.title}
                </TiLink>
              </>
            ) : null}
            {' · '}Created {fmtDate(hunt.createdAt)}
          </Box>
        </Box>
        <Box className="flex items-center gap-1">
          {props.canManage ? (
            <>
              <TextField
                select
                size="small"
                label="Status"
                value={hunt.status}
                onChange={(event): Promise<void> =>
                  action('put', `/api/threat-hunting/hunt/${hunt.id}`, { status: event.target.value }, 'Updating...')
                }
                sx={{ minWidth: 110 }}
              >
                <MenuItem value="draft">Draft</MenuItem>
                <MenuItem value="ready">Ready</MenuItem>
                <MenuItem value="closed">Closed</MenuItem>
              </TextField>
              <Tooltip title="Write queries with AI">
                <span>
                  <IconButton
                    disabled={running || isAction}
                    onClick={(): Promise<void> =>
                      action('post', `/api/threat-hunting/hunt/generate/${hunt.id}`, { mode: 'ai' }, 'Starting AI...')
                    }
                  >
                    <AiIcon />
                  </IconButton>
                </span>
              </Tooltip>
              {hunt.type === 'ioc' ? (
                <Tooltip title="Rebuild queries from the IOC list">
                  <span>
                    <IconButton
                      disabled={running || isAction}
                      onClick={(): Promise<void> =>
                        action('post', `/api/threat-hunting/hunt/generate/${hunt.id}`, { mode: 'template' }, 'Rebuilding...')
                      }
                    >
                      <BuildIcon />
                    </IconButton>
                  </span>
                </Tooltip>
              ) : null}
              <Tooltip title="Edit hunt and queries">
                <IconButton onClick={(): void => setDialog('edit')}>
                  <EditIcon />
                </IconButton>
              </Tooltip>
              {hunt.secopsQuery ? (
                <Tooltip title="Run in Google SecOps (MCP)">
                  <span>
                    <IconButton disabled={running} onClick={(): void => setDialog('secops')}>
                      <RunIcon />
                    </IconButton>
                  </span>
                </Tooltip>
              ) : null}
              <Tooltip title="Log a result">
                <IconButton onClick={(): void => setDialog('log')}>
                  <LogIcon />
                </IconButton>
              </Tooltip>
              <Tooltip title="Delete hunt">
                <IconButton onClick={(): void => setDialog('delete')}>
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
            </>
          ) : (
            <Chip size="small" label={labelCase(hunt.status)} />
          )}
        </Box>
      </Box>

      {hunt.hypothesis ? (
        <Box className="text-sm whitespace-pre-wrap">
          <b>Hypothesis: </b>
          {hunt.hypothesis}
        </Box>
      ) : null}

      {running ? (
        <Alert severity="info" icon={<CircularProgress size={18} />}>
          AI is writing the queries. This usually takes under a minute.
        </Alert>
      ) : null}
      {hunt.queryStatus === 'failed' && hunt.queryError ? (
        <Alert severity="error">{hunt.queryError}</Alert>
      ) : null}

      <Box className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <QueryBlock title="Google SecOps (UDM search)" query={hunt.secopsQuery} />
        <QueryBlock title="Microsoft Sentinel (KQL)" query={hunt.sentinelQuery} />
      </Box>
      {hunt.queryNotes ? (
        <Box className="text-sm whitespace-pre-wrap" sx={{ color: 'text.secondary' }}>
          <b>Notes: </b>
          {hunt.queryNotes}
        </Box>
      ) : null}

      <Box>
        <Box className="mb-1 text-sm font-bold">Hunt Log</Box>
        <HuntLogTable logs={hunt.logs} canManage={props.canManage} onChanged={props.onChanged} />
      </Box>

      {dialog === 'log' ? (
        <LogResultDialog
          hunt={hunt}
          open
          clients={props.clients}
          onClose={(): void => setDialog(null)}
          onSaved={(): void => {
            setDialog(null);
            props.onChanged();
          }}
        />
      ) : null}
      {dialog === 'edit' ? (
        <EditQueriesDialog
          hunt={hunt}
          open
          onClose={(): void => setDialog(null)}
          onSaved={(): void => {
            setDialog(null);
            props.onChanged();
          }}
        />
      ) : null}
      {dialog === 'secops' ? (
        <RunInSecopsDialog
          hunt={hunt}
          open
          onClose={(): void => setDialog(null)}
          onStarted={(): void => {
            setDialog(null);
            props.onChanged();
          }}
        />
      ) : null}
      <CustomConfirmationDialog
        name={`hunt "${hunt.title}"`}
        isOpenDialog={dialog === 'delete'}
        isLoading={isAction}
        handleClose={(): void => setDialog(null)}
        handleAction={(): Promise<void> =>
          action('delete', `/api/threat-hunting/hunt/${hunt.id}`, undefined, 'Deleting...')
        }
      />
    </Paper>
  );
}
