'use client';

import { useCanChat } from '@/components/ai-chat/useAiChats';
import HeaderClock from '@/components/header/HeaderClock';
import LanguageSwitch from '@/components/header/LanguageSwitch';
import ThemeSwitch from '@/components/header/ThemeSwitch';
import BrandLogo from '@/components/shell/BrandLogo';
import { useShell } from '@/components/shell/ShellContext';
import { useI18n } from '@/i18n';
import { AutoAwesome as AiIcon, Menu as MenuIcon, MenuOpen as CollapseIcon } from '@mui/icons-material';
import { Box, ButtonBase, IconButton, Tooltip } from '@mui/material';
import Link from 'next/link';
import { ReactElement } from 'react';

const openAiChat = (): void => {
  // AiChatFloating listens for Ctrl+K on window.
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
};

// Slim bar above every page. Breakpoints are CSS only, so server and browser
// render the same markup.
export default function TopBar(): ReactElement {
  const { collapsed, toggleCollapsed, setMobileOpen } = useShell();
  const { t } = useI18n();
  const canChat = useCanChat();
  const collapseLabel = collapsed ? t('Expand menu') : t('Collapse menu');

  return (
    <Box
      component="header"
      className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b px-3 sm:px-5"
      sx={{
        borderColor: 'divider',
        backgroundColor: 'rgba(var(--mui-palette-background-defaultChannel) / 0.85)',
        backdropFilter: 'blur(8px)'
      }}
    >
      <Box sx={{ display: { xs: 'none', lg: 'flex' } }}>
        <Tooltip title={collapseLabel}>
          <IconButton aria-label={collapseLabel} onClick={toggleCollapsed}>
            {collapsed ? <MenuIcon /> : <CollapseIcon />}
          </IconButton>
        </Tooltip>
      </Box>
      <Box className="items-center gap-1" sx={{ display: { xs: 'flex', lg: 'none' } }}>
        <IconButton aria-label={t('Open menu')} onClick={(): void => setMobileOpen(true)}>
          <MenuIcon />
        </IconButton>
        <Link href="/demc" aria-label="AgenticSOC home">
          <BrandLogo size={26} />
        </Link>
      </Box>

      <Box className="ml-auto flex items-center gap-2 sm:gap-3">
        {canChat ? (
          <>
            <ButtonBase
              onClick={openAiChat}
              className="h-9 items-center gap-2 rounded-lg border px-3 text-sm"
              sx={{
                display: { xs: 'none', md: 'flex' },
                borderColor: 'divider',
                backgroundColor: 'background.paper',
                color: 'text.secondary',
                minWidth: 220,
                justifyContent: 'flex-start'
              }}
            >
              <AiIcon sx={{ fontSize: 17, color: 'primary.main' }} />
              <span>{t('Ask AgenticSOC AI')}</span>
              <Box component="kbd" className="ml-auto rounded border px-1.5 font-mono text-[11px]" sx={{ borderColor: 'divider' }}>
                Ctrl K
              </Box>
            </ButtonBase>
            <Box sx={{ display: { xs: 'flex', md: 'none' } }}>
              <Tooltip title={t('Ask AgenticSOC AI')}>
                <IconButton aria-label={t('Ask AgenticSOC AI')} onClick={openAiChat}>
                  <AiIcon sx={{ color: 'primary.main' }} />
                </IconButton>
              </Tooltip>
            </Box>
          </>
        ) : null}
        <Box sx={{ display: { xs: 'none', md: 'flex' } }}>
          <HeaderClock />
        </Box>
        <LanguageSwitch />
        <ThemeSwitch />
      </Box>
    </Box>
  );
}
