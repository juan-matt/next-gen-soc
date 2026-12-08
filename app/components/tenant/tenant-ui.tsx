'use client';

import { useI18n } from '@/i18n';
import { Box, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { ReactElement } from 'react';

export interface ISourceSummary {
  logType: string;
  hosts: number;
  up: number;
  down: number;
  sla: number | null;
}
export interface ITenantSummary {
  id: string;
  code: string;
  name: string;
  monitored: boolean;
  hasSecops: boolean;
  slaTarget: number;
  sources: number;
  hosts: number;
  monitoredHosts: number;
  up: number;
  open: number;
  openTickets: number;
  incidents: number;
  sla: number | null;
  lastCheckedAt: string | null;
  sourceList: ISourceSummary[];
}
export interface ITenantHost {
  id: string;
  hostname: string | null;
  ipAddress: string | null;
  logType: string | null;
  vendor: string | null;
  product: string | null;
  ingestionMethod: string | null;
  threshold: number;
  isMonitored: boolean;
  isSnoozed: boolean;
  status?: 'up' | 'down' | 'unmonitored' | 'archived';
  sla?: number | null;
  downMinutes?: number;
  incidents?: number;
  openSince?: string | null;
  openTicket?: string | null;
  lastCheckedAt?: string | null;
  lastEventCount?: number | null;
}

export const WINDOWS = ['24h', '7d', '30d'] as const;
export type SlaWindow = (typeof WINDOWS)[number];

// Green at or above target, amber within 5 points, red below.
export const slaColor = (sla: number | null, target: number): string =>
  sla === null ? 'text.disabled' : sla >= target ? 'success.main' : sla >= target - 5 ? 'warning.main' : 'error.main';
export const slaText = (sla: number | null): string => (sla === null ? '-' : `${sla.toFixed(2)}%`);

export const tenantDot = (t: Pick<ITenantSummary, 'open' | 'monitoredHosts'>): string =>
  t.open > 0 ? 'error.main' : t.monitoredHosts ? 'success.main' : 'text.disabled';

export const duration = (minutes: number): string => {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
};
export const since = (iso: string | null | undefined): string =>
  iso ? duration(Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))) : '-';

export function Dot(props: { color: string; size?: number }): ReactElement {
  const size = props.size ?? 8;
  return (
    <Box
      component="span"
      sx={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', bgcolor: props.color, flexShrink: 0 }}
    />
  );
}

export function Stat(props: { label: string; value: ReactElement | string | number; align?: 'left' | 'right' }): ReactElement {
  const { t } = useI18n();
  return (
    <Box className={props.align === 'right' ? 'text-right' : ''}>
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {t(props.label)}
      </Box>
      <Box className="text-lg font-semibold tabular-nums">{props.value}</Box>
    </Box>
  );
}

export function WindowToggle(props: { value: SlaWindow; onChange: (value: SlaWindow) => void }): ReactElement {
  const { t } = useI18n();
  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={props.value}
      onChange={(_e, value: SlaWindow | null): void => {
        if (value) props.onChange(value);
      }}
    >
      {WINDOWS.map((w) => (
        <ToggleButton key={w} value={w} sx={{ px: 1.5, py: 0.25 }}>
          {t(w)}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
