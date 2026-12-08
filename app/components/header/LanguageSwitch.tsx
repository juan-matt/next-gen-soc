'use client';

import { LANGS, useI18n } from '@/i18n';
import { Translate as LangIcon } from '@mui/icons-material';
import { Box, ToggleButton, ToggleButtonGroup, Tooltip } from '@mui/material';
import { ReactElement } from 'react';

export default function LanguageSwitch(): ReactElement {
  const { lang, setLang, t } = useI18n();
  return (
    <Tooltip title={t('Language')}>
      <Box className="flex items-center gap-1">
        <LangIcon fontSize="small" sx={{ color: 'text.secondary' }} />
        <ToggleButtonGroup
          size="small"
          exclusive
          value={lang}
          onChange={(_e, value): void => {
            if (value) setLang(value);
          }}
          aria-label={t('Language')}
        >
          {LANGS.map((l) => (
            <ToggleButton key={l.value} value={l.value} aria-label={l.name} sx={{ px: 1, py: 0.25, fontWeight: 700, fontSize: 12 }}>
              {l.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
    </Tooltip>
  );
}
