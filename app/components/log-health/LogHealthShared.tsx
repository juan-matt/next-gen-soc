'use client';

import { ILogHealthClient, ILogHealthSettings } from '@/hooks/useLogHealth';
import { useTiAction } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { COLLECTOR_LABEL, COLLECTORS, IDailyPoint } from '@/utils/log-health-core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  TextField
} from '@mui/material';
import { ReactElement, ReactNode, useEffect, useState } from 'react';

export function LogHealthBreadcrumbs(props: { page: string }): ReactElement {
  return (
    <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
      <Box className="text-sm">AgenticSOC</Box>
      <Box className="text-sm">
        <T>Log Health</T>
      </Box>
      <Box className="text-sm font-bold">
        <T>{props.page}</T>
      </Box>
    </Breadcrumbs>
  );
}

// Client picker shared by both pages; remembers the choice.
const CLIENT_KEY = 'demc-log-health-client';
export function useLogHealthClient(clients: ILogHealthClient[] | undefined): [string, (id: string) => void] {
  const [clientId, setClientId] = useState('');
  useEffect((): void => {
    if (!clients?.length || clients.some((c) => c.id === clientId)) return;
    const saved = window.localStorage.getItem(CLIENT_KEY);
    const pick = clients.find((c) => c.id === saved) ?? clients.find((c) => c.connected) ?? clients[0];
    setClientId(pick.id);
  }, [clients, clientId]);
  const choose = (id: string): void => {
    window.localStorage.setItem(CLIENT_KEY, id);
    setClientId(id);
  };
  return [clientId, choose];
}

export function ClientSelect(props: { clients: ILogHealthClient[]; value: string; onChange: (id: string) => void }): ReactElement {
  const { t } = useI18n();
  return (
    <TextField select size="small" label={t('Client')} value={props.value} onChange={(e): void => props.onChange(e.target.value)} sx={{ minWidth: 220 }}>
      {props.clients.map((c) => (
        <MenuItem key={c.id} value={c.id}>
          {c.name}
          {c.connected ? '' : ` (${t('no SecOps access')})`}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function StatTile(props: { label: string; value: ReactNode; hint?: ReactNode }): ReactElement {
  const { t } = useI18n();
  return (
    <Paper variant="outlined" className="flex flex-col gap-1 p-4" sx={{ borderRadius: 3 }}>
      <Box className="text-xs font-medium" sx={{ color: 'text.secondary' }}>
        {t(props.label)}
      </Box>
      <Box className="font-heading text-2xl font-semibold tabular-nums">{props.value}</Box>
      {props.hint ? (
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {props.hint}
        </Box>
      ) : null}
    </Paper>
  );
}

// Daily events as a tiny bar sparkline (one series, no axes).
export function Sparkline(props: { points: IDailyPoint[]; width?: number; height?: number }): ReactElement {
  const width = props.width ?? 120;
  const height = props.height ?? 28;
  const max = Math.max(1, ...props.points.map((p) => p.events));
  const barW = props.points.length ? width / props.points.length : width;
  return (
    <Box component="svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" sx={{ color: 'primary.main', display: 'block' }}>
      {props.points.map((p, i) => {
        const h = p.events ? Math.max(2, (p.events / max) * (height - 2)) : 1;
        return (
          <rect
            key={p.day}
            x={i * barW + 0.5}
            y={height - h}
            width={Math.max(1, barW - 1.5)}
            height={h}
            rx={1}
            fill={p.events ? 'currentColor' : 'var(--mui-palette-error-main)'}
            opacity={i >= props.points.length - 7 ? 1 : 0.55}
          >
            <title>{`${p.day}: ${p.events.toLocaleString()} events`}</title>
          </rect>
        );
      })}
    </Box>
  );
}

// Per-client settings dialog.
export function SettingsDialog(props: {
  client: ILogHealthClient | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}): ReactElement {
  const { t } = useI18n();
  const { run, isAction } = useTiAction();
  const [form, setForm] = useState<ILogHealthSettings | null>(null);
  const [protectedText, setProtectedText] = useState('');
  useEffect((): void => {
    if (props.open && props.client) {
      setForm({ ...props.client.settings });
      setProtectedText(props.client.settings.protectedLogTypes.join(', '));
    }
  }, [props.open, props.client]);
  if (!form || !props.client) return <></>;
  const set = (key: keyof ILogHealthSettings, value: string | number): void => setForm({ ...form, [key]: value });
  const save = async (): Promise<void> => {
    const response = await run('put', '/api/log-quality/settings', {
      customerId: props.client!.id,
      ...form,
      protectedLogTypes: protectedText.split(/[\s,]+/).filter(Boolean)
    });
    if (response.isSuccess) {
      props.onSaved();
      props.onClose();
    }
  };
  return (
    <Dialog open={props.open} onClose={props.onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {t('Log Health settings')} · {props.client.name}
      </DialogTitle>
      <DialogContent className="space-y-4">
        <Box className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
          <TextField select label={t('Collector')} value={form.collector} onChange={(e): void => set('collector', e.target.value)}>
            {COLLECTORS.map((c) => (
              <MenuItem key={c} value={c}>
                {COLLECTOR_LABEL[c]}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            type="number"
            label={t('Maximum ingestion delay (minutes)')}
            value={form.maxDelayMinutes}
            onChange={(e): void => set('maxDelayMinutes', Number(e.target.value))}
          />
          <TextField
            type="number"
            label={t('Analysis period (days)')}
            value={form.periodDays}
            onChange={(e): void => set('periodDays', Number(e.target.value))}
            helperText={t('7 to 90 days. The trend compares the last 7 days with the days before.')}
          />
          <TextField
            type="number"
            label={t('Retention (days)')}
            value={form.retentionDays}
            onChange={(e): void => set('retentionDays', Number(e.target.value))}
          />
        </Box>
        <TextField
          fullWidth
          multiline
          minRows={2}
          label={t('Log types to keep in full')}
          value={protectedText}
          onChange={(e): void => setProtectedText(e.target.value)}
          helperText={t('Comma separated, e.g. WINDOWS_AD, AZURE_AD. These are never recommended for filtering (retention / compliance).')}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>{t('Cancel')}</Button>
        <Button variant="contained" color="secondary" loading={isAction} onClick={save}>
          {t('Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
