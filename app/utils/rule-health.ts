// SOC Metrics > Rule health: SecOps detections per rule, read-only.
//
// Sync (soc-sync.ts, job "rules", off by default): for every client with a
// Chronicle service account key (Manage > Customer)
//   - the rule catalog with GET only: custom rules + their deployments, and the
//     curated rule sets, their deployments and curated rules;
//   - detections per rule and WIB day with a dashboard query on rule
//     detections (dashboardQueries:execute, on the read-only allow list).
// Nothing here writes to SecOps. The dashboard reads only the stored rows.

import { AxiosInstance } from 'axios';
import { num, StatsRow } from '@/utils/log-health-core';
import { chronicleRest, dashboardStats, getChronicleSource, LogSource } from '@/utils/log-health';
import prisma from '@/utils/prisma';
import { IMetricsQuery } from '@/utils/soc-metrics';

const WIB_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
const FIRST_DAYS = 30;
const RECENT_DAYS = 2;
const KEEP_DAYS = 400;

export const wibDay = (at: Date): string => new Date(at.getTime() + WIB_MS).toISOString().slice(0, 10);
const dayStart = (day: string): Date => new Date(`${day}T00:00:00+07:00`);

// ===================== Detections (dashboard query) =====================

// Tried in order: the first that SecOps accepts is used for the client. The
// richer ones add the curated rule set, severity, risk score, alert state and
// log types; the last needs only the rule id and name.
export const DETECTION_QUERIES: { level: 'full' | 'mid' | 'basic'; query: string }[] = [
  {
    level: 'full',
    query: `$rule_id = detection.detection.rule_id
$rule_name = detection.detection.rule_name
$rule_set = detection.detection.rule_set_display_name
$severity = detection.detection.severity
match:
  $rule_id, $rule_name, $rule_set, $severity
outcome:
  $detections = count(detection.detection.rule_id)
  $alerts = sum(if(detection.detection.alert_state = "ALERTING", 1, 0))
  $risk = max(detection.detection.risk_score)
  $log_types = array_distinct(detection.collection_elements.references.event.metadata.log_type)`
  },
  {
    level: 'mid',
    query: `$rule_id = detection.detection.rule_id
$rule_name = detection.detection.rule_name
$rule_set = detection.detection.rule_set_display_name
$severity = detection.detection.severity
match:
  $rule_id, $rule_name, $rule_set, $severity
outcome:
  $detections = count(detection.detection.rule_id)
  $alerts = sum(if(detection.detection.alert_state = "ALERTING", 1, 0))
  $risk = max(detection.detection.risk_score)`
  },
  {
    level: 'basic',
    query: `$rule_id = detection.detection.rule_id
$rule_name = detection.detection.rule_name
match:
  $rule_id, $rule_name
outcome:
  $detections = count(detection.detection.rule_id)`
  }
];

export interface IDetectionRow {
  ruleId: string;
  ruleName: string;
  ruleSet: string;
  severity: string;
  riskScore: number | null;
  logTypes: string;
  detections: number;
  alerts: number;
}

export const normSeverity = (raw: unknown): string => {
  const v = String(raw ?? '')
    .trim()
    .replace(/^severity_/i, '')
    .toLowerCase();
  if (!v || v === 'unspecified' || v === 'null') return '';
  if (/^info/.test(v)) return 'Informational';
  return v.charAt(0).toUpperCase() + v.slice(1);
};

const cleanList = (raw: unknown, max = 500): string =>
  [
    ...new Set(
      String(raw ?? '')
        .split(/[,\n]/)
        .map((x) => x.trim().replace(/^"|"$/g, ''))
        .filter((x) => x && x !== 'null')
    )
  ]
    .join(', ')
    .slice(0, max);

export const toDetectionRows = (rows: StatsRow[]): IDetectionRow[] => {
  const out = new Map<string, IDetectionRow>();
  for (const row of rows) {
    const ruleId = String(row.rule_id ?? '').trim();
    const detections = num(row.detections);
    if (!ruleId || !detections) continue;
    const risk = row.risk === null || row.risk === undefined || row.risk === '' ? null : num(row.risk);
    const item = out.get(ruleId) ?? {
      ruleId: ruleId.slice(0, 100),
      ruleName: String(row.rule_name ?? '').slice(0, 300),
      ruleSet: String(row.rule_set ?? '').slice(0, 200),
      severity: normSeverity(row.severity),
      riskScore: null,
      logTypes: '',
      detections: 0,
      alerts: 0
    };
    item.detections += detections;
    item.alerts += num(row.alerts);
    if (risk !== null) item.riskScore = Math.max(item.riskScore ?? 0, Math.round(risk));
    item.logTypes = cleanList([item.logTypes, row.log_types].filter(Boolean).join(','));
    out.set(ruleId, item);
  }
  return [...out.values()];
};

// ===================== Rule catalog (GET only) =====================

export interface ICatalogRule {
  ruleId: string;
  kind: 'custom' | 'curated';
  name: string;
  ruleSet: string;
  logTypes: string;
  severity: string;
  riskScore: number | null;
  tactics: string;
  active: boolean;
  alerting: boolean;
}

const idOf = (name: unknown): string => String(name ?? '').split('/').filter(Boolean).pop() ?? '';

const listAll = async (client: AxiosInstance, url: string, key: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>[]> => {
  const items: Record<string, unknown>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 50; page++) {
    const { data } = await client.get(url, { params: { pageSize: 1000, ...params, ...(pageToken ? { pageToken } : {}) }, timeout: 120_000 });
    const obj = (data ?? {}) as Record<string, unknown>;
    items.push(...((obj[key] as Record<string, unknown>[] | undefined) ?? []));
    pageToken = typeof obj.nextPageToken === 'string' && obj.nextPageToken ? obj.nextPageToken : undefined;
    if (!pageToken) break;
  }
  return items;
};

// YARA-L text of a custom rule: meta severity / risk score / tactic, the
// $risk_score outcome and the metadata.log_type values it filters on.
export const parseRuleText = (text: string): { severity: string; riskScore: number | null; logTypes: string; tactics: string } => {
  const meta = (key: RegExp): string | null => {
    const m = new RegExp(`^\\s*(?:${key.source})\\s*=\\s*"([^"]*)"`, 'im').exec(text);
    return m ? m[1].trim() : null;
  };
  const risk = /\$risk_score\s*=\s*(?:max\s*\(\s*)?(\d{1,3})/i.exec(text)?.[1] ?? meta(/risk_score|riskscore/);
  const logTypes = [...text.matchAll(/metadata\.log_type\s*=\s*"([A-Za-z0-9_]+)"/g)].map((m) => m[1]);
  const metaLogType = meta(/log_type|data_source/);
  return {
    severity: normSeverity(meta(/severity|priority/)),
    riskScore: risk !== null && risk !== undefined && /^\d+$/.test(String(risk)) ? Number(risk) : null,
    logTypes: cleanList([...logTypes, metaLogType ?? ''].join(',')),
    tactics: cleanList(meta(/mitre_attack_tactic|mitre_tactic|tactic/) ?? '')
  };
};

const tacticsOf = (obj: Record<string, unknown>): string => {
  const found: string[] = [];
  const visit = (value: unknown, key: string, depth: number): void => {
    if (depth > 3 || value === null || value === undefined) return;
    if (typeof value === 'string' && /tactic/i.test(key)) found.push(value);
    else if (Array.isArray(value)) value.forEach((v) => visit(v, key, depth + 1));
    else if (typeof value === 'object') for (const [k, v] of Object.entries(value as Record<string, unknown>)) visit(v, /tactic/i.test(k) ? k : key, depth + 1);
  };
  visit(obj, '', 0);
  return cleanList(found.join(','));
};

// AgenticSOC use cases linked to the client's SecOps rules (Sync GSO / import):
// category = the custom "rule set", plus severity, risk score and tactics.
const agenticLinks = async (customerId: string) => {
  const rows = await prisma.detailRules.findMany({
    where: { customerId, deletedAt: null, chronicleResourceName: { not: null } },
    select: {
      chronicleResourceName: true,
      rule: {
        select: {
          useCase: {
            select: {
              name: true,
              severity: true,
              riskScore: true,
              useCaseCategories: { select: { name: true } },
              techniques: { select: { tactics: { select: { name: true } }, parentTechnique: { select: { tactics: { select: { name: true } } } } } }
            }
          }
        }
      }
    }
  });
  const map = new Map<string, { category: string; severity: string; riskScore: number | null; tactics: string }>();
  for (const r of rows) {
    const uc = r.rule.useCase;
    const tactics = uc.techniques.flatMap((t) => [...t.tactics, ...(t.parentTechnique?.tactics ?? [])].map((x) => x.name));
    map.set(idOf(r.chronicleResourceName), {
      category: uc.useCaseCategories.map((c) => c.name).join(', ') || uc.name,
      severity: normSeverity(uc.severity),
      riskScore: Number.isFinite(uc.riskScore) ? uc.riskScore : null,
      tactics: cleanList(tactics.join(','))
    });
  }
  return map;
};

export const fetchCatalog = async (source: LogSource, customerId: string): Promise<{ rules: ICatalogRule[]; problems: string[] }> => {
  const { client, parent } = await chronicleRest(source);
  const base = `/v1alpha/${parent}`;
  const problems: string[] = [];
  const rules: ICatalogRule[] = [];
  const links = await agenticLinks(customerId);

  // Custom rules and whether each one is live / alerting.
  try {
    const custom = await listAll(client, `${base}/rules`, 'rules', { view: 'FULL' });
    const deployments = new Map<string, Record<string, unknown>>();
    try {
      for (const d of await listAll(client, `${base}/rules/-/deployments`, 'ruleDeployments')) {
        deployments.set(String(d.name ?? '').replace(/\/deployment$/, '').split('/').pop() ?? '', d);
      }
    } catch (error) {
      problems.push(`rule deployments: ${error instanceof Error ? error.message : String(error)}`);
    }
    for (const r of custom) {
      const ruleId = idOf(r.name);
      if (!ruleId) continue;
      const dep = deployments.get(ruleId);
      if (dep?.archived) continue;
      const parsed = parseRuleText(String(r.text ?? ''));
      const link = links.get(ruleId);
      const sev = (r.severity as { displayName?: string } | undefined)?.displayName;
      rules.push({
        ruleId,
        kind: 'custom',
        name: String(r.displayName ?? ruleId).slice(0, 300),
        ruleSet: (link?.category ?? '').slice(0, 200),
        logTypes: parsed.logTypes,
        severity: normSeverity(sev) || parsed.severity || link?.severity || '',
        riskScore: parsed.riskScore ?? link?.riskScore ?? null,
        tactics: cleanList([parsed.tactics, link?.tactics ?? ''].join(',')),
        active: dep ? !!dep.enabled : false,
        alerting: dep ? !!dep.alerting : false
      });
    }
  } catch (error) {
    problems.push(`custom rules: ${error instanceof Error ? error.message : String(error)}`);
  }

  // Curated rule sets that are on, and the curated rules in them.
  try {
    const sets = new Map<string, string>();
    for (const s of await listAll(client, `${base}/curatedRuleSetCategories/-/curatedRuleSets`, 'curatedRuleSets')) {
      sets.set(idOf(s.name), String(s.displayName ?? idOf(s.name)));
    }
    const enabled = new Map<string, { alerting: boolean }>();
    for (const d of await listAll(client, `${base}/curatedRuleSetCategories/-/curatedRuleSets/-/curatedRuleSetDeployments`, 'curatedRuleSetDeployments')) {
      if (!d.enabled) continue;
      const setId = String(d.name ?? '').match(/curatedRuleSets\/([^/]+)/)?.[1] ?? '';
      if (setId) enabled.set(setId, { alerting: !!d.alerting || !!enabled.get(setId)?.alerting });
    }
    let unlinked = 0;
    for (const r of await listAll(client, `${base}/curatedRules`, 'curatedRules')) {
      const ruleId = idOf(r.name);
      const setRefs = [r.curatedRuleSet, r.ruleSet, ...((r.curatedRuleSets as unknown[]) ?? [])].filter(Boolean).map(idOf);
      if (!ruleId) continue;
      if (!setRefs.length) {
        unlinked++;
        continue;
      }
      const setId = setRefs.find((id) => enabled.has(id)) ?? setRefs[0];
      if (!enabled.has(setId)) continue;
      rules.push({
        ruleId,
        kind: 'curated',
        name: String(r.displayName ?? ruleId).slice(0, 300),
        ruleSet: (sets.get(setId) ?? setId).slice(0, 200),
        logTypes: cleanList(r.logTypes ?? ''),
        severity: normSeverity((r.severity as { displayName?: string } | undefined)?.displayName),
        riskScore: null,
        tactics: tacticsOf(r),
        active: true,
        alerting: !!enabled.get(setId)?.alerting
      });
    }
    if (unlinked) problems.push(`${unlinked} curated rule(s) without a rule set in the answer: curated rules are counted only when they fire.`);
  } catch (error) {
    problems.push(`curated rules: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { rules, problems };
};

// ===================== Sync =====================

export const syncRuleHealth = async (): Promise<{ count: number; message: string }> => {
  const keys = await prisma.chronicles.findMany({
    select: { customerId: true },
    where: { deletedAt: null, serviceAccount: { not: null }, customer: { deletedAt: null } }
  });
  const customerIds = [...new Set(keys.map((k) => k.customerId).filter((v): v is string => !!v))];
  if (!customerIds.length) throw new Error('No client has a Chronicle service account key (Manage > Customer).');
  const now = new Date();
  const problems: string[] = [];
  let clients = 0;
  let detectionRows = 0;
  let catalogRules = 0;
  const levels: string[] = [];
  for (const customerId of customerIds) {
    const name = (await prisma.customers.findFirst({ select: { name: true }, where: { id: customerId } }))?.name ?? customerId;
    try {
      const source = await getChronicleSource(customerId);

      const catalog = await fetchCatalog(source, customerId);
      problems.push(...catalog.problems.map((p) => `${name}: ${p}`));
      if (catalog.rules.length) {
        const seen = catalog.rules.map((r) => r.ruleId);
        await prisma.socRuleCatalog.deleteMany({ where: { customerId, ruleId: { notIn: seen } } });
        for (const r of catalog.rules) {
          await prisma.socRuleCatalog.upsert({
            where: { customerId_ruleId: { customerId, ruleId: r.ruleId } },
            update: { ...r },
            create: { customerId, ...r }
          });
        }
        catalogRules += catalog.rules.length;
      }

      const known = await prisma.socRuleDetections.count({ where: { customerId } });
      const today = wibDay(now);
      const days: string[] = [];
      for (let i = (known ? RECENT_DAYS : FIRST_DAYS) - 1; i >= 0; i--) days.push(wibDay(new Date(dayStart(today).getTime() - i * DAY_MS)));
      let level = -1;
      for (const day of days) {
        const start = dayStart(day);
        const end = new Date(Math.min(start.getTime() + DAY_MS, now.getTime()));
        let rows: IDetectionRow[] | null = null;
        let lastError = '';
        for (let i = Math.max(level, 0); i < DETECTION_QUERIES.length; i++) {
          try {
            rows = toDetectionRows(await dashboardStats(source, DETECTION_QUERIES[i].query, start, end));
            level = i;
            break;
          } catch (error) {
            lastError = error instanceof Error ? error.message : String(error);
            if (/permission denied/.test(lastError)) break;
          }
        }
        if (!rows) throw new Error(`detections query failed: ${lastError}`);
        await prisma.$transaction([
          prisma.socRuleDetections.deleteMany({ where: { customerId, day } }),
          prisma.socRuleDetections.createMany({ data: rows.map((r) => ({ customerId, day, ...r })) })
        ]);
        detectionRows += rows.length;
      }
      if (level >= 0) levels.push(`${name}: ${DETECTION_QUERIES[level].level}`);
      clients++;
    } catch (error) {
      problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const keepFrom = wibDay(new Date(now.getTime() - KEEP_DAYS * DAY_MS));
  await prisma.socRuleDetections.deleteMany({ where: { day: { lt: keepFrom } } });
  if (!clients && problems.length) throw new Error(problems.join(' ').slice(0, 500));
  return {
    count: clients,
    message: `${catalogRules} rule(s) in the catalog and ${detectionRows} rule-day row(s) read from ${clients} of ${customerIds.length} client(s) (query: ${levels.join(', ') || 'none'}).${problems.length ? ` Notes: ${problems.join(' ').slice(0, 300)}` : ''}`
  };
};

// ===================== Dashboard =====================

const UNLINKED_SET = 'Not linked to a use case';
const NO_TACTIC = 'No tactic';

export const getRuleHealth = async (query: IMetricsQuery) => {
  const fromDay = wibDay(query.from);
  const toDay = wibDay(new Date(query.to.getTime() - 1));
  const byCustomer = query.customerId ? { customerId: query.customerId } : {};
  const [detections, catalog, incidents] = await Promise.all([
    prisma.socRuleDetections.findMany({ where: { day: { gte: fromDay, lte: toDay }, ...byCustomer }, take: 200_000 }),
    prisma.socRuleCatalog.findMany({ where: { ...byCustomer } }),
    prisma.socIncidents.groupBy({
      by: ['verdict'],
      where: { deletedAt: null, detectedAt: { gte: query.from, lt: query.to }, ...byCustomer },
      _count: { _all: true }
    })
  ]);

  interface IRule {
    customerId: string;
    ruleId: string;
    kind: 'custom' | 'curated';
    name: string;
    ruleSet: string;
    logTypes: string;
    severity: string;
    riskScore: number | null;
    tactics: string;
    active: boolean;
    inCatalog: boolean;
    detections: number;
    alerts: number;
  }
  const rules = new Map<string, IRule>();
  const kindOf = (ruleId: string, ruleSet: string): 'custom' | 'curated' => (ruleId.startsWith('ru_') ? 'custom' : ruleId.startsWith('ur_') || ruleSet ? 'curated' : 'custom');
  for (const c of catalog) {
    rules.set(`${c.customerId}|${c.ruleId}`, {
      customerId: c.customerId,
      ruleId: c.ruleId,
      kind: c.kind === 'curated' ? 'curated' : 'custom',
      name: c.name,
      ruleSet: c.ruleSet,
      logTypes: c.logTypes,
      severity: c.severity,
      riskScore: c.riskScore,
      tactics: c.tactics,
      active: c.active,
      inCatalog: true,
      detections: 0,
      alerts: 0
    });
  }
  let alertsKnown = false;
  for (const d of detections) {
    const key = `${d.customerId}|${d.ruleId}`;
    const rule = rules.get(key) ?? {
      customerId: d.customerId,
      ruleId: d.ruleId,
      kind: kindOf(d.ruleId, d.ruleSet),
      name: d.ruleName || d.ruleId,
      ruleSet: d.ruleSet,
      logTypes: '',
      severity: '',
      riskScore: null,
      tactics: '',
      active: true,
      inCatalog: false,
      detections: 0,
      alerts: 0
    };
    rule.detections += d.detections;
    rule.alerts += d.alerts;
    if (d.alerts) alertsKnown = true;
    if (rule.kind === 'curated' && !rule.ruleSet && d.ruleSet) rule.ruleSet = d.ruleSet;
    if (!rule.severity && d.severity) rule.severity = d.severity;
    if (d.riskScore !== null && (rule.riskScore === null || d.riskScore > rule.riskScore)) rule.riskScore = d.riskScore;
    if (d.logTypes) rule.logTypes = cleanList([rule.logTypes, d.logTypes].filter(Boolean).join(','));
    rules.set(key, rule);
  }

  const all = [...rules.values()];
  const counted = all.filter((r) => r.active || r.detections > 0);
  const fired = counted.filter((r) => r.detections > 0);
  const silent = counted.filter((r) => r.detections === 0);
  const totalDetections = fired.reduce((s, r) => s + r.detections, 0);
  const totalAlerts = fired.reduce((s, r) => s + r.alerts, 0);

  // Same rule in several clients (curated rules, or a custom rule deployed to
  // each client): one row per kind and name.
  const merge = (list: IRule[]) => {
    const out = new Map<string, { name: string; kind: string; ruleSet: string; logTypes: string; severity: string; riskScore: number | null; detections: number; alerts: number; clients: number }>();
    for (const r of list) {
      const key = `${r.kind}|${r.name}`;
      const item = out.get(key) ?? { name: r.name, kind: r.kind, ruleSet: r.ruleSet, logTypes: '', severity: r.severity, riskScore: r.riskScore, detections: 0, alerts: 0, clients: 0 };
      item.detections += r.detections;
      item.alerts += r.alerts;
      item.clients += 1;
      item.logTypes = cleanList([item.logTypes, r.logTypes].filter(Boolean).join(','));
      if (!item.severity) item.severity = r.severity;
      if (r.riskScore !== null && (item.riskScore === null || r.riskScore > item.riskScore)) item.riskScore = r.riskScore;
      out.set(key, item);
    }
    return [...out.values()].sort((a, b) => b.detections - a.detections || a.name.localeCompare(b.name));
  };
  const detail = merge(fired);

  const sets = (kind: 'custom' | 'curated', fallback: string) => {
    const out = new Map<string, { name: string; rules: number; fired: number; detections: number }>();
    for (const r of counted.filter((x) => x.kind === kind)) {
      const name = r.ruleSet || fallback;
      const item = out.get(name) ?? { name, rules: 0, fired: 0, detections: 0 };
      item.rules += 1;
      if (r.detections) item.fired += 1;
      item.detections += r.detections;
      out.set(name, item);
    }
    return [...out.values()].filter((s) => s.detections > 0).sort((a, b) => b.detections - a.detections).slice(0, 10);
  };

  const tactics = new Map<string, { name: string; rules: number; fired: number; detections: number; alerts: number }>();
  for (const r of counted) {
    const names = r.tactics ? r.tactics.split(',').map((x) => x.trim()).filter(Boolean) : [NO_TACTIC];
    for (const name of names) {
      const item = tactics.get(name) ?? { name, rules: 0, fired: 0, detections: 0, alerts: 0 };
      item.rules += 1;
      if (r.detections) item.fired += 1;
      item.detections += r.detections;
      item.alerts += r.alerts;
      tactics.set(name, item);
    }
  }

  const verdict = (v: string) => incidents.find((x) => x.verdict === v)?._count._all ?? 0;
  const incidentTotal = incidents.reduce((s, x) => s + x._count._all, 0);
  const settings = await prisma.socMetricSettings.findUnique({ where: { id: 'default' }, select: { rulesEnabled: true, syncStatus: true } });
  let sync = null;
  try {
    sync = (JSON.parse(settings?.syncStatus ?? '{}') as Record<string, unknown>).rules ?? null;
  } catch {
    sync = null;
  }
  const customerIds = [...new Set(all.map((r) => r.customerId))];
  const names = Object.fromEntries(
    (await prisma.customers.findMany({ select: { id: true, name: true }, where: { id: { in: customerIds } } })).map((c) => [c.id, c.name])
  );

  return {
    enabled: settings?.rulesEnabled ?? false,
    sync,
    fromDay,
    toDay,
    catalogKnown: catalog.length > 0,
    totals: {
      rules: counted.length,
      fired: fired.length,
      silent: silent.length,
      custom: counted.filter((r) => r.kind === 'custom').length,
      curated: counted.filter((r) => r.kind === 'curated').length,
      detections: totalDetections,
      alerts: alertsKnown || !detections.length ? totalAlerts : null
    },
    verdicts: {
      incidents: incidentTotal,
      truePositive: verdict('true_positive'),
      falsePositive: verdict('false_positive'),
      benign: verdict('benign'),
      withVerdict: verdict('true_positive') + verdict('false_positive') + verdict('benign')
    },
    noisiest: detail.slice(0, 10),
    curatedSets: sets('curated', 'Unknown rule set'),
    customSets: sets('custom', UNLINKED_SET),
    detail: detail.slice(0, 1000),
    silentRules: silent
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 500)
      .map((r) => ({ name: r.name, kind: r.kind, ruleSet: r.ruleSet, severity: r.severity, client: names[r.customerId] ?? '' })),
    tactics: [...tactics.values()].sort((a, b) => (a.name === NO_TACTIC ? 1 : b.name === NO_TACTIC ? -1 : b.detections - a.detections || b.rules - a.rules))
  };
};

export type IRuleHealth = Awaited<ReturnType<typeof getRuleHealth>>;
