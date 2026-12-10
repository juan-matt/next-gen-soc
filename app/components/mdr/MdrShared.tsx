'use client';

import { T } from '@/i18n';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Chip, Paper } from '@mui/material';
import Link from 'next/link';
import { ReactElement, ReactNode } from 'react';

export type MdrSource = 'sentinelone' | 'cortex';
export const MDR_SOURCE_LABEL: Record<MdrSource, string> = { sentinelone: 'SentinelOne', cortex: 'Cortex XDR' };
export const SOURCE_OPTIONS = [
  { value: 'sentinelone', label: 'SentinelOne' },
  { value: 'cortex', label: 'Cortex XDR' }
];

export function MdrHeader(props: { title: string }): ReactElement {
  return (
    <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
      <Box className="text-sm">AgenticSOC</Box>
      <Box className="text-sm">MDR</Box>
      <Box className="text-sm font-bold">
        <T>{props.title}</T>
      </Box>
    </Breadcrumbs>
  );
}

export function SourceChip(props: { source: MdrSource }): ReactElement {
  return <Chip size="small" variant="outlined" color={props.source === 'sentinelone' ? 'secondary' : 'primary'} label={MDR_SOURCE_LABEL[props.source]} />;
}

export function MdrNotes(props: { notes?: string[]; sources?: number; isLoading?: boolean }): ReactElement | null {
  if (props.isLoading) return null;
  return (
    <>
      {props.sources === 0 ? (
        <Alert severity="info">
          <T>No SentinelOne console or Cortex XDR tenant is set up yet.</T>{' '}
          <Link href="/demc/admin/integrations" className="font-semibold underline">
            Admin &gt; Integrations &gt; EDR / MDR
          </Link>
          . <T>SentinelOne clients come from MDR &gt; Customer (region code and site IDs).</T>
        </Alert>
      ) : null}
      {props.notes?.length ? (
        <Alert severity="warning">
          {props.notes.map((n) => (
            <Box key={n}>{n}</Box>
          ))}
        </Alert>
      ) : null}
    </>
  );
}

export function Tile(props: { label: string; value: ReactNode; tone?: 'error' | 'warning' | 'success' }): ReactElement {
  return (
    <Paper variant="outlined" className="p-3" sx={{ borderRadius: 3 }}>
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        <T>{props.label}</T>
      </Box>
      <Box className="text-2xl font-semibold" sx={{ color: props.tone ? `${props.tone}.main` : undefined }}>
        {props.value}
      </Box>
    </Paper>
  );
}

export const SEVERITY_COLOR: Record<string, 'error' | 'warning' | 'info' | 'default'> = {
  critical: 'error',
  high: 'error',
  medium: 'warning',
  low: 'info'
};
