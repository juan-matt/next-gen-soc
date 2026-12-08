'use client';

import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Hub as McpIcon } from '@mui/icons-material';
import { Alert, Box, Button, Chip, Paper, Skeleton } from '@mui/material';
import { useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useState } from 'react';

interface IRequestInfo {
  clientName: string;
  redirectHost: string;
  enabled: boolean;
  allowed: boolean;
  tools: { name: string; label: string }[];
}

// OAuth consent: an AI app (Claude, ChatGPT...) asks to use AgenticSOC as this user.
function Consent(): ReactElement {
  const { t } = useI18n();
  const request = useSearchParams()?.get('request') ?? '';
  const { data, isLoading } = useTiData<IRequestInfo>(request ? `/api/mcp-admin/approve?request=${encodeURIComponent(request)}` : null);
  const { run, isAction } = useTiAction();
  const [done, setDone] = useState(false);

  const decide = async (approve: boolean): Promise<void> => {
    const r = await run<{ redirect: string }>('post', '/api/mcp-admin/approve', { request, approve }, approve ? 'Connecting...' : 'Declining...');
    if (r.isSuccess && r.data?.redirect) {
      setDone(true);
      window.location.href = r.data.redirect;
    }
  };

  if (!request) return <Alert severity="error">{t('This page opens from an AI app that connects to AgenticSOC.')}</Alert>;
  if (isLoading) return <Skeleton variant="rounded" height={260} />;
  if (!data) return <Alert severity="error">{t('This connection request expired. Start the connection again in your AI app.')}</Alert>;

  return (
    <Paper variant="outlined" className="mx-auto max-w-xl space-y-3 p-5">
      <Box className="flex items-center gap-2 text-lg font-semibold">
        <McpIcon color="primary" />
        {t('Connect an AI app to AgenticSOC')}
      </Box>
      <Box className="text-sm">
        <b>{data.clientName}</b> ({data.redirectHost}) {t('wants to read AgenticSOC data as you, through the AgenticSOC MCP server.')}
      </Box>
      <Alert severity="info">
        {t('Read-only. The app sees only what your permissions allow, and what it reads is sent to that AI provider. You can disconnect it any time in Admin > MCP Server.')}
      </Alert>
      {!data.enabled ? <Alert severity="error">{t('The AgenticSOC MCP server is turned off.')}</Alert> : null}
      {data.enabled && !data.allowed ? (
        <Alert severity="error">{t('You need the mcp-server.view permission. Ask an AgenticSOC admin.')}</Alert>
      ) : null}
      {data.enabled && data.allowed ? (
        <Box>
          <Box className="mb-1 text-sm font-semibold">
            {t('Tools it can use')} ({data.tools.length})
          </Box>
          <Box className="flex flex-wrap gap-1">
            {data.tools.map((tool) => (
              <Chip key={tool.name} size="small" variant="outlined" label={tool.label} title={tool.name} />
            ))}
          </Box>
        </Box>
      ) : null}
      <Box className="flex justify-end gap-2 pt-2">
        <Button disabled={isAction || done} onClick={(): void => void decide(false)}>
          {t('Decline')}
        </Button>
        <Button variant="contained" disabled={!data.enabled || !data.allowed || done} loading={isAction} onClick={(): void => void decide(true)}>
          {t('Allow')}
        </Button>
      </Box>
    </Paper>
  );
}

export default function McpAuthorizePage(): ReactElement {
  return (
    <Box className="py-6">
      <Suspense fallback={null}>
        <Consent />
      </Suspense>
    </Box>
  );
}
