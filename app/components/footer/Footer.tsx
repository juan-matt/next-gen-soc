'use client';

import { useI18n } from '@/i18n';
import { Box, Container, Divider } from '@mui/material';

export default function Footer() {
  const { t } = useI18n();
  return (
    <footer className="mt-2">
      <Container maxWidth="xl" className="select-none">
        <Divider sx={{ borderBottomWidth: 2 }} />
        <Box
          className="flex flex-col items-center py-2"
          sx={{ color: 'text.primary' }}
        >
          <Box className="text-sm font-semibold">
            © {new Date().getFullYear()} {t('SOC Engineering Platform')}
          </Box>
        </Box>
      </Container>
    </footer>
  );
}
