'use client';

import { exitDemo, useIsDemo } from '@/components/demo/DemoBanner';
import { useTiAction } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { Logout as ExitIcon, NavigateNext as NavigateNextIcon, PlayArrow as EnterIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Button, Paper } from '@mui/material';
import { ReactElement, useState } from 'react';

const CONTENTS = [
  'Two clients: Nusantara Bank (all log sources healthy) and Garuda Retail (log sources down, ingestion SLA below target)',
  'Log sources (assets) with ingestion history, log absence alerts and tenant SLA',
  'MITRE ATT&CK data sources mapped to log types, detection use cases and YARA-L rules deployed per client, coverage and rule drafts',
  'Threat intel articles with AI analysis, IOCs, threat hunts with results, and a Cyber Threat Profile',
  'SOC Metrics incidents for the last 60 days, ticket checking records, IOC check history',
  'Threat feeds and security news are live (public data); AI features use the same AI provider as the main AgenticSOC'
];

export default function DemoEnvironmentPage(): ReactElement {
  const { t } = useI18n();
  const { run } = useTiAction();
  const demo = useIsDemo();
  const [busy, setBusy] = useState(false);

  const enter = async (): Promise<void> => {
    setBusy(true);
    const response = await run('post', '/api/demo/enter', {}, 'Opening the demo environment...');
    if (response.isSuccess) window.location.href = '/demc';
    else setBusy(false);
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Other</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>Demo Environment</T>
        </Box>
      </Breadcrumbs>
      <Paper variant="outlined" className="space-y-3 p-4">
        <Box className="text-lg font-semibold">{t('Demo environment')}</Box>
        <Box className="text-sm">
          {t(
            'A separate copy of AgenticSOC with its own database, filled with sample data for demos and training. Nothing you do there touches the real clients, Google SecOps, Jira or MISP. Same login; only users with the demo.view permission can enter.'
          )}
        </Box>
        <Box component="ul" className="list-disc space-y-1 pl-5 text-sm">
          {CONTENTS.map((line) => (
            <li key={line}>{t(line)}</li>
          ))}
        </Box>
        {demo ? (
          <>
            <Alert severity="warning">{t('You are in the demo environment now.')}</Alert>
            <Button variant="contained" color="warning" startIcon={<ExitIcon />} onClick={exitDemo}>
              {t('Exit demo')}
            </Button>
          </>
        ) : (
          <Button variant="contained" startIcon={<EnterIcon />} loading={busy} loadingPosition="start" onClick={enter}>
            {t('Enter demo')}
          </Button>
        )}
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {t('The sample data is rebuilt on every deploy, with dates relative to that day. Changes made in the demo are lost then.')}
        </Box>
      </Paper>
    </Box>
  );
}
