'use client';

import { labelCase } from '@/utils/label-case';
import { useI18n } from '@/i18n';

import {
  ContentCopy as CopyIcon,
  NavigateNext as NavigateNextIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Chip,
  CircularProgress,
  IconButton,
  MenuItem,
  Paper,
  TextField,
  Tooltip
} from '@mui/material';
import Link from 'next/link';
import { ReactElement, ReactNode } from 'react';
import { toast } from 'react-toastify';

export const PRIORITY_COLOR: Record<
  string,
  'error' | 'warning' | 'info' | 'success' | 'default'
> = {
  critical: 'error',
  high: 'warning',
  medium: 'info',
  low: 'success'
};

export const PRIORITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};

export const KEYWORD_TYPE_LABEL: Record<string, string> = {
  technology: 'Technology',
  region: 'Region',
  sector: 'Sector',
  watch: 'Watch',
  msp: 'MSP',
  log_source: 'Client log source'
};

export const KEYWORD_TYPE_HELP: Record<string, string> = {
  technology: 'Products and vendors our clients use.',
  region: 'Countries and regions our clients operate in.',
  sector: 'Industries our clients belong to.',
  watch:
    'Specific names such as a threat group or campaign. An article is kept if one appears in its title or summary.',
  msp: 'Managed service providers and the remote-support tools they use.',
  log_source:
    "Added automatically from the vendors and products of the log types our clients send. They follow the clients' log sources."
};

export const HUNT_RESULT_LABEL: Record<string, string> = {
  no_hits: 'No hits',
  hits: 'Hits found',
  inconclusive: 'Inconclusive',
  error: 'Error'
};

export const HUNT_RESULT_COLOR: Record<
  string,
  'error' | 'warning' | 'success' | 'default'
> = {
  no_hits: 'success',
  hits: 'error',
  inconclusive: 'warning',
  error: 'default'
};

export const PLATFORM_LABEL: Record<string, string> = {
  secops: 'Google SecOps',
  sentinel: 'Microsoft Sentinel'
};

export const ORIGIN_LABEL: Record<string, string> = {
  feed: 'News feed',
  manual: 'Manual',
  ai_search: 'AI search',
  misp: 'MISP'
};

export function TiBreadcrumbs(props: { items: ReactNode[] }): ReactElement {
  const { t } = useI18n();
  return (
    <Breadcrumbs
      separator={<NavigateNextIcon fontSize="small" />}
      className="items-center pb-2 select-none"
    >
      <Box className="text-sm">AgenticSOC</Box>
      <Box className="text-sm">Threat Intel</Box>
      {props.items.map((item, index) => (
        <Box
          key={index}
          className={`text-sm ${index === props.items.length - 1 ? 'font-bold' : ''}`}
        >
          {typeof item === 'string' ? t(item) : item}
        </Box>
      ))}
    </Breadcrumbs>
  );
}

export function TiLink(props: { href: string; children: ReactNode }) {
  return (
    <Link href={props.href} className="hover:underline">
      {props.children}
    </Link>
  );
}

export function PriorityChip(props: { priority: string | null | undefined }) {
  if (!props.priority) {
    return <Chip size="small" variant="outlined" label="Not rated" />;
  }
  return (
    <Chip
      size="small"
      color={PRIORITY_COLOR[props.priority] ?? 'default'}
      label={labelCase(props.priority)}
    />
  );
}

export function JobStatusChip(props: {
  status: string;
  error?: string | null;
}): ReactElement {
  const running = ['running', 'queued', 'researching', 'profiling', 'drafting'].includes(
    props.status
  );
  const color =
    props.status === 'done'
      ? 'success'
      : props.status === 'failed'
        ? 'error'
        : running
          ? 'info'
          : 'default';
  const chip = (
    <Chip
      size="small"
      variant={running ? 'outlined' : 'filled'}
      color={color}
      icon={running ? <CircularProgress size={12} /> : undefined}
      label={labelCase(props.status)}
    />
  );
  return props.error ? <Tooltip title={props.error}>{chip}</Tooltip> : chip;
}

// A compact select used in the filter bars above tables.
export function FilterSelect(props: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  width?: number;
}): ReactElement {
  return (
    <TextField
      select
      size="small"
      label={props.label}
      value={props.value}
      onChange={(event): void => props.onChange(event.target.value)}
      sx={{ minWidth: props.width ?? 170 }}
    >
      <MenuItem value="">All</MenuItem>
      {props.options.map((option) => (
        <MenuItem key={option.value} value={option.value}>
          {option.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function FilterBar(props: { children: ReactNode }): ReactElement {
  return <Box className="flex flex-wrap items-center gap-2">{props.children}</Box>;
}

export function SearchField(props: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}): ReactElement {
  return (
    <TextField
      size="small"
      label="Search"
      placeholder={props.placeholder}
      value={props.value}
      onChange={(event): void => props.onChange(event.target.value)}
      sx={{ minWidth: 240 }}
    />
  );
}

export const copyText = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard.', { autoClose: 1500 });
  } catch {
    toast.error('Could not copy. Select the text and copy it by hand.');
  }
};

export function QueryBlock(props: {
  title: string;
  query: string | null;
  emptyText?: string;
}): ReactElement {
  return (
    <Paper variant="outlined" className="p-3">
      <Box className="mb-2 flex items-center justify-between">
        <Box className="text-sm font-bold">{props.title}</Box>
        {props.query ? (
          <Tooltip title="Copy query">
            <IconButton size="small" onClick={(): Promise<void> => copyText(props.query!)}>
              <CopyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        ) : null}
      </Box>
      {props.query ? (
        <Box
          component="pre"
          className="max-h-96 overflow-auto rounded p-2 text-xs whitespace-pre-wrap break-all"
          sx={{ bgcolor: 'action.hover', fontFamily: 'monospace' }}
        >
          {props.query}
        </Box>
      ) : (
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          {props.emptyText ?? 'No query yet.'}
        </Box>
      )}
    </Paper>
  );
}

export function Section(props: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}): ReactElement {
  return (
    <Paper variant="outlined" className="p-4">
      <Box className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Box className="text-base font-bold">{props.title}</Box>
        {props.action}
      </Box>
      {props.children}
    </Paper>
  );
}

export function ChipList(props: {
  items: string[];
  max?: number;
  color?: 'default' | 'secondary' | 'primary';
  variant?: 'filled' | 'outlined';
}): ReactElement {
  const items = [...new Set(props.items)];
  const max = props.max ?? items.length;
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <Box className="flex flex-wrap gap-1 py-1">
      {shown.map((item) => (
        <Chip
          key={item}
          size="small"
          color={props.color ?? 'default'}
          variant={props.variant ?? 'outlined'}
          label={item}
        />
      ))}
      {rest > 0 ? (
        <Tooltip title={items.slice(max).join(', ')}>
          <Chip size="small" label={`+${rest}`} />
        </Tooltip>
      ) : null}
    </Box>
  );
}

export const fmtDate = (value: string | null | undefined): string =>
  value
    ? new Date(value).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '-';
