'use client';

import { useI18n } from '@/i18n';
import { Logout as ExitIcon } from '@mui/icons-material';
import { Box, Button } from '@mui/material';
import { ReactElement, useEffect, useState } from 'react';

export const DEMO_COOKIE = 'DEMC_WORKSPACE';

// The cookie that sends the browser to the demo container (see utils/demo.ts).
export const useIsDemo = (): boolean => {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    setDemo(document.cookie.split(';').some((c) => c.trim() === `${DEMO_COOKIE}=demo`));
  }, []);
  return demo;
};

export const exitDemo = (): void => {
  document.cookie = `${DEMO_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure`;
  window.location.href = '/demc/other/demo';
};

// Shown on every page while the demo environment is open.
export default function DemoBanner(): ReactElement | null {
  const { t } = useI18n();
  const demo = useIsDemo();
  if (!demo) return null;
  return (
    <Box
      className="sticky top-0 z-[1300] flex flex-wrap items-center justify-center gap-3 px-3 py-1 text-sm"
      sx={{ backgroundColor: 'warning.main', color: 'warning.contrastText' }}
    >
      <Box className="font-bold tracking-wider">{t('DEMO ENVIRONMENT')}</Box>
      <Box>{t('Sample data only: the clients, logs, rules and incidents here are not real.')}</Box>
      <Button size="small" variant="outlined" color="inherit" startIcon={<ExitIcon fontSize="small" />} onClick={exitDemo}>
        {t('Exit demo')}
      </Button>
    </Box>
  );
}
