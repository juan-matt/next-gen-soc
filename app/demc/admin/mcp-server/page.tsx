'use client';

import { copyText } from '@/components/threat-intel/TiShared';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { ContentCopy as CopyIcon, LinkOff as DisconnectIcon, NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  IconButton,
  Paper,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip
} from '@mui/material';
import { ReactElement, ReactNode } from 'react';

interface IOverview {
  enabled: boolean;
  demo: boolean;
  url: string;
  canManage: boolean;
  canUse: boolean;
  tools: { name: string; label: string; description: string; permissions: string[]; disabled: boolean; youCanUse: boolean }[];
  connections: { grantId: string; client: string; user: string; mine: boolean; connectedAt: string; lastUsedAt: string | null }[];
  calls: { id: string; at: string; user: string; client: string | null; tool: string; ok: boolean; ms: number; error: string | null }[];
}

const fmt = (value: string | null): string =>
  value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

function Section(props: { title: string; children: ReactNode; action?: ReactNode }): ReactElement {
  return (
    <Paper variant="outlined" className="space-y-3 p-4">
      <Box className="flex flex-wrap items-center justify-between gap-2">
        <Box className="text-base font-semibold">{props.title}</Box>
        {props.action}
      </Box>
      {props.children}
    </Paper>
  );
}

function Code(props: { text: string }): ReactElement {
  return (
    <Box className="flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs break-all" sx={{ borderColor: 'divider', backgroundColor: 'action.hover' }}>
      <Box className="flex-1">{props.text}</Box>
      <IconButton size="small" onClick={(): void => void copyText(props.text)}>
        <CopyIcon fontSize="inherit" />
      </IconButton>
    </Box>
  );
}

export default function McpServerPage(): ReactElement {
  const { t } = useI18n();
  const { data, isLoading, mutate } = useTiData<IOverview>('/api/mcp-admin', () => 60_000);
  const { run, isAction } = useTiAction();

  const save = async (body: { enabled?: boolean; disabledTools?: string[] }): Promise<void> => {
    const r = await run('put', '/api/mcp-admin', body, 'Saving...');
    if (r.isSuccess) void mutate();
  };
  const toggleTool = (name: string, on: boolean): void => {
    if (!data) return;
    const disabled = new Set(data.tools.filter((x) => x.disabled).map((x) => x.name));
    if (on) disabled.delete(name);
    else disabled.add(name);
    void save({ disabledTools: [...disabled] });
  };
  const disconnect = async (grantId: string): Promise<void> => {
    const r = await run('delete', `/api/mcp-admin/connection/${grantId}`, undefined, 'Disconnecting...');
    if (r.isSuccess) void mutate();
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Admin</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>MCP Server</T>
        </Box>
      </Breadcrumbs>

      {isLoading || !data ? (
        <Skeleton variant="rounded" height={300} />
      ) : (
        <>
          <Section
            title={t('AgenticSOC as an MCP server')}
            action={
              <Box className="flex items-center gap-2">
                <Chip size="small" color={data.enabled ? 'success' : 'default'} label={data.enabled ? t('On') : t('Off')} />
                {data.canManage ? (
                  <Switch checked={data.enabled} disabled={isAction || data.demo} onChange={(e): void => void save({ enabled: e.target.checked })} />
                ) : null}
              </Box>
            }
          >
            <Box className="text-sm">
              {t('AI apps such as Claude and ChatGPT can connect to AgenticSOC and use the same read-only tools as the AgenticSOC AI Chat: clients, log sources and SLA, detections, coverage, threat intel, hunts, feeds, news, SecOps cases and Jira. Each person connects with their own AgenticSOC login (OAuth, with 2FA if on) and sees only what their permissions allow.')}
            </Box>
            {data.demo ? <Alert severity="info">{t('The MCP server is not available in the demo environment.')}</Alert> : null}
            <Alert severity="warning">
              {t('What a connected app reads from AgenticSOC is sent to that AI provider (Anthropic, OpenAI...). Only connect apps your organisation allows for client data. MISP data and AbuseIPDB lookups are never served.')}
            </Alert>
            <Box className="space-y-1">
              <Box className="text-sm font-semibold">{t('Server URL')}</Box>
              <Code text={data.url} />
            </Box>
            <Box className="grid gap-3 md:grid-cols-3">
              <Box className="space-y-1 text-sm">
                <Box className="font-semibold">Claude (claude.ai / Desktop)</Box>
                <Box>{t('Settings > Connectors > Add custom connector. Paste the server URL, then Connect and allow access on the AgenticSOC page.')}</Box>
              </Box>
              <Box className="space-y-1 text-sm">
                <Box className="font-semibold">ChatGPT</Box>
                <Box>{t('Settings > Apps & Connectors > Advanced: turn on Developer mode, then Create. Paste the server URL, authentication OAuth, then allow access on the AgenticSOC page.')}</Box>
              </Box>
              <Box className="space-y-1 text-sm">
                <Box className="font-semibold">Claude Code</Box>
                <Code text={`claude mcp add --transport http demc ${data.url}`} />
                <Box>{t('Then run /mcp in Claude Code to log in.')}</Box>
              </Box>
            </Box>
            {data.canManage ? (
              <Alert severity="info">
                {t('Cloudflare Access must let AI providers reach these paths without a Cloudflare login (Bypass policy): /mcp, /oauth/register, /oauth/token, /oauth/revoke and /.well-known/. Keep /oauth/authorize and the rest of AgenticSOC behind Cloudflare Access.')}
              </Alert>
            ) : null}
            {!data.canUse ? <Alert severity="error">{t('You need the mcp-server.view permission to connect an AI app.')}</Alert> : null}
          </Section>

          <Section title={`${t('Connected apps')} (${data.connections.length})`}>
            {data.connections.length ? (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t('App')}</TableCell>
                      <TableCell>{t('User')}</TableCell>
                      <TableCell>{t('Connected')}</TableCell>
                      <TableCell>{t('Last used')}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.connections.map((c) => (
                      <TableRow key={c.grantId}>
                        <TableCell>{c.client}</TableCell>
                        <TableCell>{c.user}</TableCell>
                        <TableCell>{fmt(c.connectedAt)}</TableCell>
                        <TableCell>{fmt(c.lastUsedAt)}</TableCell>
                        <TableCell align="right">
                          {c.mine || data.canManage ? (
                            <Button size="small" color="error" startIcon={<DisconnectIcon />} disabled={isAction} onClick={(): void => void disconnect(c.grantId)}>
                              {t('Disconnect')}
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {t('No AI app is connected yet.')}
              </Box>
            )}
          </Section>

          <Section title={`${t('Tools')} (${data.tools.filter((x) => !x.disabled).length}/${data.tools.length})`}>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {t('A connected app gets a tool only when it is on here and the user has one of its permissions.')}
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t('Tool')}</TableCell>
                    <TableCell>{t('Permissions (any)')}</TableCell>
                    <TableCell>{t('You')}</TableCell>
                    <TableCell align="right">{t('On')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.tools.map((tool) => (
                    <TableRow key={tool.name}>
                      <TableCell>
                        <Tooltip title={tool.description}>
                          <Box>
                            <Box className="font-mono text-xs">{tool.name}</Box>
                            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                              {tool.label}
                            </Box>
                          </Box>
                        </Tooltip>
                      </TableCell>
                      <TableCell className="text-xs">{tool.permissions.join(', ')}</TableCell>
                      <TableCell>{tool.youCanUse ? '✓' : '-'}</TableCell>
                      <TableCell align="right">
                        <Switch
                          size="small"
                          checked={!tool.disabled}
                          disabled={!data.canManage || isAction}
                          onChange={(e): void => toggleTool(tool.name, e.target.checked)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Section>

          <Section title={`${t('Recent tool calls')} (${data.calls.length})`}>
            {data.calls.length ? (
              <TableContainer sx={{ maxHeight: 420 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>{t('Time')}</TableCell>
                      <TableCell>{t('User')}</TableCell>
                      <TableCell>{t('App')}</TableCell>
                      <TableCell>{t('Tool')}</TableCell>
                      <TableCell>{t('Result')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.calls.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="whitespace-nowrap">{fmt(c.at)}</TableCell>
                        <TableCell>{c.user}</TableCell>
                        <TableCell>{c.client ?? '-'}</TableCell>
                        <TableCell className="font-mono text-xs">{c.tool}</TableCell>
                        <TableCell>
                          <Tooltip title={c.error ?? ''}>
                            <Chip size="small" variant="outlined" color={c.ok ? 'success' : 'error'} label={`${c.ok ? 'OK' : t('Error')} · ${c.ms} ms`} />
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {t('No tool calls in the last 30 days.')}
              </Box>
            )}
          </Section>
        </>
      )}
    </Box>
  );
}
