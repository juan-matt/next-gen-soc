'use client';

import { T, useI18n } from '@/i18n';
import {
  Dot,
  ITenantSummary,
  SlaWindow,
  slaColor,
  slaText,
  Stat,
  tenantDot,
  WindowToggle
} from '@/components/tenant/tenant-ui';
import { useTiData } from '@/hooks/useThreatIntel';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Card,
  CardActionArea,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Switch,
  TextField
} from '@mui/material';
import { useRouter } from 'next/navigation';
import { ReactElement, useMemo, useState } from 'react';

type Sort = 'attention' | 'name' | 'sla';

export default function TenantsPage(): ReactElement {
  const { t } = useI18n();
  const router = useRouter();
  const [range, setRange] = useState<SlaWindow>('7d');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('attention');
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading } = useTiData<{ days: number; tenants: ITenantSummary[] }>(
    `/api/tenant?window=${range}`,
    () => 60_000
  );

  const tenants = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = (data?.tenants ?? []).filter(
      (x) =>
        (showAll || x.monitored) &&
        (!needle ||
          x.name.toLowerCase().includes(needle) ||
          x.code.toLowerCase().includes(needle) ||
          x.sourceList.some((s) => s.logType.toLowerCase().includes(needle)))
    );
    return list.sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : sort === 'sla'
          ? (a.sla ?? 101) - (b.sla ?? 101)
          : b.open - a.open || (a.sla ?? 101) - (b.sla ?? 101) || a.name.localeCompare(b.name)
    );
  }, [data, search, sort, showAll]);

  const totals = tenants.reduce(
    (sum, x) => ({ sources: sum.sources + x.sources, hosts: sum.hosts + x.hosts, open: sum.open + x.open }),
    { sources: 0, hosts: 0, open: 0 }
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box className="text-sm font-bold"><T>Tenants</T></Box>
      </Breadcrumbs>
      <Box className="flex flex-wrap items-end justify-between gap-2">
        <Box>
          <Box className="text-2xl font-bold">{t('Tenants')}</Box>
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            {t('{tenants} tenants · {sources} sources · {hosts} hosts', { tenants: tenants.length, sources: totals.sources, hosts: totals.hosts })}
            {totals.open ? (
              <Box component="span" sx={{ color: 'error.main' }}>
                {' '}
                · {t('{count} down', { count: totals.open })}
              </Box>
            ) : null}
          </Box>
        </Box>
        <WindowToggle value={range} onChange={setRange} />
      </Box>
      <Box className="flex flex-wrap items-center gap-2">
        <TextField
          size="small"
          className="min-w-[240px] flex-1"
          placeholder={t('Filter by tenant or source')}
          value={search}
          onChange={(event): void => setSearch(event.target.value)}
        />
        <TextField
          select
          size="small"
          label={t('Sort')}
          value={sort}
          onChange={(event): void => setSort(event.target.value as Sort)}
          sx={{ minWidth: 170 }}
        >
          <MenuItem value="attention">{t('Needs attention first')}</MenuItem>
          <MenuItem value="sla">{t('Lowest SLA first')}</MenuItem>
          <MenuItem value="name">{t('Name')}</MenuItem>
        </TextField>
        <FormControlLabel
          control={<Switch size="small" checked={showAll} onChange={(e): void => setShowAll(e.target.checked)} />}
          label={<Box className="text-sm"><T>Show unmonitored clients</T></Box>}
        />
      </Box>
      {isLoading ? <LinearProgress color="secondary" /> : null}
      <Box className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {tenants.map((x) => (
          <Card key={x.id} variant="outlined" sx={{ borderRadius: 3 }}>
            <CardActionArea
              sx={{ p: 2, height: '100%' }}
              onClick={(): void => router.push(`/demc/manage/tenant/${x.id}?window=${range}`)}
            >
              <Box className="mb-3 flex items-center gap-2">
                <Dot color={tenantDot(x)} />
                <Box className="truncate text-lg font-semibold">{x.name}</Box>
                {!x.monitored ? (
                  <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                    ({t('unmonitored')})
                  </Box>
                ) : null}
                <Box className="ml-auto shrink-0 text-sm" sx={{ color: 'text.secondary' }}>
                  {t('{count} sources', { count: x.sources })}
                </Box>
              </Box>
              <Box className="grid grid-cols-4 gap-2">
                <Stat
                  label="Hosts"
                  value={
                    x.monitoredHosts ? (
                      <>
                        <Box component="span" sx={{ color: x.up < x.monitoredHosts ? 'warning.main' : 'inherit' }}>
                          {x.up}
                        </Box>
                        /{x.monitoredHosts}
                      </>
                    ) : (
                      '0'
                    )
                  }
                />
                <Stat
                  label="Open"
                  value={
                    <Box component="span" sx={{ color: x.open ? 'error.main' : 'inherit' }}>
                      {x.open}
                    </Box>
                  }
                />
                <Stat
                  label={`SLA ${t(range)}`}
                  value={
                    <Box component="span" sx={{ color: slaColor(x.sla, x.slaTarget) }}>
                      {slaText(x.sla)}
                    </Box>
                  }
                />
                <Stat label="Tickets" value={x.openTickets} align="right" />
              </Box>
            </CardActionArea>
          </Card>
        ))}
      </Box>
      {!isLoading && !tenants.length ? (
        <Box className="py-8 text-center text-sm" sx={{ color: 'text.secondary' }}>
          {t('No tenants match.')}
        </Box>
      ) : null}
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {t('Hosts: monitored log sources sending logs / all monitored. Open: log sources down now (open log absence alert). SLA: average share of time the monitored log sources were sending logs in the window, from log absence alerts. Tickets: open alerts with a Jira ticket.')}
      </Box>
    </Box>
  );
}
