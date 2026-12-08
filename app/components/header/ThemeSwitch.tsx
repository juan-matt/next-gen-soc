'use client';

import { useI18n } from '@/i18n';
import {
  DarkModeOutlined as DarkIcon,
  LightModeOutlined as LightIcon,
  SettingsBrightnessOutlined as SystemIcon
} from '@mui/icons-material';
import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { useColorScheme } from '@mui/material/styles';
import { ReactElement, useState } from 'react';

type Mode = 'light' | 'dark' | 'system';

const OPTIONS: { value: Mode; label: string; icon: ReactElement }[] = [
  { value: 'light', label: 'Light', icon: <LightIcon fontSize="small" /> },
  { value: 'dark', label: 'Dark', icon: <DarkIcon fontSize="small" /> },
  { value: 'system', label: 'System', icon: <SystemIcon fontSize="small" /> }
];

// Light / dark / follow the device. MUI keeps the choice in localStorage.
export default function ThemeSwitch(): ReactElement | null {
  const { t } = useI18n();
  const { mode, colorScheme, setMode } = useColorScheme();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!mode) return null; // not known until mounted

  return (
    <>
      <Tooltip title={t('Theme')}>
        <IconButton aria-label={t('Theme')} onClick={(e): void => setAnchor(e.currentTarget)}>
          {mode === 'system' ? <SystemIcon /> : colorScheme === 'dark' ? <DarkIcon /> : <LightIcon />}
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={(): void => setAnchor(null)}>
        {OPTIONS.map((option) => (
          <MenuItem
            key={option.value}
            selected={mode === option.value}
            onClick={(): void => {
              setMode(option.value);
              setAnchor(null);
            }}
          >
            <ListItemIcon>{option.icon}</ListItemIcon>
            <ListItemText>{t(option.label)}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
