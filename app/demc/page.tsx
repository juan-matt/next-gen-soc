'use client';

import { labelCase } from '@/utils/label-case';
import { askAi } from '@/components/ai-chat/useAiChats';
import { HUNT_RESULT_COLOR, HUNT_RESULT_LABEL } from '@/components/threat-intel/TiShared';
import { Dot, slaColor, slaText } from '@/components/tenant/tenant-ui';
import { INewsItem } from '@/hooks/useNews';
import { useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import {
  AutoAwesome as AiIcon,
  ChevronRight as MoreIcon,
  Send as SendIcon
} from '@mui/icons-material';
import {
  Box,
  Card,
  CardActionArea,
  Chip,
  IconButton,
  InputAdornment,
  LinearProgress,
  TextField
} from '@mui/material';
import Link from 'next/link';
import { ReactElement, ReactNode, useEffect, useState } from 'react';

type Level = 'critical' | 'high' | 'medium' | 'low';
interface IHome {
  name: string | null;
  canChat: boolean;
  canNews: boolean;
  ingestion: {
    tenants: number;
    hosts: number;
    up: number;
    down: number;
    sla: number | null;
    belowTarget: number;
    attention: { id: string; name: string; down: number; up: number; hosts: number; sla: number | null; target: number }[];
  } | null;
  threatIntel: {
    total: number;
    critical: number;
    high: number;
    matched: number;
    top: { id: string; title: string; source: string; priority: Level; date: string; clients: string[] }[];
  } | null;
  hunts: {
    draft: number;
    ready: number;
    runs30d: number;
    hits30d: number;
    recent: { huntId: string; articleId: string | null; title: string; result: string; hits: number | null; platform: string; client: string | null; ranAt: string }[];
  } | null;
  detection: { useCases: number; rules: number; live: number; pending: number } | null;
  tickets: {
    source?: 'jira' | 'records';
    open: number;
    last7d: number;
    latest: { id: string; jiraTicketKey: string; jiraSummary: string; jiraStatus: string; soarEnvironment: string; jiraCreatedAt: string }[];
  } | null;
  secops: { connected: number; failing: number } | null;
}

const LEVEL_COLOR: Record<Level, 'error' | 'warning' | 'info' | 'default'> = {
  critical: 'error',
  high: 'warning',
  medium: 'info',
  low: 'default'
};
const SUGGESTIONS: Record<'en' | 'id', string[]> = {
  en: [
    'Which tenants have log sources down right now?',
    'Summarise the critical threat intel articles this week',
    'Which MITRE techniques of the latest threat model are not covered?'
  ],
  id: [
    'Tenant mana yang ingestion-nya down sekarang?',
    'Ringkas artikel threat intel critical minggu ini',
    'Teknik MITRE apa yang belum ter-cover di threat model terakhir?'
  ]
};

const greeting = (): string => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};
const dateText = (iso: string, locale: string): string =>
  new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

function Kpi(props: { label: string; value: ReactNode; hint?: ReactNode; href?: string }): ReactElement {
  const { t } = useI18n();
  const body = (
    <Box sx={{ p: 2 }}>
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {t(props.label)}
      </Box>
      <Box className="text-2xl font-bold tabular-nums">{props.value}</Box>
      {props.hint ? (
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {props.hint}
        </Box>
      ) : null}
    </Box>
  );
  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      {props.href ? (
        <CardActionArea component={Link} href={props.href} sx={{ height: '100%' }}>
          {body}
        </CardActionArea>
      ) : (
        body
      )}
    </Card>
  );
}

function Panel(props: { title: string; href: string; children: ReactNode; empty?: string; isEmpty?: boolean }): ReactElement {
  const { t } = useI18n();
  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }} className="flex flex-col">
      <Box className="flex items-center justify-between px-4 pt-3 pb-1">
        <Box className="font-semibold">{t(props.title)}</Box>
        <Link href={props.href} className="flex items-center text-xs hover:underline">
          {t('View all')} <MoreIcon sx={{ fontSize: 16 }} />
        </Link>
      </Box>
      <Box className="flex-1 px-4 pb-3">
        {props.isEmpty ? (
          <Box className="py-4 text-sm" sx={{ color: 'text.secondary' }}>
            {props.empty ? t(props.empty) : null}
          </Box>
        ) : (
          props.children
        )}
      </Box>
    </Card>
  );
}

function Row(props: { href: string; children: ReactNode }): ReactElement {
  return (
    <Box
      component={Link}
      href={props.href}
      className="flex items-center gap-2 rounded px-1 py-1.5 text-sm"
      sx={{ '&:hover': { bgcolor: 'action.hover' }, borderBottom: 1, borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}
    >
      {props.children}
    </Box>
  );
}

function AskBar(): ReactElement {
  const { t, lang } = useI18n();
  const [text, setText] = useState('');
  const ask = (question: string): void => {
    if (!question.trim()) return;
    askAi(question.trim());
    setText('');
  };
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, p: 2 }}>
      <TextField
        fullWidth
        placeholder={t('Ask AgenticSOC AI about clients, assets, ingestion SLA, SecOps cases & alerts, threat intel, tickets...')}
        value={text}
        onChange={(e): void => setText(e.target.value)}
        onKeyDown={(e): void => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            ask(text);
          }
        }}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <AiIcon color="secondary" />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton color="secondary" disabled={!text.trim()} onClick={(): void => ask(text)}>
                  <SendIcon />
                </IconButton>
              </InputAdornment>
            )
          }
        }}
      />
      <Box className="mt-2 flex flex-wrap gap-1.5">
        {SUGGESTIONS[lang].map((s) => (
          <Chip key={s} size="small" variant="outlined" label={s} clickable onClick={(): void => ask(s)} />
        ))}
        <Box className="ml-auto self-center text-xs" sx={{ color: 'text.secondary' }}>
          {t('Ctrl+K on any page')}
        </Box>
      </Box>
    </Card>
  );
}

export default function HomePage(): ReactElement {
  const { t, locale } = useI18n();
  const { data, isLoading } = useTiData<IHome>('/api/home', () => 120_000);
  const { data: news } = useTiData<INewsItem[]>(data?.canNews ? '/api/news?home=1' : null);
  const ing = data?.ingestion;
  const ti = data?.threatIntel;
  const hunts = data?.hunts;
  const det = data?.detection;
  const tickets = data?.tickets;
  // Open tickets always lead to Other > All Tickets (live Jira list).
  const ticketsHref = '/demc/other/all-tickets';
  // Greeting and date use the browser clock, set after mount (no hydration mismatch).
  const [now, setNow] = useState<{ hello: string; date: string } | null>(null);
  useEffect((): void => {
    setNow({
      hello: greeting(),
      date: new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    });
  }, [locale]);

  return (
    <Box className="space-y-4">
      <Box>
        <Box className="text-2xl font-bold">
          {t(now?.hello ?? 'Welcome')}
          {data?.name ? `, ${data.name}` : ''}
        </Box>
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          {now?.date ?? '\u00a0'}
        </Box>
      </Box>
      {isLoading ? <LinearProgress color="secondary" /> : null}
      {data?.canChat ? <AskBar /> : null}

      <Box className="grid gap-3" sx={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        {ing ? (
          <>
            <Kpi
              label="Log sources down"
              href="/demc/manage/tenant"
              value={<Box component="span" sx={{ color: ing.down ? 'error.main' : 'success.main' }}>{ing.down}</Box>}
              hint={t('{up}/{hosts} up · {tenants} tenants', { up: ing.up, hosts: ing.hosts, tenants: ing.tenants })}
            />
            <Kpi
              label="Ingestion SLA 7d"
              href="/demc/manage/tenant"
              value={<Box component="span" sx={{ color: slaColor(ing.sla, 99) }}>{slaText(ing.sla)}</Box>}
              hint={t('{count} below target', { count: ing.belowTarget })}
            />
          </>
        ) : null}
        {ti ? (
          <Kpi
            label="Threat intel 7d"
            href="/demc/threat-intel/overview"
            value={ti.total}
            hint={
              <>
                <Box component="span" sx={{ color: ti.critical ? 'error.main' : 'inherit' }}>{ti.critical} critical</Box> · {ti.high} high · {t('{count} match clients', { count: ti.matched })}
              </>
            }
          />
        ) : null}
        {hunts ? (
          <Kpi
            label="Hunt hits 30d"
            href="/demc/threat-intel/hunting"
            value={<Box component="span" sx={{ color: hunts.hits30d ? 'error.main' : 'inherit' }}>{hunts.hits30d}</Box>}
            hint={t('{runs} runs · {ready} ready, {draft} draft', { runs: hunts.runs30d, ready: hunts.ready, draft: hunts.draft })}
          />
        ) : null}
        {tickets ? (
          <Kpi
            label="Open tickets"
            href={ticketsHref}
            value={tickets.open}
            hint={`${t('{count} created in 7 days', { count: tickets.last7d })}${tickets.source === 'jira' ? ` · ${t('open, last 30 days')}` : ''}`}
          />
        ) : null}
        {det ? (
          <Kpi
            label="Live rules"
            href="/demc/use-case/detection"
            value={det.live}
            hint={`${t('{useCases} use cases · {rules} rules', { useCases: det.useCases, rules: det.rules })}${det.pending ? ` · ${t('{count} pending deploy', { count: det.pending })}` : ''}`}
          />
        ) : null}
        {data?.secops ? (
          <Kpi
            label="SecOps MCP"
            href="/demc/threat-intel/secops"
            value={data.secops.connected}
            hint={
              data.secops.failing ? (
                <Box component="span" sx={{ color: 'error.main' }}>{t('{count} failing test', { count: data.secops.failing })}</Box>
              ) : (
                t('clients connected')
              )
            }
          />
        ) : null}
      </Box>

      <Box className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {ing ? (
          <Panel
            title="Tenants needing attention"
            href="/demc/manage/tenant"
            isEmpty={!ing.attention.length}
            empty="All tenants are up and within their SLA target."
          >
            {ing.attention.map((x) => (
              <Row key={x.id} href={`/demc/manage/tenant/${x.id}`}>
                <Dot color={x.down ? 'error.main' : 'warning.main'} />
                <Box className="flex-1 truncate">{x.name}</Box>
                {x.down ? (
                  <Box className="text-xs" sx={{ color: 'error.main' }}>
                    {t('{count} down', { count: x.down })}
                  </Box>
                ) : null}
                <Box className="w-12 text-right text-xs tabular-nums">
                  {x.up}/{x.hosts}
                </Box>
                <Box className="w-16 text-right font-semibold tabular-nums" sx={{ color: slaColor(x.sla, x.target) }}>
                  {slaText(x.sla)}
                </Box>
              </Row>
            ))}
          </Panel>
        ) : null}
        {ti ? (
          <Panel
            title="Critical & high threat intel (7d)"
            href="/demc/threat-intel/overview"
            isEmpty={!ti.top.length}
            empty="No critical or high priority articles this week."
          >
            {ti.top.map((a) => (
              <Row key={a.id} href={`/demc/threat-intel/hunting/${a.id}`}>
                <Chip size="small" label={labelCase(a.priority)} color={LEVEL_COLOR[a.priority] ?? 'default'} sx={{ minWidth: 64 }} />
                <Box className="min-w-0 flex-1">
                  <Box className="truncate">{a.title}</Box>
                  <Box className="truncate text-xs" sx={{ color: 'text.secondary' }}>
                    {a.source} · {dateText(a.date, locale)}
                    {a.clients.length ? ` · ${a.clients.join(', ')}` : ''}
                  </Box>
                </Box>
              </Row>
            ))}
          </Panel>
        ) : null}
        {hunts ? (
          <Panel title="Latest hunt results" href="/demc/threat-intel/hunting" isEmpty={!hunts.recent.length} empty="No hunts were run in the last 30 days.">
            {hunts.recent.map((h, i) => (
              <Row key={`${h.huntId}-${i}`} href={h.articleId ? `/demc/threat-intel/hunting/${h.articleId}` : '/demc/threat-intel/hunting'}>
                <Chip size="small" label={t(HUNT_RESULT_LABEL[h.result] ?? h.result)} color={HUNT_RESULT_COLOR[h.result] ?? 'default'} sx={{ minWidth: 90 }} />
                <Box className="min-w-0 flex-1">
                  <Box className="truncate">{h.title}</Box>
                  <Box className="truncate text-xs" sx={{ color: 'text.secondary' }}>
                    {h.client ?? t('All clients')} · {h.hits != null ? `${t('{count} hits', { count: h.hits })} · ` : ''}
                    {dateText(h.ranAt, locale)}
                  </Box>
                </Box>
              </Row>
            ))}
          </Panel>
        ) : null}
        {tickets ? (
          <Panel title="Open tickets" href={ticketsHref} isEmpty={!tickets.latest.length} empty="No open tickets.">
            {tickets.latest.map((x) => (
              <Row key={x.id} href={ticketsHref}>
                <Box className="w-24 shrink-0 font-mono text-xs">{x.jiraTicketKey}</Box>
                <Box className="min-w-0 flex-1">
                  <Box className="truncate">{x.jiraSummary}</Box>
                  <Box className="truncate text-xs" sx={{ color: 'text.secondary' }}>
                    {x.soarEnvironment} · {x.jiraStatus} · {dateText(x.jiraCreatedAt, locale)}
                  </Box>
                </Box>
              </Row>
            ))}
          </Panel>
        ) : null}
        {data?.canNews ? (
          <Panel title={t('Security news')} href="/demc/other/news" isEmpty={!!news && !news.length} empty={t('No news could be loaded.')}>
            {!news ? (
              <LinearProgress color="secondary" sx={{ my: 2 }} />
            ) : (
              news.slice(0, 3).map((n) => (
                <Box
                  key={n.id}
                  component="a"
                  href={n.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex gap-3 rounded px-1 py-2"
                  sx={{ '&:hover': { bgcolor: 'action.hover' }, borderBottom: 1, borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}
                >
                  {n.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={n.image} alt="" className="h-16 w-24 shrink-0 rounded object-cover" loading="lazy" referrerPolicy="no-referrer" />
                  ) : null}
                  <Box className="min-w-0 flex-1">
                    <Box className="line-clamp-2 text-sm font-semibold">{n.title}</Box>
                    <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                      {n.source}
                      {n.publishedAt ? ` · ${new Date(n.publishedAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                    </Box>
                    {n.summary ? (
                      <Box className="mt-0.5 line-clamp-2 text-xs" sx={{ color: 'text.secondary' }}>
                        {n.summary}
                      </Box>
                    ) : null}
                  </Box>
                </Box>
              ))
            )}
          </Panel>
        ) : null}
      </Box>
      {data && !ing && !ti && !hunts && !tickets && !det && !data.canNews ? (
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          {t('Your account has no data permissions yet. Ask an admin for access.')}
        </Box>
      ) : null}
    </Box>
  );
}
