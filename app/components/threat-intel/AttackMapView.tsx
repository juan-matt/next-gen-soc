'use client';

// Attack map tab of a threat model: a likelihood x impact matrix of the
// scenarios, and for the chosen one its path through the client's network
// (drawn by the AI from the uploaded diagrams), with each step coloured by
// whether AgenticSOC's rules detect its techniques.

import {
  IAttackMap,
  IAttackMapNode,
  IThreatProfile,
  ITechniqueCoverage,
  MapNodeKind,
  MapZoneKind
} from '@/utils/threat-profile-types';
import {
  AccountBalance as ErpIcon,
  Apps as AppIcon,
  Backup as BackupIcon,
  Badge as IdentityIcon,
  BugReport as AttackerIcon,
  Business as PartnerIcon,
  Cloud as CloudIcon,
  Computer as WorkstationIcon,
  Dns as ServerIcon,
  Email as EmailIcon,
  Factory as OtIcon,
  Groups as UsersIcon,
  Hub as NetworkIcon,
  Language as WebIcon,
  PhoneAndroid as MobileIcon,
  PointOfSale as PosIcon,
  Public as ExposedIcon,
  Security as FirewallIcon,
  Storage as DatabaseIcon,
  VpnLock as VpnIcon
} from '@mui/icons-material';
import { alpha, Alert, Box, Button, Chip, Tooltip, useTheme } from '@mui/material';
import { ReactElement, useMemo, useState } from 'react';

const NODE_ICON: Record<MapNodeKind, typeof ServerIcon> = {
  attacker: AttackerIcon,
  users: UsersIcon,
  partner: PartnerIcon,
  firewall: FirewallIcon,
  vpn: VpnIcon,
  web: WebIcon,
  server: ServerIcon,
  database: DatabaseIcon,
  identity: IdentityIcon,
  workstation: WorkstationIcon,
  backup: BackupIcon,
  saas: AppIcon,
  cloud: CloudIcon,
  ot: OtIcon,
  mobile: MobileIcon,
  network: NetworkIcon,
  email: EmailIcon,
  pos: PosIcon
};
const ERP_WORDS = /\b(erp|sap|finance|billing)\b/i;

const ZONE_COLUMN: Record<MapZoneKind, number> = { outside: 0, internet: 1, cloud: 1, edge: 2, dmz: 2, internal: 3, site: 3, ot: 3 };
const ZONE_COLOR: Record<MapZoneKind, string> = {
  outside: '#8b8d98',
  internet: '#8b8d98',
  cloud: '#257de0',
  edge: '#14b8a6',
  dmz: '#6a4ce2',
  internal: '#14b8a6',
  site: '#257de0',
  ot: '#f2a600'
};

type Detect = 'covered' | 'partial' | 'not' | 'unknown';
const DETECT_COLOR: Record<Detect, string> = { covered: '#12a150', partial: '#f5a524', not: '#e5484d', unknown: '#8b8d98' };
const DETECT_LABEL: Record<Detect, string> = { covered: 'Detected', partial: 'Partly detected', not: 'Not detected', unknown: 'Not assessed' };

// Layout sizes.
const NODE_W = 196;
const NODE_H = 46;
const PAD = 10;
const HEAD = 26;
const GAP_Y = 8;
const COL_GAP = 84;
const ZONE_GAP = 16;

interface IBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const layout = (map: IAttackMap, zoneIds: Set<string>) => {
  const zones = map.zones.filter((z) => zoneIds.has(z.id));
  const nodesByZone = new Map<string, IAttackMapNode[]>();
  for (const n of map.nodes) if (zoneIds.has(n.zone)) nodesByZone.set(n.zone, [...(nodesByZone.get(n.zone) ?? []), n]);
  const cols: (typeof zones)[] = [[], [], [], []];
  for (const z of zones) cols[ZONE_COLUMN[z.kind] ?? 3].push(z);
  const perRow = (zoneKind: MapZoneKind, count: number): number => (ZONE_COLUMN[zoneKind] === 3 && count > 2 ? 2 : 1);
  const zoneBox = new Map<string, IBox>();
  const nodeBox = new Map<string, IBox>();
  const colX: number[] = [];
  const colW: number[] = [];
  let x = 0;
  let height = 0;
  cols.forEach((list, c) => {
    if (!list.length) {
      colX[c] = x;
      colW[c] = 0;
      return;
    }
    const width = Math.max(...list.map((z) => perRow(z.kind, nodesByZone.get(z.id)?.length ?? 0))) * (NODE_W + PAD) + PAD;
    let y = 0;
    for (const z of list) {
      const nodes = nodesByZone.get(z.id) ?? [];
      const per = perRow(z.kind, nodes.length);
      const rows = Math.ceil(nodes.length / per);
      const h = HEAD + rows * (NODE_H + GAP_Y) - GAP_Y + PAD;
      zoneBox.set(z.id, { x, y, w: width, h });
      nodes.forEach((n, i) => {
        nodeBox.set(n.id, { x: x + PAD + (i % per) * (NODE_W + PAD), y: y + HEAD + Math.floor(i / per) * (NODE_H + GAP_Y), w: NODE_W, h: NODE_H });
      });
      y += h + ZONE_GAP;
    }
    height = Math.max(height, y - ZONE_GAP);
    colX[c] = x;
    colW[c] = width;
    x += width + COL_GAP;
  });
  const column = (nodeId: string): number => {
    const n = map.nodes.find((x) => x.id === nodeId);
    const z = n ? map.zones.find((zz) => zz.id === n.zone) : null;
    return z ? ZONE_COLUMN[z.kind] ?? 3 : 0;
  };
  return { zones, nodesByZone, zoneBox, nodeBox, colX, colW, width: Math.max(x - COL_GAP, 200), height: Math.max(height, 100), column };
};

// Orthogonal route between two nodes; lane spreads parallel edges apart.
const route = (a: IBox, b: IBox, ca: number, cb: number, lo: ReturnType<typeof layout>, lane: number): { d: string; mid: { x: number; y: number } } => {
  const ay = a.y + a.h / 2;
  const by = b.y + b.h / 2;
  if (cb > ca || (cb === ca && b.x > a.x + a.w)) {
    const sx = a.x + a.w;
    const tx = b.x;
    const mx = cb > ca ? lo.colX[ca] + lo.colW[ca] + 14 + (lane % 6) * 9 : (sx + tx) / 2;
    return { d: `M${sx},${ay} H${mx} V${by} H${tx}`, mid: { x: mx, y: (ay + by) / 2 } };
  }
  if (cb < ca || (cb === ca && b.x + b.w < a.x)) {
    const sx = a.x;
    const tx = b.x + b.w;
    const mx = cb < ca ? lo.colX[ca] - 14 - (lane % 6) * 9 : (sx + tx) / 2;
    return { d: `M${sx},${ay} H${mx} V${by} H${tx}`, mid: { x: mx, y: (ay + by) / 2 } };
  }
  // Same column, stacked: out of the right side and back in.
  const ox = Math.max(a.x + a.w, b.x + b.w) + 14 + (lane % 6) * 9;
  return { d: `M${a.x + a.w},${ay} H${ox} V${by} H${b.x + b.w}`, mid: { x: ox, y: (ay + by) / 2 } };
};

const coverageOf = (techniques: ITechniqueCoverage[], id: string): ITechniqueCoverage | undefined =>
  techniques.find((t) => t.id === id) ?? techniques.find((t) => t.id === id.split('.')[0]);

const worst = (list: Detect[]): Detect =>
  list.includes('not') ? 'not' : list.includes('partial') ? 'partial' : list.includes('covered') ? 'covered' : 'unknown';

export default function AttackMapView(props: { profile: IThreatProfile }): ReactElement {
  const theme = useTheme();
  const p = props.profile;
  const map = p.attackMap;
  const scenarios = p.scenarios.items;
  const withPath = useMemo(() => new Set(map?.paths.map((x) => x.scenarioId) ?? []), [map]);
  const firstPath = scenarios.find((s) => withPath.has(s.id) && s.rating === 'critical')?.id ?? map?.paths[0]?.scenarioId ?? '';
  const [selected, setSelected] = useState<string>(firstPath);
  const [whole, setWhole] = useState(false);

  const path = map?.paths.find((x) => x.scenarioId === selected) ?? null;
  const scenario = scenarios.find((s) => s.id === selected) ?? null;

  const view = useMemo(() => {
    if (!map) return null;
    const pathNodes = new Set(path ? path.steps.flatMap((s) => [s.from, s.to]) : []);
    const crown = new Set(scenario?.crownJewels ?? []);
    const zoneIds = new Set(
      whole || !path ? map.zones.map((z) => z.id) : map.nodes.filter((n) => pathNodes.has(n.id) || n.crownJewels.some((c) => crown.has(c))).map((n) => n.zone)
    );
    return { lo: layout(map, zoneIds), pathNodes, crown };
  }, [map, path, scenario, whole]);

  if (!map || !view) {
    return (
      <Alert severity="info">
        {p.attackMapNote ?? 'No attack map yet. Refine the threat model with an architecture or network diagram to get one.'}
      </Alert>
    );
  }
  const { lo, pathNodes, crown } = view;
  const techniques = p.coverage.techniques;
  const stepDetect = (ids: string[]): Detect => worst(ids.map((id) => (coverageOf(techniques, id)?.status as Detect | undefined) ?? 'unknown'));
  const nodeName = (id: string): string => map.nodes.find((n) => n.id === id)?.name ?? id;
  const start = path?.steps[0]?.from;
  const muted = alpha(theme.palette.text.primary, 0.35);
  const red = theme.palette.error.main;

  const cell = (impact: 'H' | 'M' | 'L', likelihood: 'L' | 'M' | 'H'): ReactElement => {
    const score = ({ H: 2, M: 1, L: 0 } as const)[impact] + ({ H: 2, M: 1, L: 0 } as const)[likelihood];
    const tint = [0.03, 0.06, 0.12, 0.2, 0.3][score];
    const items = scenarios.filter((s) => s.impact === impact && s.likelihood === likelihood);
    return (
      <Box
        key={`${impact}${likelihood}`}
        className="flex min-h-[46px] flex-wrap content-start gap-1 rounded-lg p-1.5"
        sx={{ bgcolor: alpha(red, tint), border: 1, borderColor: alpha(red, tint + 0.08) }}
      >
        {items.map((s) => (
          <Tooltip key={s.id} title={withPath.has(s.id) ? s.scenario : `${s.scenario} (no path on the map)`}>
            <Chip
              size="small"
              label={s.id}
              clickable={withPath.has(s.id)}
              onClick={withPath.has(s.id) ? (): void => setSelected(s.id) : undefined}
              variant={selected === s.id ? 'filled' : 'outlined'}
              color={selected === s.id ? 'error' : 'default'}
              sx={{ fontWeight: 700, opacity: withPath.has(s.id) ? 1 : 0.5, bgcolor: selected === s.id ? undefined : 'background.paper' }}
            />
          </Tooltip>
        ))}
      </Box>
    );
  };

  // Path edges, numbered; self-steps get their number on the node.
  const lanes = new Map<number, number>();
  const pathEdges = (path?.steps ?? []).map((s, i) => {
    const a = lo.nodeBox.get(s.from);
    const b = lo.nodeBox.get(s.to);
    if (!a || !b) return null;
    if (s.from === s.to) return { i, self: true, mid: { x: a.x + a.w - 4, y: a.y + 2 }, d: '', detect: stepDetect(s.techniques) };
    const ca = lo.column(s.from);
    const lane = lanes.get(ca) ?? 0;
    lanes.set(ca, lane + 1);
    return { i, self: false, ...route(a, b, ca, lo.column(s.to), lo, lane), detect: stepDetect(s.techniques) };
  });
  const background = map.links
    .map((l, i) => {
      const a = lo.nodeBox.get(l.from);
      const b = lo.nodeBox.get(l.to);
      if (!a || !b) return null;
      return { key: i, ...route(a, b, lo.column(l.from), lo.column(l.to), lo, 6 + (i % 4)) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const M = 16;

  return (
    <Box className="space-y-4">
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        How each scenario could move through the client&apos;s network, drawn by the AI from its diagram. Each step shows whether the rules switched on for the client detect it.
      </Box>

      <Box className="grid gap-1.5" sx={{ gridTemplateColumns: '92px repeat(3, minmax(0, 1fr))', maxWidth: 760 }}>
        <Box />
        {['Low likelihood', 'Medium likelihood', 'High likelihood'].map((x) => (
          <Box key={x} className="text-center text-xs" sx={{ color: 'text.secondary' }}>
            {x}
          </Box>
        ))}
        {(['H', 'M', 'L'] as const).map((impact) => (
          <Box key={impact} className="contents">
            <Box className="flex items-center text-xs" sx={{ color: 'text.secondary' }}>
              {{ H: 'High impact', M: 'Medium impact', L: 'Low impact' }[impact]}
            </Box>
            {(['L', 'M', 'H'] as const).map((likelihood) => cell(impact, likelihood))}
          </Box>
        ))}
      </Box>
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        Likelihood across, impact down. Press a scenario to see its path.
      </Box>

      {scenario ? (
        <Box className="space-y-2">
          <Box className="font-semibold">
            {scenario.id}: {scenario.scenario}
          </Box>
          <Box className="flex flex-wrap items-center gap-2">
            {scenario.crownJewels.map((c) => (
              <Chip key={c} size="small" variant="outlined" label={`${c} ${p.crownJewels.items.find((x) => x.id === c)?.asset ?? ''}`} />
            ))}
            <Box className="flex-1" />
            <Button size="small" variant="outlined" onClick={(): void => setWhole(!whole)} sx={{ textTransform: 'none' }}>
              {whole ? 'Show only this path' : 'Show the whole environment'}
            </Button>
          </Box>
        </Box>
      ) : null}

      <Box className="flex flex-wrap gap-x-4 gap-y-1 text-xs" sx={{ color: 'text.secondary' }}>
        {(['covered', 'partial', 'not'] as Detect[]).map((d) => (
          <Box key={d} className="flex items-center gap-1">
            <Box className="h-3 w-3 rounded-full" sx={{ bgcolor: DETECT_COLOR[d] }} />
            Step {DETECT_LABEL[d].toLowerCase()}
          </Box>
        ))}
        <Box className="flex items-center gap-1">
          <ExposedIcon sx={{ fontSize: 14 }} /> Reachable from the internet
        </Box>
        <Box className="flex items-center gap-1">
          <Box className="rounded px-1 text-[10px] font-bold" sx={{ border: 1, borderColor: 'warning.main', color: 'warning.main' }}>
            NO LOGS
          </Box>
          Sends no logs to the SOC
        </Box>
      </Box>

      <Box className="overflow-x-auto rounded-xl p-3" sx={{ border: 1, borderColor: 'divider', bgcolor: alpha(theme.palette.text.primary, 0.02) }}>
        <svg width={lo.width + M * 2 + 60} height={lo.height + M * 2} style={{ display: 'block' }}>
          <g transform={`translate(${M},${M})`}>
            {lo.zones.map((z) => {
              const b = lo.zoneBox.get(z.id)!;
              const c = ZONE_COLOR[z.kind];
              return (
                <g key={z.id}>
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill={alpha(c, 0.06)} stroke={alpha(c, 0.5)} strokeDasharray={z.kind === 'outside' || z.kind === 'internet' ? '5 4' : undefined} />
                  <text x={b.x + 10} y={b.y + 17} fontSize={12} fontWeight={600} fill={theme.palette.text.secondary}>
                    {z.name.length > 34 ? `${z.name.slice(0, 33)}…` : z.name}
                  </text>
                </g>
              );
            })}
            {background.map((e) => (
              <path key={e.key} d={e.d} fill="none" stroke={alpha(theme.palette.text.primary, path ? 0.12 : 0.3)} strokeDasharray="4 4" />
            ))}
            {pathEdges.map((e) =>
              e && !e.self ? <path key={`p${e.i}`} d={e.d} fill="none" stroke={red} strokeWidth={2.5} /> : null
            )}
            {map.nodes
              .filter((n) => lo.nodeBox.has(n.id))
              .map((n) => {
                const b = lo.nodeBox.get(n.id)!;
                const inPath = pathNodes.has(n.id);
                const target = !!path && n.crownJewels.some((c) => crown.has(c));
                const dim = !!path && !inPath && !target;
                const Icon = n.kind === 'server' && ERP_WORDS.test(n.name) ? ErpIcon : NODE_ICON[n.kind] ?? ServerIcon;
                return (
                  <foreignObject key={n.id} x={b.x} y={b.y} width={b.w} height={b.h} style={{ overflow: 'visible' }}>
                    <Tooltip title={`${n.name} · ${n.detail}${n.crownJewels.length ? ` · holds ${n.crownJewels.join(', ')}` : ''}${n.logsToSoc === 'no' ? ' · sends no logs to the SOC' : ''}`}>
                      <Box
                        className="relative flex h-full items-center gap-2 rounded-lg px-2"
                        sx={{
                          bgcolor: 'background.paper',
                          border: inPath || target ? 2 : 1,
                          borderColor: inPath || target ? red : 'divider',
                          borderStyle: n.logsToSoc === 'no' && !(inPath || target) ? 'dashed' : 'solid',
                          opacity: dim ? 0.5 : 1,
                          boxShadow: inPath ? `0 0 0 3px ${alpha(red, 0.15)}` : undefined
                        }}
                      >
                        <Icon sx={{ fontSize: 20, color: inPath ? red : muted }} />
                        <Box className="min-w-0 flex-1 leading-tight">
                          <Box className="truncate text-[12px] font-semibold">{n.name}</Box>
                          <Box className="truncate text-[11px]" sx={{ color: 'text.secondary' }}>
                            {n.detail}
                          </Box>
                        </Box>
                        <Box className="flex flex-col items-end gap-0.5">
                          {n.exposed ? <ExposedIcon sx={{ fontSize: 13, color: muted }} /> : null}
                          {n.logsToSoc === 'no' ? (
                            <Box className="rounded px-0.5 text-[8px] font-bold leading-tight" sx={{ border: 1, borderColor: 'warning.main', color: 'warning.main' }}>
                              NO LOGS
                            </Box>
                          ) : null}
                        </Box>
                        {n.id === start ? (
                          <Box className="absolute -top-2.5 right-2 rounded px-1.5 text-[10px] font-bold text-white" sx={{ bgcolor: red }}>
                            Start
                          </Box>
                        ) : target ? (
                          <Box className="absolute -top-2.5 right-2 rounded px-1.5 text-[10px] font-bold text-white" sx={{ bgcolor: red }}>
                            Target
                          </Box>
                        ) : null}
                      </Box>
                    </Tooltip>
                  </foreignObject>
                );
              })}
            {pathEdges.map((e) =>
              e ? (
                <g key={`n${e.i}`}>
                  <circle cx={e.mid.x} cy={e.mid.y} r={11} fill={DETECT_COLOR[e.detect]} stroke={theme.palette.background.paper} strokeWidth={2} />
                  <text x={e.mid.x} y={e.mid.y + 4} fontSize={11} fontWeight={700} textAnchor="middle" fill="#ffffff">
                    {e.i + 1}
                  </text>
                </g>
              ) : null
            )}
          </g>
        </svg>
      </Box>

      {path ? (
        <Box component="ol" className="space-y-2">
          {path.steps.map((s, i) => {
            const d = stepDetect(s.techniques);
            return (
              <Box component="li" key={i} className="flex gap-3">
                <Box className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" sx={{ bgcolor: DETECT_COLOR[d] }}>
                  {i + 1}
                </Box>
                <Box className="min-w-0 flex-1">
                  <Box className="text-sm">
                    <b>{s.from === s.to ? `On ${nodeName(s.from)}` : `${nodeName(s.from)} → ${nodeName(s.to)}`}</b>: {s.action}
                  </Box>
                  <Box className="mt-1 flex flex-wrap items-center gap-1">
                    {s.techniques.map((t) => {
                      const c = coverageOf(techniques, t);
                      const status = (c?.status as Detect | undefined) ?? 'unknown';
                      return (
                        <Tooltip
                          key={t}
                          title={`${c?.name ?? t}: ${DETECT_LABEL[status]}${c?.rules.length ? ` by ${c.rules.join(', ')}` : ''}${c && status !== 'covered' ? `. ${c.action}` : ''}`}
                        >
                          <Chip
                            size="small"
                            variant="outlined"
                            label={t}
                            sx={{ height: 22, fontSize: 12, borderColor: DETECT_COLOR[status], color: DETECT_COLOR[status], fontWeight: 600 }}
                          />
                        </Tooltip>
                      );
                    })}
                    <Box className="text-xs" sx={{ color: DETECT_COLOR[d] }}>
                      {DETECT_LABEL[d]}
                    </Box>
                  </Box>
                </Box>
              </Box>
            );
          })}
        </Box>
      ) : null}

      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        Drawn from {map.diagram || 'the uploaded diagrams'}. {map.note}
      </Box>
    </Box>
  );
}
