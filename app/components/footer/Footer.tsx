'use client';

import { useI18n } from '@/i18n';
import { Box } from '@mui/material';

export default function Footer() {
  const { t } = useI18n();
  return (
    <Box
      component="footer"
      className="mt-6 flex flex-wrap items-center justify-center gap-x-3 border-t px-4 py-3 text-xs select-none"
      sx={{ borderColor: 'divider', color: 'text.secondary' }}
    >
      <span className="font-semibold">
        © {new Date().getFullYear()} {t('SOC Engineering Platform')}
      </span>
      <span aria-hidden="true">·</span>
      <span>AgenticSOC</span>
    </Box>
  );
}
