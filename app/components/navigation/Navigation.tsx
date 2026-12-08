import LanguageSwitch from '@/components/header/LanguageSwitch';
import ThemeSwitch from '@/components/header/ThemeSwitch';
import NavigationMenu from '@/components/navigation/NavigationMenu';
import { useI18n } from '@/i18n';
import useSession from '@/contexts/ContextSession';
import { Logout as LogoutIcon, Shield as SecurityIcon } from '@mui/icons-material';
import Link from 'next/link';
import { Box, Container, Divider, IconButton, Tooltip } from '@mui/material';

export default function Navigation() {
  const { handleLogout } = useSession();
  const { t } = useI18n();

  return (
    <Box
      component="nav"
      className="sticky top-0 z-20 mb-3"
      sx={{ backgroundColor: 'background.paper' }}
    >
      <Container maxWidth="xl" className="select-none">
        <Box className="flex min-h-14 items-center justify-between">
          <NavigationMenu />
          <Box className="flex items-center gap-2">
            <LanguageSwitch />
            <ThemeSwitch />
            <Tooltip title={t('Account security (2FA)')}>
              <IconButton aria-label={t('Account security (2FA)')} component={Link} href="/demc/account/security">
                <SecurityIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('Logout')}>
              <IconButton aria-label={t('Logout')} onClick={handleLogout}>
                <LogoutIcon />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>
      </Container>
      <Divider sx={{ borderBottomWidth: 2 }} />
    </Box>
  );
}
