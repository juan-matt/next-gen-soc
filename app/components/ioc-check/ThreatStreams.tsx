'use client';

import { fmtDate, SearchField } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Radar as InvestigateIcon, Sync as SyncIcon } from '@mui/icons-material';
import { Box, Button, Chip, CircularProgress, Paper, Tab, Tabs } from '@mui/material';
import { ReactElement, useEffect, useState } from 'react';

type Stream = 'vulnerability' | 'c2' | 'url';

interface ISource {
  id: string;
  group: string;
  itemCount: number;
  lastStatus: string | null;
}
interface IItem {
  id: string;
  name: string;
  kind: string;
  value: string;
  title: string | null;
  description: string | null;
  meta: Record<string, unknown>;
  publishedAt: string | null;
  firstSeen: string;
}
interface IFeedData {
  syncing: boolean;
  sources: ISource[];
  total: number;
  items: IItem[];
}

const STREAMS: { key: Stream; label: string }[] = [
  { key: 'vulnerability', label: 'CISA KEV' },
  { key: 'c2', label: 'Botnet C2' },
  { key: 'url', label: 'Phishing URLs' }
];

const defang = (value: string): string => value.replace(/^http/i, 'hxxp').replace(/\./g, '[.]');

// The newest entries of the downloaded feeds, each with a button that checks it.
export default function ThreatStreams({ onInvestigate }: { onInvestigate: (value: string) => void }): ReactElement {
  const { t } = useI18n();
  const { hasPermission } = useSession();
  const { run } = useTiAction();
  const [stream, setStream] = useState<Stream>('vulnerability');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, isLoading, mutate } = useTiData<IFeedData>(
    `/api/threat-feed?group=${stream}&take=100&search=${encodeURIComponent(query)}`,
    (latest) => (latest?.syncing ? 5000 : 0),
    { keepPreviousData: true }
  );
  const sources = data?.sources ?? [];
  const countOf = (g: Stream): number => sources.filter((s) => s.group === g).reduce((n, s) => n + s.itemCount, 0);

  const sync = async (): Promise<void> => {
    await run('post', '/api/threat-feed/sync', {}, 'Starting the sync...');
    await mutate();
  };

  const item = (row: IItem): ReactElement => {
    const date = (row.publishedAt ?? row.firstSeen)?.slice(0, 10);
    const button = (
      <Button size="small" variant="outlined" className="shrink-0" startIcon={<InvestigateIcon fontSize="small" />} onClick={(): void => onInvestigate(row.value)}>
        {t('Investigate')}
      </Button>
    );
    if (row.kind === 'cve') {
      const epss = typeof row.meta.epss === 'number' ? row.meta.epss : null;
      return (
        <Box key={row.id} className="flex items-start gap-3 py-3">
          <Box className="min-w-0 flex-1 space-y-1">
            <Box className="flex flex-wrap items-center gap-2">
              <Box className="font-mono font-bold" sx={{ color: 'error.main' }}>
                {row.value}
              </Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {String(row.meta.vendor ?? '')} • {String(row.meta.product ?? '')}
              </Box>
              <Box className="font-mono text-xs" sx={{ color: 'text.secondary' }}>
                {date}
              </Box>
              {row.meta.ransomware ? <Chip size="small" color="error" variant="outlined" label="Ransomware" /> : null}
              {epss !== null ? (
                <Chip size="small" variant="outlined" color={epss >= 0.5 ? 'error' : 'default'} className="font-mono" label={`EPSS ${(epss * 100).toFixed(1)}%`} />
              ) : null}
            </Box>
            <Box className="text-sm font-semibold">{row.title}</Box>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {row.description}
            </Box>
          </Box>
          {button}
        </Box>
      );
    }
    const detail = row.kind === 'url' ? row.title : [row.meta.malware ?? row.title, row.meta.status].filter(Boolean).join(' · ');
    return (
      <Box key={row.id} className="flex items-center gap-3 py-2">
        <Box className="min-w-0 flex-1">
          <Box className="font-mono text-sm break-all">
            {row.kind === 'url' ? defang(row.value) : row.value}
            {row.meta.port ? `:${String(row.meta.port)}` : ''}
          </Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {[detail, row.name, fmtDate(row.publishedAt ?? row.firstSeen)].filter(Boolean).join(' • ')}
          </Box>
        </Box>
        {button}
      </Box>
    );
  };

  return (
    <Paper variant="outlined" className="space-y-2 p-4">
      <Box className="flex flex-wrap items-start gap-3">
        <Box className="flex-1">
          <Box className="font-mono text-xs font-bold tracking-wider uppercase">{t('Global threat intelligence streams')}</Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {t('The newest exploited CVEs (CISA KEV), botnet C2 servers and phishing URLs from the downloaded feeds. Investigate runs a deep check on the entry.')}
          </Box>
        </Box>
        {hasPermission('threat-feed.manage') ? (
          <Button size="small" variant="outlined" startIcon={<SyncIcon />} loading={!!data?.syncing} loadingPosition="start" onClick={sync}>
            {t(data?.syncing ? 'Syncing...' : 'Sync feeds')}
          </Button>
        ) : null}
      </Box>
      <Box className="flex flex-wrap items-center gap-2">
        <Tabs value={stream} onChange={(_e, v: Stream): void => setStream(v)} variant="scrollable" className="flex-1">
          {STREAMS.map((s) => (
            <Tab key={s.key} value={s.key} label={`${t(s.label)} (${countOf(s.key).toLocaleString()})`} />
          ))}
        </Tabs>
        <Box sx={{ width: 260 }}>
          <SearchField value={search} onChange={setSearch} placeholder={stream === 'vulnerability' ? 'CVE, vendor, product' : stream === 'url' ? 'URL, domain' : 'IP, malware'} />
        </Box>
      </Box>
      <Box className="divide-y overflow-y-auto pr-1" sx={{ maxHeight: 520, '& > *': { borderColor: 'divider' } }}>
        {isLoading && !data ? (
          <Box className="flex justify-center py-6">
            <CircularProgress size={24} />
          </Box>
        ) : data?.items.length ? (
          data.items.map(item)
        ) : (
          <Box className="py-6 text-center text-sm" sx={{ color: 'text.secondary' }}>
            {t('No entries. Sync the feeds or change the search.')}
          </Box>
        )}
      </Box>
      {data && data.total > data.items.length ? (
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {t('{shown} of {total} shown', { shown: data.items.length.toLocaleString(), total: data.total.toLocaleString() })} · {t('the full list is in Threat Intel > Threat Feeds')}
        </Box>
      ) : null}
    </Paper>
  );
}
