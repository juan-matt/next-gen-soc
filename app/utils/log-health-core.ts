// Log Health: data quality and log filtering recommendations.
// Pure logic shared by the server, the demo seed and the pages (no database,
// no network). Everything works on aggregates; no raw log ever goes in here.

// ===================== Field profiles =====================

export interface IProfileField {
  path: string; // UDM field, e.g. principal.ip
  required: boolean;
  note?: string;
}

export const LOG_CATEGORIES = [
  'firewall',
  'waf',
  'dns',
  'proxy',
  'windows',
  'endpoint',
  'identity',
  'saas',
  'cloud',
  'linux',
  'webserver',
  'generic'
] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<LogCategory, string> = {
  firewall: 'Firewall',
  waf: 'Web application firewall',
  dns: 'DNS',
  proxy: 'Web proxy',
  windows: 'Windows events',
  endpoint: 'Endpoint / EDR / Sysmon',
  identity: 'Identity / authentication',
  saas: 'SaaS audit',
  cloud: 'Cloud audit',
  linux: 'Linux / Unix',
  webserver: 'Web server',
  generic: 'Other'
};

const f = (path: string, required = false, note?: string): IProfileField => ({ path, required, ...(note && { note }) });

// Baseline UDM fields per category. Google's per-parser docs, where a log
// type has a default parser, should replace these (edit the profile).
export const CATEGORY_FIELDS: Record<LogCategory, IProfileField[]> = {
  firewall: [
    f('principal.ip', true),
    f('target.ip', true),
    f('target.port', true),
    f('security_result.action', true),
    f('network.ip_protocol'),
    f('principal.port'),
    f('network.sent_bytes'),
    f('network.received_bytes')
  ],
  waf: [
    f('principal.ip', true),
    f('target.url', true),
    f('network.http.method', true),
    f('network.http.response_code', true),
    f('security_result.action', true),
    f('security_result.rule_name'),
    f('network.http.user_agent'),
    f('target.hostname')
  ],
  dns: [
    f('principal.ip', true),
    f('network.dns.questions.name', true),
    f('network.dns.response_code'),
    f('network.dns.answers.data')
  ],
  proxy: [
    f('principal.ip', true),
    f('target.url', true),
    f('security_result.action', true),
    f('target.hostname'),
    f('network.http.method'),
    f('network.http.response_code'),
    f('principal.user.userid')
  ],
  windows: [
    f('principal.hostname', true),
    f('metadata.product_event_type', true, 'Windows event ID'),
    f('principal.user.userid'),
    f('target.user.userid'),
    f('principal.ip')
  ],
  endpoint: [
    f('principal.hostname', true),
    f('principal.process.file.full_path', true),
    f('principal.process.command_line', true),
    f('target.process.file.full_path'),
    f('target.process.command_line'),
    f('principal.user.userid'),
    f('target.file.sha256')
  ],
  identity: [
    f('principal.user.userid', true),
    f('principal.ip', true),
    f('security_result.action', true),
    f('target.application'),
    f('principal.user.email_addresses')
  ],
  saas: [
    f('principal.user.email_addresses', true),
    f('metadata.product_event_type', true),
    f('principal.ip'),
    f('target.application'),
    f('target.resource.name')
  ],
  cloud: [
    f('principal.user.userid', true),
    f('metadata.product_event_type', true),
    f('principal.ip', true),
    f('target.resource.name')
  ],
  linux: [
    f('principal.hostname', true),
    f('metadata.product_event_type'),
    f('principal.user.userid'),
    f('principal.process.command_line')
  ],
  webserver: [
    f('principal.ip', true),
    f('target.url', true),
    f('network.http.method', true),
    f('network.http.response_code', true),
    f('network.http.user_agent')
  ],
  generic: [f('metadata.product_event_type', true), f('principal.hostname'), f('principal.ip')]
};

// A first guess of the category from the log type name.
export const guessCategory = (logType: string): LogCategory => {
  const lt = logType.toUpperCase();
  if (/WAF|WAAP|ASM|SIGNAL_SCIENCES/.test(lt)) return 'waf';
  if (/FIREWALL|_FW\b|PFSENSE|NGFW|IPTABLES|FORTIGATE|ASA/.test(lt)) return 'firewall';
  if (/DNS/.test(lt)) return 'dns';
  if (/PROXY|ZSCALER|BLUECOAT|SQUID|UMBRELLA|NETSKOPE/.test(lt)) return 'proxy';
  if (/SYSMON|EDR|DEFENDER_ENDPOINT|CS_|CROWDSTRIKE|SENTINEL|CARBON_BLACK|CYBEREASON|DEFENDER_AV/.test(lt)) return 'endpoint';
  if (/^WINDOWS/.test(lt)) return 'windows';
  if (/AZURE_AD|OKTA|ENTRA|DUO|PING|RADIUS|ADFS|IDENTITY|ONELOGIN/.test(lt)) return 'identity';
  if (/OFFICE_365|WORKSPACE|SALESFORCE|BOX|SLACK|GITHUB|ZOOM/.test(lt)) return 'saas';
  if (/CLOUDTRAIL|GCP_CLOUDAUDIT|AZURE_ACTIVITY|AWS_|GCP_|AZURE_/.test(lt)) return 'cloud';
  if (/LINUX|AUDITD|UNIX|NIX_|RHEL|UBUNTU/.test(lt)) return 'linux';
  if (/NGINX|APACHE|IIS|TOMCAT|HAPROXY/.test(lt)) return 'webserver';
  return 'generic';
};

// Numeric UDM fields are checked with "> 0" instead of != "".
const NUMERIC_FIELDS = /(\.port|response_code|_bytes|_packets|\.pid)$/;
export const fieldPresentCondition = (path: string): string =>
  NUMERIC_FIELDS.test(path) ? `${path} > 0` : `${path} != ""`;

// ===================== Rules =====================

export interface IRuleRef {
  name: string;
  useCase: string;
  logTypes: string[];
  eventTypes: string[];
  productEvents: string[]; // literal values
  productEventRegexes: string[]; // /regex/ values
  fields: string[]; // UDM fields the rule reads (without the $e. prefix)
}

const uniq = (items: string[]): string[] => [...new Set(items.filter(Boolean))];

// What a YARA-L rule reads: log types, event types, product events and fields.
export const parseRuleText = (text: string, useCase: string): IRuleRef => {
  const name = /\brule\s+([A-Za-z_]\w*)\s*\{/.exec(text)?.[1] ?? useCase;
  const values = (field: string): { literals: string[]; regexes: string[] } => {
    const literals: string[] = [];
    const regexes: string[] = [];
    const re = new RegExp(`\\$\\w+\\.${field.replace(/\./g, '\\.')}\\s*(!=|=)\\s*(?:"([^"]*)"|\\/((?:\\\\\\/|[^/\\n])+)\\/)`, 'g');
    let match: RegExpExecArray | null;
    while ((match = re.exec(text))) {
      // Only positive matches ("=") count as "this rule uses it".
      if (match[1] === '!=') continue;
      if (match[2] !== undefined) literals.push(match[2]);
      else if (match[3] !== undefined) regexes.push(match[3]);
    }
    return { literals, regexes };
  };
  const logTypes = values('metadata.log_type');
  const eventTypes = values('metadata.event_type');
  const productEvents = values('metadata.product_event_type');
  const fields = uniq(
    [...text.matchAll(/\$\w+\.((?:principal|target|src|intermediary|observer|about|network|security_result|extensions)(?:\.[a-z_0-9]+)+)/g)].map(
      (m) => m[1].replace(/\.(nocase)$/, '')
    )
  );
  return {
    name,
    useCase,
    logTypes: uniq(logTypes.literals.map((v) => v.toUpperCase())),
    eventTypes: uniq(eventTypes.literals.map((v) => v.toUpperCase())),
    productEvents: uniq(productEvents.literals),
    productEventRegexes: uniq(productEvents.regexes),
    fields
  };
};

const safeRegex = (source: string): RegExp | null => {
  try {
    return new RegExp(source, 'i');
  } catch {
    return null;
  }
};

// Does the rule read events of this log type / event type / product event?
export const ruleMatches = (rule: IRuleRef, logType: string, eventType: string | null, productEvent: string | null): boolean => {
  if (rule.logTypes.length && !rule.logTypes.includes(logType.toUpperCase())) return false;
  if (rule.eventTypes.length && (!eventType || !rule.eventTypes.includes(eventType.toUpperCase()))) return false;
  if (rule.productEvents.length || rule.productEventRegexes.length) {
    if (!productEvent) return false;
    const literal = rule.productEvents.some((p) => p.toLowerCase() === productEvent.toLowerCase());
    const regex = rule.productEventRegexes.some((r) => safeRegex(r)?.test(productEvent));
    if (!literal && !regex) return false;
  }
  return true;
};

// A rule with no log type, event type or product event: it can read anything.
export const isUnconstrainedRule = (rule: IRuleRef): boolean =>
  !rule.logTypes.length && !rule.eventTypes.length && !rule.productEvents.length && !rule.productEventRegexes.length;

// ===================== UDM search stats =====================

export type StatsRow = Record<string, string | number | null>;

const cellValue = (raw: unknown): string | number | null => {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' || typeof raw === 'string') {
    const n = typeof raw === 'string' && /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
    return n;
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const inner = (obj.value ?? obj) as Record<string, unknown>;
    for (const key of ['int64Val', 'int64Value', 'doubleVal', 'doubleValue', 'uint64Val', 'intVal']) {
      if (inner[key] !== undefined && inner[key] !== null) return Number(inner[key]);
    }
    const date = inner.dateVal as { year?: number; month?: number; day?: number } | undefined;
    if (date && typeof date === 'object' && date.year) {
      return `${date.year}-${String(date.month ?? 1).padStart(2, '0')}-${String(date.day ?? 1).padStart(2, '0')}`;
    }
    for (const key of ['stringVal', 'stringValue', 'timestampVal', 'dateVal', 'boolVal']) {
      if (inner[key] !== undefined && inner[key] !== null) {
        const v = inner[key];
        return typeof v === 'object' ? JSON.stringify(v) : String(v);
      }
    }
    if (Array.isArray(obj.list)) return obj.list.map((x) => cellValue(x)).join(', ');
  }
  return null;
};

// Stats come columnar ({ results: [{ column, values: [...] }] }) or as rows.
export const parseStats = (stats: unknown): StatsRow[] => {
  if (!stats || typeof stats !== 'object') return [];
  const obj = stats as Record<string, unknown>;
  const results = (Array.isArray(obj.results) ? obj.results : Array.isArray(obj.rows) ? obj.rows : Array.isArray(stats) ? stats : []) as unknown[];
  if (!results.length) return [];
  const first = results[0] as Record<string, unknown>;
  if (first && typeof first === 'object' && 'column' in first && Array.isArray(first.values)) {
    const columns = results as { column: string; values: unknown[] }[];
    const length = Math.max(...columns.map((c) => c.values.length));
    const rows: StatsRow[] = [];
    for (let i = 0; i < length; i++) {
      const row: StatsRow = {};
      for (const column of columns) row[column.column.replace(/^\$/, '')] = cellValue(column.values[i]);
      rows.push(row);
    }
    return rows;
  }
  return results.map((r) => {
    const row: StatsRow = {};
    for (const [key, value] of Object.entries((r ?? {}) as Record<string, unknown>)) row[key.replace(/^\$/, '')] = cellValue(value);
    return row;
  });
};

export const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};

// ===================== Data quality =====================

export interface IFieldFill {
  path: string;
  required: boolean;
  filled: number;
  rate: number; // 0..100
  source: 'profile' | 'rule';
}

export interface IIssue {
  severity: 'high' | 'medium' | 'low';
  text: string;
}

export interface IDailyPoint {
  day: string; // YYYY-MM-DD
  events: number;
  bytes?: number | null;
}

export interface IQualityInput {
  logType: string;
  events: number;
  bytes: number | null;
  daily: IDailyPoint[];
  lastEventAt: Date | null;
  avgDelaySec: number | null;
  maxDelaySec: number | null;
  lateEvents: number | null;
  genericEvents: number | null;
  fieldFill: IFieldFill[];
  rules: { name: string; useCase: string }[];
  maxDelayMinutes: number;
  now: Date;
  // From SecOps ingestion metrics (null when they could not be read).
  ingestion?: IIngestionHealth | null;
}

// Per log type over the period, from the SecOps ingestion metrics (the data
// behind the "Data Ingestion and Health" dashboard), counted the way that
// dashboard counts them: logs received by the Ingestion API, logs that failed
// parsing plus events that failed validation in the Normalizer, and drops.
export interface IIngestionHealth {
  logs: number;
  failed: number;
  drops: number;
}

export const FIELD_OK_RATE = 90; // a required field filled in fewer events is an issue

// ===================== Scoring settings (global) =====================

// Every threshold and penalty of the score. Admin > Log Health > Scoring
// Settings edits them; an analysis keeps a copy of the values it used.
export interface IScoringConfig {
  freshness: { silentHours: number; silentPenalty: number; staleHours: number; stalePenalty: number };
  trend: { silentPenalty: number; dropBelowPct: number; dropPenalty: number; spikeAbovePct: number; spikePenalty: number };
  delay: { latePctMin: number; latePctHigh: number; lateBase: number; lateDivisor: number; lateMax: number; avgPenalty: number };
  parsing: { genericPctMin: number; genericPctHigh: number; genericDivisor: number; genericMax: number };
  ingestion: { failedPctMin: number; failedPctHigh: number; failedDivisor: number; failedMax: number };
  fields: { okRate: number; highBelow: number; perField: number; max: number };
  bands: { good: number; poor: number };
  filtering: { minSharePct: number; minEvents: number };
}

export const DEFAULT_SCORING: IScoringConfig = {
  freshness: { silentHours: 24, silentPenalty: 30, staleHours: 4, stalePenalty: 10 },
  trend: { silentPenalty: 15, dropBelowPct: 50, dropPenalty: 10, spikeAbovePct: 200, spikePenalty: 5 },
  delay: { latePctMin: 1, latePctHigh: 10, lateBase: 5, lateDivisor: 2, lateMax: 20, avgPenalty: 10 },
  parsing: { genericPctMin: 5, genericPctHigh: 30, genericDivisor: 3, genericMax: 20 },
  ingestion: { failedPctMin: 1, failedPctHigh: 10, failedDivisor: 2, failedMax: 20 },
  fields: { okRate: 90, highBelow: 50, perField: 10, max: 30 },
  bands: { good: 85, poor: 60 },
  filtering: { minSharePct: 1, minEvents: 10_000 }
};

// Allowed range of each value: [min, max].
export const SCORING_LIMITS: { [G in keyof IScoringConfig]: { [K in keyof IScoringConfig[G]]: [number, number] } } = {
  freshness: { silentHours: [1, 720], silentPenalty: [0, 100], staleHours: [1, 720], stalePenalty: [0, 100] },
  trend: { silentPenalty: [0, 100], dropBelowPct: [1, 99], dropPenalty: [0, 100], spikeAbovePct: [101, 10_000], spikePenalty: [0, 100] },
  delay: { latePctMin: [0, 100], latePctHigh: [0, 100], lateBase: [0, 100], lateDivisor: [0.1, 100], lateMax: [0, 100], avgPenalty: [0, 100] },
  parsing: { genericPctMin: [0, 100], genericPctHigh: [0, 100], genericDivisor: [0.1, 100], genericMax: [0, 100] },
  ingestion: { failedPctMin: [0, 100], failedPctHigh: [0, 100], failedDivisor: [0.1, 100], failedMax: [0, 100] },
  fields: { okRate: [1, 100], highBelow: [0, 100], perField: [0, 100], max: [0, 100] },
  bands: { good: [1, 100], poor: [0, 99] },
  filtering: { minSharePct: [0, 100], minEvents: [0, 1_000_000_000] }
};

// Saved values over the defaults; anything missing or out of range falls back to the default.
export const mergeScoring = (raw: unknown): IScoringConfig => {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown>>;
  const out = JSON.parse(JSON.stringify(DEFAULT_SCORING)) as IScoringConfig;
  for (const group of Object.keys(SCORING_LIMITS) as (keyof IScoringConfig)[]) {
    const limits = SCORING_LIMITS[group] as Record<string, [number, number]>;
    for (const key of Object.keys(limits)) {
      const value = Number(src[group]?.[key]);
      const [min, max] = limits[key];
      if (src[group]?.[key] !== undefined && src[group]?.[key] !== '' && Number.isFinite(value) && value >= min && value <= max) {
        (out[group] as unknown as Record<string, number>)[key] = value;
      }
    }
  }
  return out;
};

// Problems that make a config unusable (checked when saving).
export const scoringProblems = (cfg: IScoringConfig): string[] => {
  const problems: string[] = [];
  if (cfg.bands.poor >= cfg.bands.good) problems.push('"Needs work" must start below "Good".');
  if (cfg.freshness.staleHours >= cfg.freshness.silentHours) problems.push('The "late" freshness hours must be lower than the "silent" hours.');
  if (cfg.delay.latePctMin > cfg.delay.latePctHigh) problems.push('Late events: the high-severity % must not be lower than the minimum %.');
  if (cfg.parsing.genericPctMin > cfg.parsing.genericPctHigh) problems.push('Parsing: the high-severity % must not be lower than the minimum %.');
  if (cfg.ingestion.failedPctMin > cfg.ingestion.failedPctHigh) problems.push('Ingestion errors: the high-severity % must not be lower than the minimum %.');
  if (cfg.fields.highBelow > cfg.fields.okRate) problems.push('Fields: the high-severity rate must not be above the OK rate.');
  return problems;
};

export const scoreBand = (score: number, bands: IScoringConfig['bands'] = DEFAULT_SCORING.bands): 'good' | 'work' | 'poor' =>
  score >= bands.good ? 'good' : score >= bands.poor ? 'work' : 'poor';

export type Trend = 'stable' | 'drop' | 'spike' | 'silent';

// Last 7 days against the days before.
export const trendOf = (daily: IDailyPoint[], cfg: IScoringConfig['trend'] = DEFAULT_SCORING.trend): { trend: Trend; recentAvg: number; priorAvg: number } => {
  const sorted = [...daily].sort((a, b) => a.day.localeCompare(b.day));
  const recent = sorted.slice(-7);
  const prior = sorted.slice(0, -7);
  const avg = (points: IDailyPoint[]): number => (points.length ? points.reduce((s, p) => s + p.events, 0) / points.length : 0);
  const recentAvg = avg(recent);
  const priorAvg = avg(prior);
  const last = sorted[sorted.length - 1];
  if (last && last.events === 0 && sorted.some((p) => p.events > 0)) return { trend: 'silent', recentAvg, priorAvg };
  if (priorAvg > 0 && recentAvg < priorAvg * (cfg.dropBelowPct / 100)) return { trend: 'drop', recentAvg, priorAvg };
  if (priorAvg > 0 && recentAvg > priorAvg * (cfg.spikeAbovePct / 100)) return { trend: 'spike', recentAvg, priorAvg };
  return { trend: 'stable', recentAvg, priorAvg };
};

export const fmtDuration = (sec: number): string => {
  if (sec < 120) return `${Math.round(sec)} s`;
  if (sec < 7200) return `${Math.round(sec / 60)} min`;
  if (sec < 172800) return `${(sec / 3600).toFixed(1)} h`;
  return `${(sec / 86400).toFixed(1)} days`;
};

export const qualityOf = (input: IQualityInput, cfg: IScoringConfig = DEFAULT_SCORING): { score: number; trend: Trend; issues: IIssue[] } => {
  const issues: IIssue[] = [];
  let score = 100;
  const { trend, recentAvg, priorAvg } = trendOf(input.daily, cfg.trend);
  const f = cfg.freshness;

  // Freshness.
  if (input.lastEventAt) {
    const silentHours = (input.now.getTime() - input.lastEventAt.getTime()) / 3_600_000;
    if (silentHours > f.silentHours) {
      score -= f.silentPenalty;
      issues.push({ severity: 'high', text: `No events for ${fmtDuration(silentHours * 3600)}.` });
    } else if (silentHours > f.staleHours) {
      score -= f.stalePenalty;
      issues.push({ severity: 'medium', text: `Last event ${fmtDuration(silentHours * 3600)} ago.` });
    }
  }
  // Volume trend.
  if (trend === 'silent') {
    score -= cfg.trend.silentPenalty;
    issues.push({ severity: 'high', text: 'No events on the last day.' });
  } else if (trend === 'drop') {
    score -= cfg.trend.dropPenalty;
    issues.push({ severity: 'medium', text: `Volume dropped: ${Math.round(recentAvg)}/day in the last 7 days vs ${Math.round(priorAvg)}/day before.` });
  } else if (trend === 'spike') {
    score -= cfg.trend.spikePenalty;
    issues.push({ severity: 'low', text: `Volume spiked: ${Math.round(recentAvg)}/day in the last 7 days vs ${Math.round(priorAvg)}/day before.` });
  }
  // Ingestion delay.
  const d = cfg.delay;
  const limitSec = input.maxDelayMinutes * 60;
  if (input.events > 0 && input.lateEvents !== null) {
    const latePct = (input.lateEvents / input.events) * 100;
    if (latePct >= d.latePctMin && latePct > 0) {
      score -= Math.min(d.lateMax, Math.round(latePct / d.lateDivisor) + d.lateBase);
      issues.push({
        severity: latePct >= d.latePctHigh ? 'high' : 'medium',
        text: `${latePct.toFixed(1)}% of events arrived more than ${input.maxDelayMinutes} min after they happened.`
      });
    }
  }
  if (input.avgDelaySec !== null && input.avgDelaySec > limitSec) {
    score -= d.avgPenalty;
    issues.push({ severity: 'high', text: `Average ingestion delay ${fmtDuration(input.avgDelaySec)} (target ${input.maxDelayMinutes} min).` });
  }
  // Parsing.
  const p = cfg.parsing;
  if (input.events > 0 && input.genericEvents !== null) {
    const genericPct = (input.genericEvents / input.events) * 100;
    if (genericPct >= p.genericPctMin && genericPct > 0) {
      score -= Math.min(p.genericMax, Math.round(genericPct / p.genericDivisor));
      issues.push({
        severity: genericPct >= p.genericPctHigh ? 'high' : 'medium',
        text: `${genericPct.toFixed(1)}% of events are GENERIC_EVENT: the parser does not recognise them.`
      });
    }
  }
  // Ingestion errors reported by SecOps itself (ingestion metrics).
  const ig = cfg.ingestion;
  if (input.ingestion && input.ingestion.logs > 0) {
    const failedPct = (input.ingestion.failed / input.ingestion.logs) * 100;
    if (failedPct >= ig.failedPctMin && failedPct > 0) {
      score -= Math.min(ig.failedMax, Math.round(failedPct / ig.failedDivisor));
      issues.push({
        severity: failedPct >= ig.failedPctHigh ? 'high' : 'medium',
        text: `${failedPct.toFixed(1)}% of ingested logs failed parsing or validation in SecOps (ingestion metrics).`
      });
    }
  }
  if (input.ingestion && input.ingestion.drops > 0) {
    issues.push({ severity: 'low', text: `${input.ingestion.drops.toLocaleString('en-US')} logs reported as dropped in SecOps ingestion metrics (not scored).` });
  }
  // Fields.
  const fl = cfg.fields;
  const missing = input.fieldFill.filter((field) => field.required && field.rate < fl.okRate);
  if (missing.length) {
    score -= Math.min(fl.max, missing.length * fl.perField);
    for (const field of missing) {
      const why = field.source === 'rule' ? ' (read by a rule)' : '';
      issues.push({
        severity: field.rate < fl.highBelow ? 'high' : 'medium',
        text: `${field.path} filled in ${field.rate.toFixed(0)}% of events${why}.`
      });
    }
  }
  if (input.events === 0) {
    score = 0;
    issues.unshift({ severity: 'high', text: 'No events in the analysis period.' });
  }
  return { score: Math.max(0, Math.min(100, Math.round(score))), trend, issues };
};

// ===================== Filtering recommendations =====================

// Event types that are never recommended for dropping or sampling.
export const SECURITY_EVENT_TYPES = new Set([
  'USER_LOGIN',
  'USER_LOGOUT',
  'USER_CREATION',
  'USER_DELETION',
  'USER_CHANGE_PASSWORD',
  'USER_CHANGE_PERMISSIONS',
  'USER_PRIVILEGE_ELEVATION',
  'USER_RESOURCE_ACCESS',
  'USER_RESOURCE_UPDATE_PERMISSIONS',
  'USER_UNCATEGORIZED',
  'GROUP_CREATION',
  'GROUP_DELETION',
  'GROUP_MODIFICATION',
  'RESOURCE_PERMISSIONS_CHANGE',
  'SETTING_CREATION',
  'SETTING_DELETION',
  'SETTING_MODIFICATION',
  'PROCESS_LAUNCH',
  'PROCESS_INJECTION',
  'PROCESS_PRIVILEGE_ESCALATION',
  'PROCESS_MODULE_LOAD',
  'SERVICE_CREATION',
  'SERVICE_MODIFICATION',
  'SCHEDULED_TASK_CREATION',
  'SCHEDULED_TASK_MODIFICATION',
  'REGISTRY_CREATION',
  'REGISTRY_MODIFICATION',
  'SCAN_HOST',
  'SCAN_FILE',
  'SCAN_NETWORK',
  'SCAN_VULN_HOST',
  'SCAN_VULN_NETWORK',
  'EMAIL_TRANSACTION',
  'EMAIL_URL_CLICK',
  'FILE_MALWARE',
  'NETWORK_CONNECTION_BLOCKED'
]);

const STATUS_NOISE = /^STATUS_(HEARTBEAT|UPDATE|STARTUP|SHUTDOWN|UNCATEGORIZED)$/;
const NETWORK_BULK = /^NETWORK_(CONNECTION|FLOW|DNS|HTTP|UNCATEGORIZED)$/;

export const MIN_SHARE = 0.01; // 1% of the client's events
export const MIN_EVENTS = 10_000;
export const SAVING_FACTOR: Record<string, number> = { drop: 1, sample: 0.9, aggregate: 0.8, keep: 0 };

export interface IBreakdownRow {
  logType: string;
  eventType: string | null;
  productEventType: string | null;
  events: number;
}

export interface IRecommendation extends IBreakdownRow {
  share: number;
  estBytes: number | null;
  savingBytes: number | null;
  savingEvents: number;
  label: 'keep' | 'candidate' | 'protected';
  action: 'keep' | 'drop' | 'sample' | 'aggregate';
  reason: string;
  risk: 'low' | 'medium' | 'high';
  usedBy: { name: string; useCase: string }[];
}

export const recommend = (input: {
  rows: IBreakdownRow[];
  rules: IRuleRef[];
  bytesByLogType: Record<string, number | null>;
  protectedLogTypes: string[];
  scoring?: IScoringConfig;
}): IRecommendation[] => {
  const minShare = (input.scoring ?? DEFAULT_SCORING).filtering.minSharePct / 100;
  const minEvents = (input.scoring ?? DEFAULT_SCORING).filtering.minEvents;
  const total = input.rows.reduce((sum, row) => sum + row.events, 0) || 1;
  const perLogType: Record<string, number> = {};
  for (const row of input.rows) perLogType[row.logType] = (perLogType[row.logType] ?? 0) + row.events;
  const protectedSet = new Set(input.protectedLogTypes.map((v) => v.toUpperCase()));

  return input.rows
    .map((row): IRecommendation => {
      const share = row.events / total;
      const bytes = input.bytesByLogType[row.logType];
      const estBytes = bytes != null && perLogType[row.logType] ? Math.round((bytes * row.events) / perLogType[row.logType]) : null;
      const usedBy = input.rules
        .filter((rule) => !isUnconstrainedRule(rule) && ruleMatches(rule, row.logType, row.eventType, row.productEventType))
        .map((rule) => ({ name: rule.name, useCase: rule.useCase }));
      const et = (row.eventType ?? '').toUpperCase();
      const base = { ...row, share, estBytes, usedBy };
      const keep = (label: IRecommendation['label'], reason: string): IRecommendation => ({
        ...base,
        label,
        action: 'keep',
        reason,
        risk: 'low',
        savingBytes: 0,
        savingEvents: 0
      });

      if (protectedSet.has(row.logType.toUpperCase())) return keep('protected', 'This log type is marked as must keep in full (retention / compliance).');
      if (usedBy.length) return keep('keep', `Read by ${usedBy.length} detection rule(s).`);
      if (SECURITY_EVENT_TYPES.has(et)) return keep('protected', `${et} is security-relevant (authentication, privilege, process or configuration change); keep it for investigations.`);
      if (et === 'GENERIC_EVENT') return keep('keep', 'Not parsed (GENERIC_EVENT). Fix the parser first, then decide whether to filter.');
      if (share < minShare || row.events < minEvents) return keep('keep', 'Low volume: filtering it would save little.');

      let action: IRecommendation['action'] = 'sample';
      let risk: IRecommendation['risk'] = 'medium';
      let reason = `${(share * 100).toFixed(1)}% of all events and no rule reads it.`;
      if (STATUS_NOISE.test(et)) {
        action = 'drop';
        risk = 'low';
        reason += ' Device status / heartbeat events rarely help an investigation.';
      } else if (NETWORK_BULK.test(et)) {
        action = 'aggregate';
        risk = 'medium';
        reason += ' Bulk network records: aggregate them (counts per source, destination and port) or sample, keep blocked/denied traffic in full.';
      } else {
        reason += ' Sample it (keep 1 in 10) so hunting still sees the pattern.';
      }
      const factor = SAVING_FACTOR[action];
      return {
        ...base,
        label: 'candidate',
        action,
        reason,
        risk,
        savingEvents: Math.round(row.events * factor),
        savingBytes: estBytes != null ? Math.round(estBytes * factor) : null
      };
    })
    .sort((a, b) => (a.label === 'candidate' ? 0 : 1) - (b.label === 'candidate' ? 0 : 1) || b.events - a.events);
};

// ===================== Source check of filtering candidates =====================

// Where a source may come from: vendor documentation and public security
// guidance. Blogs, forums and vendor marketing pages are not used. A host
// matches the domain itself or any subdomain of it.
export const TRUSTED_SOURCE_GROUPS: { label: string; domains: string[] }[] = [
  { label: 'Google SecOps and Google Cloud', domains: ['cloud.google.com', 'docs.cloud.google.com'] },
  { label: 'Operating systems, cloud and identity vendors', domains: ['learn.microsoft.com', 'docs.aws.amazon.com', 'support.apple.com', 'access.redhat.com', 'man7.org'] },
  { label: 'Network and security vendors', domains: ['docs.paloaltonetworks.com', 'docs.fortinet.com', 'www.cisco.com', 'docs.checkpoint.com', 'sc1.checkpoint.com', 'docs.netskope.com', 'help.zscaler.com', 'help.okta.com', 'developer.okta.com', 'docs.github.com'] },
  { label: 'Collectors', domains: ['docs.bindplane.com', 'docs.cribl.io'] },
  { label: 'Public guidance', domains: ['attack.mitre.org', 'www.cisa.gov', 'www.nsa.gov', 'media.defense.gov', 'csrc.nist.gov', 'nvlpubs.nist.gov', 'www.cyber.gov.au', 'www.ncsc.gov.uk', 'www.cisecurity.org'] },
];
export const TRUSTED_SOURCE_DOMAINS: string[] = TRUSTED_SOURCE_GROUPS.flatMap((g) => g.domains);

export const isTrustedSource = (url: string): boolean => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return TRUSTED_SOURCE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
};

// Text compared without case, spacing or typographic quotes.
const normText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

// A quote counts only when it is copied from the excerpt (at least 20 characters).
export const quoteInText = (quote: string, text: string): boolean => {
  const q = normText(quote).replace(/^["'.\s]+|["'.\s]+$/g, '');
  return q.length >= 20 && normText(text).includes(q);
};

// Words to look for in a source: the product event, the event type and the
// log type, as written and with underscores as spaces.
export const sourceTerms = (rec: { logType: string; eventType: string | null; productEventType: string | null }): string[] => {
  const terms = new Set<string>();
  const add = (value: string | null | undefined): void => {
    const v = (value ?? '').trim();
    if (v.length < 3) return;
    terms.add(v.toLowerCase());
    if (v.includes('_')) terms.add(v.replace(/_/g, ' ').toLowerCase());
  };
  add(rec.productEventType);
  if (rec.eventType && rec.eventType !== 'GENERIC_EVENT') add(rec.eventType);
  add(rec.logType);
  return [...terms];
};

// Passages of a page around the terms; a page without any term gives nothing.
export const excerptsFor = (text: string, terms: string[], width = 700, max = 3): string[] => {
  const lower = text.toLowerCase();
  const spans: [number, number][] = [];
  for (const term of terms) {
    let from = 0;
    while (spans.length < max * 3) {
      const at = lower.indexOf(term, from);
      if (at < 0) break;
      spans.push([Math.max(0, at - width / 2), Math.min(text.length, at + term.length + width / 2)]);
      from = at + term.length;
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push([...span]);
  }
  return merged.slice(0, max).map(([a, b]) => text.slice(a, b).replace(/\s+/g, ' ').trim());
};

export type ReviewVerdict = 'supports' | 'caution' | 'against' | 'no_evidence';

export interface IRecReview {
  verdict: ReviewVerdict;
  action: IRecommendation['action'];
  reason: string;
  sources: { title: string; url: string; quote: string }[];
  searched: number; // trusted pages read
  model: string | null;
  checkedAt: string;
}

// How much an action removes: a review may only keep the action or pick one
// that removes less, never more.
export const ACTION_ORDER: Record<IRecommendation['action'], number> = { keep: 0, aggregate: 1, sample: 2, drop: 3 };

export const NO_EVIDENCE_REASON = 'No trusted source found that covers this event. The recommendation rests on the volume and rule checks only.';

// Applies the AI answer under fixed rules: quotes must be copied from the
// excerpts, the action can only become more conservative, "against" means keep,
// and an answer without a valid quote is "no evidence".
export const settleReview = (input: {
  current: IRecommendation['action'];
  answer: { verdict?: string; action?: string; reason?: string; citations?: { source?: number; quote?: string }[] };
  sources: { title: string; url: string; text: string }[];
  model: string | null;
  now: Date;
}): IRecReview => {
  const valid: IRecReview['sources'] = [];
  for (const citation of input.answer.citations ?? []) {
    const source = input.sources[Number(citation.source) - 1];
    const quote = String(citation.quote ?? '').trim().slice(0, 400);
    if (!source || !quoteInText(quote, source.text)) continue;
    if (valid.some((v) => v.url === source.url && v.quote === quote)) continue;
    valid.push({ title: source.title, url: source.url, quote });
  }
  const base = { searched: input.sources.length, model: input.model, checkedAt: input.now.toISOString() };
  const verdict = String(input.answer.verdict ?? '') as ReviewVerdict;
  if (!valid.length || !['supports', 'caution', 'against'].includes(verdict)) {
    return { ...base, verdict: 'no_evidence', action: input.current, reason: NO_EVIDENCE_REASON, sources: [] };
  }
  let action = (Object.keys(ACTION_ORDER).includes(String(input.answer.action)) ? input.answer.action : input.current) as IRecommendation['action'];
  if (ACTION_ORDER[action] > ACTION_ORDER[input.current]) action = input.current;
  if (verdict === 'against') action = 'keep';
  return { ...base, verdict, action, reason: String(input.answer.reason ?? '').trim().slice(0, 800), sources: valid.slice(0, 4) };
};

// The action and saving shown for a recommendation: the source check's when it found evidence.
export const effectiveAction = (rec: { action: IRecommendation['action']; review?: IRecReview | null }): IRecommendation['action'] =>
  rec.review && rec.review.verdict !== 'no_evidence' ? rec.review.action : rec.action;

export const effectiveSaving = (rec: {
  action: IRecommendation['action'];
  review?: IRecReview | null;
  events: number;
  estBytes: number | null;
  savingEvents: number;
  savingBytes: number | null;
}): { events: number; bytes: number | null } => {
  const action = effectiveAction(rec);
  if (action === rec.action) return { events: rec.savingEvents, bytes: rec.savingBytes };
  const factor = SAVING_FACTOR[action];
  return { events: Math.round(rec.events * factor), bytes: rec.estBytes != null ? Math.round(rec.estBytes * factor) : null };
};

// Why a person rejected a filtering candidate. The text goes in the note.
export const REJECT_REASONS: Record<string, string> = {
  investigation: 'Needed for investigations or threat hunting',
  compliance: 'Compliance or retention requirement',
  planned_rule: 'A planned detection rule will read it',
  small_saving: 'The saving is too small to be worth it',
  sources_keep: 'Trusted sources advise keeping it',
  collector: 'The collector cannot filter it safely',
  other: 'Other'
};

export interface IReduction {
  count: number;
  eventsPerDay: number;
  bytesPerDay: number | null;
  eventsPct: number | null; // of all events of the client
  bytesPct: number | null;
}

// Estimated reduction per day if these candidates are applied at the collector.
export const reductionOf = (
  recs: { action: IRecommendation['action']; review?: IRecReview | null; events: number; estBytes: number | null; savingEvents: number; savingBytes: number | null }[],
  periodDays: number,
  totalEvents: number | null | undefined,
  totalBytes: number | null | undefined
): IReduction => {
  const days = Math.max(1, periodDays);
  let events = 0;
  let bytes: number | null = null;
  for (const rec of recs) {
    const saving = effectiveSaving(rec);
    events += saving.events;
    if (saving.bytes != null) bytes = (bytes ?? 0) + saving.bytes;
  }
  return {
    count: recs.length,
    eventsPerDay: events / days,
    bytesPerDay: bytes == null ? null : bytes / days,
    eventsPct: totalEvents ? Math.min(100, (events / totalEvents) * 100) : null,
    bytesPct: totalBytes && bytes != null ? Math.min(100, (bytes / totalBytes) * 100) : null
  };
};

// ===================== Collector snippets =====================

export const COLLECTORS = ['bindplane', 'cribl'] as const;
export type Collector = (typeof COLLECTORS)[number];
export const COLLECTOR_LABEL: Record<Collector, string> = { bindplane: 'BindPlane', cribl: 'Cribl Stream' };

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const slug = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

export interface ISnippetInput {
  client: string;
  logType: string;
  eventType: string | null;
  productEventType: string | null;
  action: string;
}

// Draft collector config for one recommendation. Always reviewed and tested
// by a person before use: AgenticSOC never changes a collector.
export const snippetFor = (collector: Collector, rec: ISnippetInput): string => {
  const pet = rec.productEventType?.trim() || null;
  const what = `${rec.logType} · ${rec.eventType ?? '-'}${pet ? ` · ${pet}` : ''}`;
  const name = slug(`${rec.logType}_${pet ?? rec.eventType ?? 'all'}`);
  const pattern = pet ? escapeRegex(pet) : null;
  const header = [
    `AgenticSOC recommendation (draft): ${rec.action} ${what}`,
    `Client: ${rec.client}. Review and test on a staging pipeline before production.`
  ];
  const noPattern = 'No product event value: match these records on a source field (host, port, program) that only they have.';

  if (collector === 'bindplane') {
    const condition = pattern ? `IsMatch(body, "${pattern.replace(/"/g, '\\"')}")` : 'IsMatch(body, "<pattern that only these records have>")';
    const lines = [...header.map((l) => `# ${l}`), ...(pattern ? [] : [`# ${noPattern}`])];
    if (rec.action === 'drop') {
      return [
        ...lines,
        `# Add to the pipeline of the ${rec.logType} source (BindPlane: "Filter by condition" processor).`,
        'processors:',
        `  filter/agenticsoc_${name}:`,
        '    error_mode: ignore',
        '    logs:',
        '      log_record:',
        `        - '${condition}'`
      ].join('\n');
    }
    return [
      ...lines,
      `# Route the matching records to their own pipeline, then sample them there.`,
      rec.action === 'aggregate'
        ? '# BindPlane has no event aggregation: sample bulk allowed traffic and keep denied/blocked traffic in full.'
        : '# Keep 1 in 10 records.',
      'connectors:',
      `  routing/agenticsoc_${name}:`,
      '    table:',
      `      - condition: '${condition}'`,
      `        pipelines: [logs/agenticsoc_${name}_sampled]`,
      'processors:',
      `  probabilistic_sampler/agenticsoc_${name}:`,
      '    sampling_percentage: 10'
    ].join('\n');
  }

  // Cribl Stream.
  const filter = pattern ? `/${pattern}/.test(_raw)` : '/<pattern that only these records have>/.test(_raw)';
  const lines = [...header.map((l) => `// ${l}`), ...(pattern ? [] : [`// ${noPattern}`])];
  if (rec.action === 'drop') {
    return [...lines, '// Pipeline function: Drop', `// Filter: ${filter}`, '{', '  "id": "drop",', `  "filter": ${JSON.stringify(filter)}`, '}'].join('\n');
  }
  if (rec.action === 'aggregate') {
    return [
      ...lines,
      '// Pipeline function: Aggregations (counts per source, destination and port every 60 s).',
      '// Keep denied/blocked traffic out of the filter so it stays in full.',
      '{',
      '  "id": "aggregation",',
      `  "filter": ${JSON.stringify(filter)},`,
      '  "conf": {',
      '    "timeWindow": "60s",',
      '    "aggregations": ["count().as(event_count)", "sum(bytes).as(bytes_total)"],',
      '    "groupbys": ["src_ip", "dest_ip", "dest_port", "action"],',
      '    "passthrough": false',
      '  }',
      '}'
    ].join('\n');
  }
  return [
    ...lines,
    '// Pipeline function: Sampling (keep 1 in 10).',
    '{',
    '  "id": "sampling",',
    '  "conf": {',
    `    "rules": [{ "filter": ${JSON.stringify(filter)}, "sampleRate": 10 }]`,
    '  }',
    '}'
  ].join('\n');
};

// ===================== Formatting =====================

export const fmtBytes = (bytes: number | null | undefined): string => {
  if (bytes == null) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 100 || unit === 0 ? 0 : 1)} ${units[unit]}`;
};

export const fmtCount = (value: number | null | undefined): string =>
  value == null ? '-' : value >= 1e9 ? `${(value / 1e9).toFixed(1)}B` : value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e3 ? `${(value / 1e3).toFixed(1)}K` : String(value);
