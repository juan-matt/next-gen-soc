'use client';

import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import {
  AccountTree as GraphIcon,
  BugReport as CveIcon,
  ContentCopy as CopyIcon,
  Download as DownloadIcon,
  GridView as MatrixIcon,
  Insights as ScoreIcon,
  ManageSearch as HuntIcon,
  OpenInNew as OpenIcon,
  PlayArrow as RunIcon,
  Shield as MitreIcon,
  ZoomIn as ZoomInIcon,
  ZoomOut as ZoomOutIcon,
  RestartAlt as ResetIcon
} from '@mui/icons-material';
import { Alert, Box, Button, Chip, IconButton, MenuItem, Paper, Tab, Tabs, TextField, Tooltip } from '@mui/material';
import { ReactElement, ReactNode, useMemo, useState } from 'react';
import { toast } from 'react-toastify';

// Types mirror app/utils/ioc-check.ts (server only).
export type ModuleVerdict = 'malicious' | 'suspicious' | 'clean' | 'info' | 'error' | 'skipped';
export type Verdict = 'malicious' | 'suspicious' | 'clean' | 'unknown';
export interface IModuleResult {
  id: string;
  name: string;
  category: 'reputation' | 'malware' | 'infra' | 'vuln';
  verdict: ModuleVerdict;
  score: number | null;
  summary: string;
  fields: { label: string; value: string }[];
  items: string[];
  link: string | null;
  pivot: string | null;
  external: boolean;
  ms: number;
  raw: unknown;
}
export interface ICveInfo {
  id: string;
  title: string | null;
  description: string | null;
  cvss: number | null;
  severity: string | null;
  epss: number | null;
  percentile: number | null;
  kev: boolean;
  kevAdded: string | null;
  kevDue: string | null;
  kevAction: string | null;
  ransomware: boolean;
  pocCount: number;
  pocs: { name: string; url: string; stars: number; description: string }[];
}
export interface IIocCheckResult {
  type: 'ip' | 'domain' | 'url' | 'cve';
  value: string;
  mode: 'quick' | 'deep';
  checkedAt: string;
  score: number;
  verdict: Verdict;
  summary: string;
  tags: string[];
  primaryIp: string | null;
  geo: { country: string | null; city: string | null; org: string | null; asn: string | null; hostname: string | null };
  ports: number[];
  hostnames: string[];
  hits: number;
  run: number;
  cves: ICveInfo[];
  modules: IModuleResult[];
  hunting: { title: string; logs: string; description: string; query: string }[];
  rules: { yaral: string; sigma: string; suricata: string; kql: string; spl: string };
  block: { title: string; command: string }[];
  mitre: { id: string; name: string; tactic: string; reason: string; defense: string; source: string }[];
  graph: {
    nodes: { id: string; label: string; sub: string; type: string; risk: 'critical' | 'suspicious' | 'infra' | 'clean' }[];
    edges: { from: string; to: string; label: string }[];
  };
}

export const VERDICT_COLOR: Record<string, 'error' | 'warning' | 'success' | 'default' | 'info'> = {
  malicious: 'error',
  suspicious: 'warning',
  clean: 'success',
  unknown: 'default',
  info: 'info',
  error: 'default',
  skipped: 'default'
};
const RISK_HEX = { critical: '#e5484d', suspicious: '#f5a623', infra: '#3b9eff', clean: '#30a46c' };
const scoreHex = (score: number): string => (score >= 75 ? RISK_HEX.critical : score >= 40 ? RISK_HEX.suspicious : score > 0 ? RISK_HEX.infra : RISK_HEX.clean);

const copy = (text: string): void => {
  navigator.clipboard.writeText(text).then(
    () => toast.success('Copied to clipboard.'),
    () => toast.error('Could not copy.')
  );
};

const download = (name: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

function Label(props: { children: ReactNode }): ReactElement {
  return (
    <Box className="font-mono text-[11px] tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
      {props.children}
    </Box>
  );
}

export function CodeBlock(props: { code: string; title?: ReactNode; file?: string; actions?: ReactNode }): ReactElement {
  const { t } = useI18n();
  return (
    <Box>
      {props.title || props.file || props.actions ? (
        <Box className="mb-1 flex flex-wrap items-center gap-2">
          <Box className="flex-1 text-sm font-semibold">{props.title}</Box>
          {props.actions}
          <Button size="small" startIcon={<CopyIcon fontSize="small" />} onClick={(): void => copy(props.code)}>
            {t('Copy')}
          </Button>
          {props.file ? (
            <Button size="small" startIcon={<DownloadIcon fontSize="small" />} onClick={(): void => download(props.file!, props.code)}>
              {props.file.split('.').pop()}
            </Button>
          ) : null}
        </Box>
      ) : null}
      <Box
        component="pre"
        className="m-0 overflow-x-auto rounded-md p-3 font-mono text-xs leading-5 whitespace-pre-wrap break-all"
        sx={{ backgroundColor: 'action.hover', border: 1, borderColor: 'divider', maxHeight: 360 }}
      >
        {props.code}
      </Box>
    </Box>
  );
}

function ScoreRing(props: { score: number; verdict: Verdict }): ReactElement {
  const r = 52;
  const c = 2 * Math.PI * r;
  const color = scoreHex(props.score);
  return (
    <Box className="flex flex-col items-center gap-2">
      <Box component="svg" viewBox="0 0 120 120" sx={{ width: 132, height: 132 }}>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="9" stroke="currentColor" opacity={0.12} />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="9"
          stroke={color}
          strokeLinecap="round"
          strokeDasharray={`${(props.score / 100) * c} ${c}`}
          transform="rotate(-90 60 60)"
        />
        <text x="60" y="62" textAnchor="middle" fontSize="30" fontWeight="700" fill="currentColor" fontFamily="monospace">
          {props.score}
        </text>
        <text x="60" y="82" textAnchor="middle" fontSize="10" fill="currentColor" opacity={0.6} fontFamily="monospace">
          / 100
        </text>
      </Box>
      <Chip
        size="small"
        variant="outlined"
        color={VERDICT_COLOR[props.verdict]}
        className="font-mono"
        label={props.verdict === 'malicious' ? 'CRITICAL THREAT' : props.verdict === 'suspicious' ? 'SUSPICIOUS' : props.verdict === 'clean' ? 'CLEAN' : 'UNKNOWN'}
      />
    </Box>
  );
}

function Stat(props: { label: string; children: ReactNode }): ReactElement {
  return (
    <Paper variant="outlined" className="min-w-0 p-3" sx={{ backgroundColor: 'action.hover' }}>
      <Label>{props.label}</Label>
      <Box className="mt-1 truncate font-mono text-sm font-semibold">{props.children}</Box>
    </Paper>
  );
}

// ===== Telemetry matrix =====

function ModuleCard(props: { m: IModuleResult }): ReactElement {
  const { t } = useI18n();
  const [raw, setRaw] = useState(false);
  const m = props.m;
  const hit = m.verdict === 'malicious' || m.verdict === 'suspicious';
  const color = m.verdict === 'malicious' ? RISK_HEX.critical : m.verdict === 'suspicious' ? RISK_HEX.suspicious : m.verdict === 'clean' ? RISK_HEX.clean : RISK_HEX.infra;
  return (
    <Paper
      variant="outlined"
      className="flex flex-col gap-2 p-4"
      sx={{ borderColor: hit ? color : 'divider', backgroundColor: hit ? `${color}0f` : undefined }}
    >
      <Box className="flex items-start gap-2">
        <Box className="min-w-0 flex-1">
          <Box className="font-semibold">{m.name}</Box>
          <Box className="font-mono text-[11px]" sx={{ color: 'text.secondary' }}>
            {t(m.category === 'reputation' ? 'Reputation' : m.category === 'malware' ? 'Malware & C2' : m.category === 'infra' ? 'Infra & DNS' : 'Vuln & ATT&CK')}
            {m.ms ? ` · ${m.ms} ms` : ''}
            {m.external ? ` · ${t('value sent')}` : ` · ${t('local')}`}
          </Box>
        </Box>
        {m.score !== null ? <Chip size="small" variant="outlined" color={VERDICT_COLOR[m.verdict]} label={`${m.score}/100`} className="font-mono" /> : null}
        <Chip size="small" color={VERDICT_COLOR[m.verdict]} variant={hit ? 'filled' : 'outlined'} label={m.verdict.toUpperCase()} className="font-mono" />
      </Box>
      {m.score !== null ? (
        <Box className="h-1 overflow-hidden rounded" sx={{ backgroundColor: 'action.hover' }}>
          <Box className="h-full" sx={{ width: `${m.score}%`, backgroundColor: color }} />
        </Box>
      ) : null}
      {m.pivot ? <Chip size="small" variant="outlined" color="info" className="self-start font-mono" label={`PIVOT ← ${m.pivot}`} /> : null}
      <Box className="text-sm">{m.summary}</Box>
      {m.fields.length ? (
        <Box className="grid gap-2" sx={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
          {m.fields.map((f) => (
            <Box key={f.label} className="rounded p-2" sx={{ backgroundColor: 'action.hover' }}>
              <Label>{f.label}</Label>
              <Box className="font-mono text-sm break-all">{f.value}</Box>
            </Box>
          ))}
        </Box>
      ) : null}
      {m.items.length ? (
        <Box className="font-mono text-xs" sx={{ color: 'text.secondary' }}>
          {m.items.map((item) => (
            <Box key={item} className="break-all">
              › {item}
            </Box>
          ))}
        </Box>
      ) : null}
      <Box className="mt-auto flex items-center gap-2 pt-1">
        {m.link ? (
          <Button size="small" endIcon={<OpenIcon fontSize="small" />} href={m.link} target="_blank" rel="noreferrer">
            {t('Source')}
          </Button>
        ) : null}
        <Box className="flex-1" />
        {m.raw ? (
          <Button size="small" onClick={(): void => setRaw(!raw)}>
            RAW
          </Button>
        ) : null}
      </Box>
      {raw ? <CodeBlock code={JSON.stringify(m.raw, null, 2)} /> : null}
    </Paper>
  );
}

function Telemetry(props: { modules: IModuleResult[] }): ReactElement {
  const { t } = useI18n();
  const [view, setView] = useState<'all' | 'hits' | 'run'>('all');
  const [category, setCategory] = useState('');
  const isHit = (m: IModuleResult): boolean => m.verdict === 'malicious' || m.verdict === 'suspicious';
  const rows = props.modules
    .filter((m) => (view === 'hits' ? isHit(m) : view === 'run' ? m.verdict !== 'skipped' && m.verdict !== 'error' : true))
    .filter((m) => !category || m.category === category)
    .sort((a, b) => Number(isHit(b)) - Number(isHit(a)) || (b.score ?? -1) - (a.score ?? -1));
  return (
    <Box className="space-y-3">
      <Box className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', `${t('All sources')} (${props.modules.length})`],
            ['hits', `${t('Threat hits')} (${props.modules.filter(isHit).length})`],
            ['run', `${t('Executed')} (${props.modules.filter((m) => m.verdict !== 'skipped' && m.verdict !== 'error').length})`]
          ] as const
        ).map(([key, label]) => (
          <Chip key={key} label={label} color={view === key ? 'primary' : 'default'} variant={view === key ? 'filled' : 'outlined'} onClick={(): void => setView(key)} />
        ))}
        <Box className="flex-1" />
        {(
          [
            ['', 'All categories'],
            ['reputation', 'Reputation'],
            ['malware', 'Malware & C2'],
            ['infra', 'Infra & DNS'],
            ['vuln', 'Vuln & ATT&CK']
          ] as const
        ).map(([key, label]) => (
          <Chip key={key} size="small" label={t(label)} variant={category === key ? 'filled' : 'outlined'} onClick={(): void => setCategory(key)} />
        ))}
      </Box>
      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        {rows.map((m) => (
          <ModuleCard key={`${m.id}:${m.pivot ?? ''}`} m={m} />
        ))}
      </Box>
    </Box>
  );
}

// ===== Score attribution =====

function Attribution(props: { r: IIocCheckResult }): ReactElement {
  const { t } = useI18n();
  const r = props.r;
  const hits = r.modules.filter((m) => m.verdict === 'malicious' || m.verdict === 'suspicious').sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return (
    <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' } }}>
      <Paper variant="outlined" className="p-4">
        <Label>{t('Score attribution')}</Label>
        <Box className="mt-1 mb-3 text-sm" sx={{ color: 'text.secondary' }}>
          {t('Final score = the strongest source, plus 5 for each other source that agrees (at most 100).')}
        </Box>
        {hits.length ? (
          hits.map((m, i) => (
            <Box key={`${m.id}:${m.pivot ?? ''}`} className="mb-3">
              <Box className="flex items-center gap-2 text-sm">
                <Box className="flex-1 font-semibold">
                  {m.name}
                  {m.pivot ? <Box component="span" className="ml-1 font-mono text-xs" sx={{ color: 'text.secondary' }}>(pivot {m.pivot})</Box> : null}
                </Box>
                <Box className="font-mono">{i === 0 ? `${m.score}` : '+5'}</Box>
              </Box>
              <Box className="mt-1 h-1.5 overflow-hidden rounded" sx={{ backgroundColor: 'action.hover' }}>
                <Box className="h-full" sx={{ width: `${m.score ?? 0}%`, backgroundColor: scoreHex(m.score ?? 0) }} />
              </Box>
              <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
                {m.summary}
              </Box>
            </Box>
          ))
        ) : (
          <Alert severity="success">{t('No source flagged this value.')}</Alert>
        )}
      </Paper>
      <Paper variant="outlined" className="space-y-3 p-4">
        <Label>{t('Infrastructure')}</Label>
        {[
          ['IP address', r.primaryIp ?? '-'],
          ['Reverse DNS', r.geo.hostname ?? '-'],
          ['Location', [r.geo.city, r.geo.country].filter(Boolean).join(', ') || '-'],
          ['ASN', r.geo.asn ?? '-'],
          ['Organisation', r.geo.org ?? '-'],
          ['Open ports', r.ports.join(', ') || '-']
        ].map(([label, value]) => (
          <Box key={label} className="flex gap-3 text-sm">
            <Box className="w-32 shrink-0" sx={{ color: 'text.secondary' }}>
              {t(label)}
            </Box>
            <Box className="font-mono break-all">{value}</Box>
          </Box>
        ))}
        {r.hostnames.length ? (
          <Box>
            <Box className="mb-1 text-sm" sx={{ color: 'text.secondary' }}>
              {t('Related hostnames')} ({r.hostnames.length})
            </Box>
            <Box className="flex flex-wrap gap-1">
              {r.hostnames.slice(0, 30).map((h) => (
                <Chip key={h} size="small" variant="outlined" className="font-mono" label={h} />
              ))}
            </Box>
          </Box>
        ) : null}
      </Paper>
    </Box>
  );
}

// ===== Hunting & rules =====

function Hunting(props: { r: IIocCheckResult }): ReactElement {
  const { t } = useI18n();
  const { hasPermission } = useSession();
  const canSecops = hasPermission('secops.view');
  const { data: clients } = useTiData<{ id: string; name: string; code: string }[]>(canSecops ? '/api/secops/client' : null);
  const [client, setClient] = useState('');
  const [days, setDays] = useState(7);
  const [results, setResults] = useState<Record<number, string>>({});
  const [running, setRunning] = useState<number | null>(null);
  const { run } = useTiAction();
  const r = props.r;

  const runQuery = async (index: number, query: string): Promise<void> => {
    setRunning(index);
    const response = await run<{ hitCount: number; moreAvailable: boolean }>('post', '/api/secops/udm', { customerId: client, query, days, maxEvents: 200 }, '', {
      silent: true
    });
    setRunning(null);
    setResults({
      ...results,
      [index]: response.isSuccess && response.data ? `${response.data.hitCount}${response.data.moreAvailable ? '+' : ''} ${t('event(s) in the last {days} day(s)', { days })}` : response.message
    });
  };

  return (
    <Box className="space-y-4">
      <Paper variant="outlined" className="space-y-3 p-4">
        <Box className="flex flex-wrap items-center gap-3">
          <Box className="flex-1">
            <Label>{t('Google SecOps UDM hunting queries')}</Label>
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {t('Paste into SecOps search, or run them here in a client\'s SecOps (read-only).')}
            </Box>
          </Box>
          {canSecops && clients?.length ? (
            <>
              <TextField select size="small" label={t('Client')} value={client} onChange={(e): void => setClient(e.target.value)} sx={{ minWidth: 220 }}>
                {clients.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </MenuItem>
                ))}
              </TextField>
              <TextField select size="small" label={t('Range')} value={days} onChange={(e): void => setDays(Number(e.target.value))} sx={{ width: 110 }}>
                {[1, 7, 14, 30].map((d) => (
                  <MenuItem key={d} value={d}>
                    {d} {t('day(s)')}
                  </MenuItem>
                ))}
              </TextField>
            </>
          ) : null}
        </Box>
        {r.hunting.map((h, i) => (
          <Paper key={h.title} variant="outlined" className="p-3">
            <CodeBlock
              code={h.query}
              title={
                <Box className="flex flex-wrap items-center gap-2">
                  <span>{t(h.title)}</span>
                  <Chip size="small" variant="outlined" className="font-mono" label={h.logs} />
                </Box>
              }
              actions={
                canSecops && clients?.length ? (
                  <Tooltip title={client ? '' : t('Choose a client first')}>
                    <span>
                      <Button size="small" variant="outlined" startIcon={<RunIcon />} disabled={!client} loading={running === i} onClick={(): Promise<void> => runQuery(i, h.query)}>
                        {t('Run in SecOps')}
                      </Button>
                    </span>
                  </Tooltip>
                ) : null
              }
            />
            <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
              {t(h.description)}
            </Box>
            {results[i] ? (
              <Alert severity={/^0 /.test(results[i]) ? 'success' : /^\d/.test(results[i]) ? 'warning' : 'error'} className="mt-2">
                {results[i]}
              </Alert>
            ) : null}
          </Paper>
        ))}
      </Paper>
      <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
        <Paper variant="outlined" className="p-4">
          <CodeBlock title={t('YARA-L 2.0 detection rule (Google SecOps)')} code={r.rules.yaral} file={`${r.rules.yaral.split(' ')[1]}.yaral`} />
        </Paper>
        {r.rules.sigma ? (
          <Paper variant="outlined" className="p-4">
            <CodeBlock title={t('Sigma rule')} code={r.rules.sigma} file="demc-ioc.yml" />
          </Paper>
        ) : null}
        {r.rules.suricata ? (
          <Paper variant="outlined" className="p-4">
            <CodeBlock title={t('Suricata / Snort rules')} code={r.rules.suricata} file="demc-ioc.rules" />
          </Paper>
        ) : null}
        {r.rules.kql ? (
          <Paper variant="outlined" className="space-y-3 p-4">
            <CodeBlock title="Microsoft Sentinel / Defender (KQL)" code={r.rules.kql} />
            <CodeBlock title="Splunk (SPL)" code={r.rules.spl} />
          </Paper>
        ) : null}
      </Box>
      {r.block.length ? (
        <Paper variant="outlined" className="p-4">
          <Label>{t('Perimeter blocking commands')}</Label>
          <Box className="mt-1 mb-3 text-sm" sx={{ color: 'text.secondary' }}>
            {t('Templates to review before use. AgenticSOC does not run them.')}
          </Box>
          <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
            {r.block.map((b) => (
              <CodeBlock key={b.title} title={b.title} code={b.command} />
            ))}
          </Box>
        </Paper>
      ) : null}
    </Box>
  );
}

// ===== Link graph =====

function LinkGraph(props: { r: IIocCheckResult; onPivot?: (value: string) => void }): ReactElement {
  const { t } = useI18n();
  const { nodes, edges } = props.r.graph;
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<string>('target');
  const W = 900;
  const H = 560;
  const pos = useMemo(() => {
    const out = new Map<string, { x: number; y: number }>();
    out.set('target', { x: W / 2, y: H / 2 });
    const others = nodes.filter((n) => n.id !== 'target');
    // Direct neighbours of the target on an inner ring, the rest outside.
    const inner = others.filter((n) => edges.some((e) => e.from === 'target' && e.to === n.id));
    const outer = others.filter((n) => !inner.includes(n));
    inner.forEach((n, i) => {
      const a = (2 * Math.PI * i) / Math.max(inner.length, 1) - Math.PI / 2;
      out.set(n.id, { x: W / 2 + 170 * Math.cos(a), y: H / 2 + 150 * Math.sin(a) });
    });
    outer.forEach((n, i) => {
      const a = (2 * Math.PI * i) / Math.max(outer.length, 1) - Math.PI / 2 + 0.3;
      out.set(n.id, { x: W / 2 + 360 * Math.cos(a), y: H / 2 + 235 * Math.sin(a) });
    });
    return out;
  }, [nodes, edges]);
  const node = nodes.find((n) => n.id === selected);
  const pivotValue = node && node.id !== 'target' && /^(ip|host|cve):/.test(node.id) ? node.id.split(':').slice(1).join(':') : null;

  return (
    <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: '3fr 1fr' } }}>
      <Paper variant="outlined" className="relative overflow-hidden">
        <Box className="absolute top-2 left-2 z-10 flex items-center gap-1 rounded p-1" sx={{ backgroundColor: 'background.paper', border: 1, borderColor: 'divider' }}>
          <IconButton size="small" onClick={(): void => setZoom(Math.min(zoom + 0.2, 2.4))}>
            <ZoomInIcon fontSize="small" />
          </IconButton>
          <IconButton size="small" onClick={(): void => setZoom(Math.max(zoom - 0.2, 0.6))}>
            <ZoomOutIcon fontSize="small" />
          </IconButton>
          <IconButton size="small" onClick={(): void => setZoom(1)}>
            <ResetIcon fontSize="small" />
          </IconButton>
          <Box className="px-1 font-mono text-xs">{Math.round(zoom * 100)}%</Box>
        </Box>
        <Box className="overflow-auto" sx={{ maxHeight: 600 }}>
          <Box component="svg" viewBox={`0 0 ${W} ${H}`} sx={{ width: `${zoom * 100}%`, minWidth: 600, display: 'block', color: 'text.primary' }}>
            {edges.map((e) => {
              const a = pos.get(e.from);
              const b = pos.get(e.to);
              if (!a || !b) return null;
              const dashed = /USES_TTP|LINKED_TO/.test(e.label);
              return (
                <g key={`${e.from}-${e.to}`}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={RISK_HEX.infra} strokeOpacity={0.55} strokeWidth={1.4} strokeDasharray={dashed ? '5 4' : undefined} />
                  <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 3} textAnchor="middle" fontSize="8" fill="currentColor" opacity={0.55} fontFamily="monospace">
                    {e.label}
                  </text>
                </g>
              );
            })}
            {nodes.map((n) => {
              const p = pos.get(n.id);
              if (!p) return null;
              const big = n.id === 'target';
              const rad = big ? 30 : 20;
              return (
                <g key={n.id} onClick={(): void => setSelected(n.id)} style={{ cursor: 'pointer' }}>
                  <circle cx={p.x} cy={p.y} r={rad} fill={RISK_HEX[n.risk]} fillOpacity={0.18} stroke={RISK_HEX[n.risk]} strokeWidth={selected === n.id ? 3 : 1.5} />
                  <text x={p.x} y={p.y + 3} textAnchor="middle" fontSize={big ? 9 : 7} fill="currentColor" fontFamily="monospace">
                    {n.type.toUpperCase()}
                  </text>
                  <text x={p.x} y={p.y + rad + 12} textAnchor="middle" fontSize="10" fontWeight="600" fill="currentColor" fontFamily="monospace">
                    {n.label.length > 28 ? `${n.label.slice(0, 26)}…` : n.label}
                  </text>
                  <text x={p.x} y={p.y + rad + 23} textAnchor="middle" fontSize="8" fill="currentColor" opacity={0.6} fontFamily="monospace">
                    {n.sub.length > 32 ? `${n.sub.slice(0, 30)}…` : n.sub}
                  </text>
                </g>
              );
            })}
          </Box>
        </Box>
        <Box className="flex flex-wrap gap-3 p-2 font-mono text-[11px]" sx={{ borderTop: 1, borderColor: 'divider' }}>
          {(
            [
              ['critical', 'Critical / malware / KEV'],
              ['suspicious', 'Suspicious / TTP'],
              ['infra', 'Infrastructure / pivot'],
              ['clean', 'Clean']
            ] as const
          ).map(([k, label]) => (
            <Box key={k} className="flex items-center gap-1">
              <Box className="h-2.5 w-2.5 rounded-sm" sx={{ backgroundColor: RISK_HEX[k] }} />
              {t(label)}
            </Box>
          ))}
        </Box>
      </Paper>
      <Paper variant="outlined" className="space-y-3 p-4">
        <Label>{t('Entity inspector')}</Label>
        {node ? (
          <>
            <Paper variant="outlined" className="p-3">
              <Chip size="small" variant="outlined" color="info" label={node.type.toUpperCase()} className="font-mono" />
              <Box className="mt-2 font-mono text-sm font-semibold break-all">{node.id === 'target' ? props.r.value : node.label}</Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {node.sub}
              </Box>
            </Paper>
            <Box className="flex justify-between text-sm">
              <Box sx={{ color: 'text.secondary' }}>{t('Risk')}</Box>
              <Box className="font-mono">{node.risk.toUpperCase()}</Box>
            </Box>
            <Box className="flex justify-between text-sm">
              <Box sx={{ color: 'text.secondary' }}>{t('Links')}</Box>
              <Box className="font-mono">{edges.filter((e) => e.from === node.id || e.to === node.id).length}</Box>
            </Box>
            {pivotValue && props.onPivot ? (
              <Button variant="outlined" fullWidth onClick={(): void => props.onPivot!(pivotValue)}>
                {t('Investigate {value}', { value: pivotValue })}
              </Button>
            ) : null}
            {node.type === 'attack' ? (
              <Button fullWidth endIcon={<OpenIcon />} href={`https://attack.mitre.org/techniques/${node.label.replace('.', '/')}/`} target="_blank" rel="noreferrer">
                MITRE ATT&CK
              </Button>
            ) : null}
          </>
        ) : null}
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {t('Select an IP, hostname or CVE node to investigate it.')}
        </Box>
      </Paper>
    </Box>
  );
}

// ===== MITRE =====

const TACTICS = ['Reconnaissance', 'Resource Development', 'Initial Access', 'Execution', 'Credential Access', 'Lateral Movement', 'Command and Control', 'Impact'];

function Mitre(props: { r: IIocCheckResult }): ReactElement {
  const { t } = useI18n();
  const m = props.r.mitre;
  return (
    <Box className="space-y-3">
      <Box className="grid gap-2" sx={{ gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)', xl: 'repeat(8, 1fr)' } }}>
        {TACTICS.map((tactic) => {
          const count = m.filter((x) => x.tactic === tactic).length;
          return (
            <Paper key={tactic} variant="outlined" className="p-3" sx={{ borderColor: count ? 'primary.main' : 'divider', backgroundColor: count ? 'action.selected' : undefined }}>
              <Label>{t(tactic)}</Label>
              <Box className="font-mono text-lg font-bold">{count}</Box>
            </Paper>
          );
        })}
      </Box>
      {m.length ? (
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
          {m.map((x) => (
            <Paper key={x.id} variant="outlined" className="space-y-2 p-4">
              <Box className="flex flex-wrap items-center gap-2">
                <Chip size="small" color="info" variant="outlined" className="font-mono" label={`${x.id} · ${t(x.tactic)}`} />
                <Box className="flex-1" />
                <Box className="font-mono text-[11px]" sx={{ color: 'text.secondary' }}>
                  {x.source}
                </Box>
              </Box>
              <Box className="font-semibold">{x.name}</Box>
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {t('Why')}: {x.reason}
              </Box>
              <Box className="flex items-start gap-2 pt-2 text-sm" sx={{ borderTop: 1, borderColor: 'divider' }}>
                <Box className="flex-1">
                  <Box component="span" className="font-mono text-xs font-bold" sx={{ color: 'info.main' }}>
                    {t('DEFENSE')}:{' '}
                  </Box>
                  {t(x.defense)}
                </Box>
                <Button size="small" endIcon={<OpenIcon fontSize="small" />} href={`https://attack.mitre.org/techniques/${x.id.replace('.', '/')}/`} target="_blank" rel="noreferrer">
                  SPEC
                </Button>
              </Box>
            </Paper>
          ))}
        </Box>
      ) : (
        <Alert severity="info">{t('No ATT&CK technique could be linked to this value.')}</Alert>
      )}
    </Box>
  );
}

// ===== CVEs =====

function Cves(props: { r: IIocCheckResult; onPivot?: (value: string) => void }): ReactElement {
  const { t } = useI18n();
  if (!props.r.cves.length) return <Alert severity="info">{t('No CVE is linked to this value.')}</Alert>;
  return (
    <Box className="space-y-3">
      {props.r.cves.map((c) => (
        <Paper key={c.id} variant="outlined" className="space-y-2 p-4" sx={{ borderColor: c.kev ? RISK_HEX.critical : 'divider', backgroundColor: c.kev ? `${RISK_HEX.critical}0d` : undefined }}>
          <Box className="flex flex-wrap items-center gap-2">
            <Box className="font-mono text-lg font-bold">{c.id}</Box>
            {c.kev ? <Chip size="small" color="error" label="CISA KEV EXPLOITED" className="font-mono" /> : null}
            {c.cvss !== null ? <Chip size="small" variant="outlined" label={`CVSS ${c.cvss}${c.severity ? ` (${c.severity})` : ''}`} className="font-mono" /> : null}
            {c.epss !== null ? <Chip size="small" variant="outlined" color="info" label={`EPSS ${(c.epss * 100).toFixed(2)}%`} className="font-mono" /> : null}
            {c.pocCount ? <Chip size="small" variant="outlined" color="warning" label="PUBLIC POC" className="font-mono" /> : null}
            {c.ransomware ? <Chip size="small" color="error" variant="outlined" label="RANSOMWARE" className="font-mono" /> : null}
            <Box className="flex-1" />
            {props.onPivot && props.r.type !== 'cve' ? (
              <Button size="small" onClick={(): void => props.onPivot!(c.id)}>
                {t('Pivot')}
              </Button>
            ) : null}
            <Button size="small" endIcon={<OpenIcon fontSize="small" />} href={`https://nvd.nist.gov/vuln/detail/${c.id}`} target="_blank" rel="noreferrer">
              NVD
            </Button>
          </Box>
          {c.title ? <Box className="font-semibold" sx={{ color: c.kev ? 'error.main' : undefined }}>{c.title}</Box> : null}
          {c.description ? <Box className="text-sm">{c.description}</Box> : null}
          {c.pocs.length ? (
            <Box className="pt-2" sx={{ borderTop: 1, borderColor: 'divider' }}>
              <Label>
                {t('Public GitHub exploit PoC repositories')} ({c.pocCount})
              </Label>
              <Box className="mt-2 grid gap-2" sx={{ gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
                {c.pocs.map((p) => (
                  <Paper key={p.url} variant="outlined" className="flex items-start gap-2 p-2" component="a" href={p.url} target="_blank" rel="noreferrer" sx={{ textDecoration: 'none', color: 'inherit' }}>
                    <Box className="min-w-0 flex-1">
                      <Box className="truncate font-mono text-sm font-semibold">{p.name}</Box>
                      <Box className="truncate text-xs" sx={{ color: 'text.secondary' }}>
                        {p.description}
                      </Box>
                    </Box>
                    <Chip size="small" variant="outlined" label={`★ ${p.stars}`} className="font-mono" />
                  </Paper>
                ))}
              </Box>
            </Box>
          ) : null}
          {c.kev ? (
            <Box className="flex flex-wrap gap-4 pt-2 font-mono text-xs" sx={{ borderTop: 1, borderColor: 'divider' }}>
              <span>
                {t('Added')}: {c.kevAdded ?? '-'}
              </span>
              <Box component="span" sx={{ color: 'error.main' }}>
                {t('Due')}: {c.kevDue ?? '-'}
              </Box>
              {c.kevAction ? (
                <Box component="span" className="flex-1 font-sans" sx={{ color: 'text.secondary' }}>
                  {c.kevAction}
                </Box>
              ) : null}
            </Box>
          ) : null}
        </Paper>
      ))}
    </Box>
  );
}

// ===== Whole result =====

export default function IocResult(props: { result: IIocCheckResult; onPivot?: (value: string) => void }): ReactElement {
  const { t } = useI18n();
  const r = props.result;
  const [tab, setTab] = useState(0);
  const kev = r.cves.filter((c) => c.kev).length;
  const tabs: { label: string; icon: ReactElement }[] = [
    { label: t('Score attribution & infra'), icon: <ScoreIcon fontSize="small" /> },
    { label: `${t('Hunting & rules')} (${r.hunting.length})`, icon: <HuntIcon fontSize="small" /> },
    { label: `${t('Telemetry matrix')} (${r.run}/${r.modules.length})`, icon: <MatrixIcon fontSize="small" /> },
    { label: `${t('Link graph')} (${r.graph.nodes.length})`, icon: <GraphIcon fontSize="small" /> },
    { label: `MITRE ATT&CK (${r.mitre.length})`, icon: <MitreIcon fontSize="small" /> },
    { label: `CVE / EPSS / KEV (${r.cves.length})`, icon: <CveIcon fontSize="small" /> }
  ];

  return (
    <Box className="space-y-3">
      <Paper variant="outlined" className="grid gap-4 p-4" sx={{ gridTemplateColumns: { xs: '1fr', md: '170px 1fr' } }}>
        <ScoreRing score={r.score} verdict={r.verdict} />
        <Box className="min-w-0 space-y-3">
          <Box className="flex flex-wrap items-center gap-2">
            <Chip size="small" color="info" variant="outlined" label={r.type.toUpperCase()} className="font-mono" />
            <Box className="font-mono text-lg font-bold break-all">{r.value}</Box>
            <Box className="flex-1" />
            <Box className="font-mono text-xs" sx={{ color: 'text.secondary' }}>
              {r.mode === 'deep' ? 'DEEP + PIVOT' : 'QUICK'} · {new Date(r.checkedAt).toLocaleString('en-GB')}
            </Box>
          </Box>
          <Paper variant="outlined" className="p-3 text-sm" sx={{ backgroundColor: 'action.hover' }}>
            {r.summary}
          </Paper>
          {r.tags.length ? (
            <Box className="flex flex-wrap gap-1">
              {r.tags.map((tag) => (
                <Chip key={tag} size="small" variant="outlined" className="font-mono" label={tag} />
              ))}
            </Box>
          ) : null}
          <Box className="grid gap-2" sx={{ gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' } }}>
            <Stat label={t('Primary IP / geo')}>
              {r.primaryIp ?? '-'}
              {r.geo.country ? ` [${r.geo.country}]` : ''}
            </Stat>
            <Stat label="ASN / BGP">{r.geo.asn ?? '-'}</Stat>
            <Stat label={t('Detections')}>
              <Box component="span" sx={{ color: r.hits ? 'error.main' : 'success.main' }}>
                {r.hits} HIT
              </Box>{' '}
              / {r.run} RUN
            </Stat>
            <Stat label={t('Open ports')}>{r.ports.join(', ') || '-'}</Stat>
            <Stat label="CISA KEV / CVE">
              <Box component="span" sx={{ color: kev ? 'error.main' : undefined }}>
                {kev} KEV
              </Box>{' '}
              / {r.cves.length} CVE
            </Stat>
          </Box>
        </Box>
      </Paper>
      <Tabs value={tab} onChange={(_e, v: number): void => setTab(v)} variant="scrollable" scrollButtons="auto">
        {tabs.map((x) => (
          <Tab key={x.label} label={x.label} icon={x.icon} iconPosition="start" sx={{ minHeight: 48 }} />
        ))}
      </Tabs>
      {tab === 0 ? <Attribution r={r} /> : null}
      {tab === 1 ? <Hunting r={r} /> : null}
      {tab === 2 ? <Telemetry modules={r.modules} /> : null}
      {tab === 3 ? <LinkGraph r={r} onPivot={props.onPivot} /> : null}
      {tab === 4 ? <Mitre r={r} /> : null}
      {tab === 5 ? <Cves r={r} onPivot={props.onPivot} /> : null}
    </Box>
  );
}
