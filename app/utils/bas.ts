import { ApiError } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { callSecops, findList, getSecopsTarget, pick } from '@/utils/secops-mcp';
import 'server-only';
import { parse as parseYaml } from 'yaml';

// Use Case > Detection Validation (Breach & Attack Simulation, phase 1).
// AgenticSOC never runs anything on a host: it builds a test plan from Atomic
// Red Team (MIT, github.com/redcanaryco/atomic-red-team), the analyst runs
// the commands by hand on an approved host and marks the time, then AgenticSOC
// reads the client's Google SecOps alerts (read-only) and scores each test.

export const BAS_PLATFORMS = ['windows', 'linux', 'macos', 'iaas', 'azure-ad', 'office-365', 'google-workspace', 'containers'] as const;
export type BasPlatform = (typeof BAS_PLATFORMS)[number];

// Cloud and SaaS tests change a real tenant or account (users, keys,
// settings): they need a test tenant and a stronger confirmation.
export const CLOUD_PLATFORMS: BasPlatform[] = ['iaas', 'azure-ad', 'office-365', 'google-workspace', 'containers'];
export const isCloudPlatform = (platform: string): boolean => (CLOUD_PLATFORMS as string[]).includes(platform);

// Atomic test platforms that belong to a platform choice: "iaas" covers
// iaas:aws, iaas:azure and iaas:gcp.
const matchesPlatform = (platform: BasPlatform, supported: string[]): boolean =>
  platform === 'iaas' ? supported.some((value) => value === 'iaas' || value.startsWith('iaas:')) : supported.includes(platform);

// Techniques seen on the network (firewall, proxy, DNS, NDR): command and
// control, exfiltration, tool transfer, scanning and sniffing. Endpoint tests
// for these make traffic that network rules should catch.
const NETWORK_TACTICS = new Set(['command-and-control', 'exfiltration']);
const NETWORK_TECHNIQUES = new Set(['T1105', 'T1046', 'T1040', 'T1018', 'T1135', 'T1021', 'T1210', 'T1557', 'T1498', 'T1595', 'T1590']);
export const isNetworkTechnique = (code: string, tactics: string[]): boolean =>
  tactics.some((tactic) => NETWORK_TACTICS.has(tactic)) || NETWORK_TECHNIQUES.has(code.split('.')[0]);

export const BAS_RESULTS = ['not_tested', 'waiting', 'validated', 'detected_other', 'missed', 'gap'] as const;
export type BasResult = (typeof BAS_RESULTS)[number];

const ATOMIC_BASE = 'https://raw.githubusercontent.com/redcanaryco/atomic-red-team/master/atomics';
const CACHE_MS = 12 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 30_000;
export const TECHNIQUE_RE = /^T\d{4}(\.\d{3})?$/;

// Never offered, even for manual runs: they destroy data, stop systems or lock
// people out. The whole Impact tactic is left out too.
const BLOCKED_TECHNIQUES = new Set([
  'T1485', // Data Destruction
  'T1486', // Data Encrypted for Impact
  'T1490', // Inhibit System Recovery
  'T1561', // Disk Wipe
  'T1529', // System Shutdown/Reboot
  'T1531', // Account Access Removal
  'T1489', // Service Stop
  'T1491', // Defacement
  'T1495', // Firmware Corruption
  'T1499', // Endpoint Denial of Service
  'T1498' // Network Denial of Service
]);
const BLOCKED_TACTICS = new Set(['impact']);

export const isBlockedTechnique = (code: string, tactics: string[] = []): boolean =>
  BLOCKED_TECHNIQUES.has(code.split('.')[0]) || tactics.some((tactic) => BLOCKED_TACTICS.has(tactic));

// ===== Atomic Red Team catalogue =====

export interface IAtomicTechnique {
  code: string;
  name: string;
  tactics: string[];
  testCount: number;
  blocked: boolean;
  network: boolean;
}

interface ICacheEntry<T> {
  at: number;
  value: T;
}
const indexCache = new Map<BasPlatform, ICacheEntry<IAtomicTechnique[]>>();
const yamlCache = new Map<string, ICacheEntry<unknown>>();

const fetchText = async (url: string): Promise<string> => {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: 'no-store' });
  } catch {
    throw new ApiError(502, 'Could not reach GitHub to load the Atomic Red Team tests. Try again later.');
  }
  if (response.status === 404) throw new ApiError(404, 'Atomic Red Team has no tests for this technique.');
  if (!response.ok) throw new ApiError(502, `GitHub answered ${response.status} for the Atomic Red Team tests.`);
  return response.text();
};

// One CSV line with "quoted, fields" and "" escapes.
const parseCsvLine = (line: string): string[] => {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      cells.push(cell);
      cell = '';
    } else cell += char;
  }
  cells.push(cell);
  return cells;
};

// Techniques with at least one Atomic test for the platform.
export const getAtomicCatalog = async (platform: BasPlatform): Promise<IAtomicTechnique[]> => {
  const cached = indexCache.get(platform);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const csv = await fetchText(`${ATOMIC_BASE}/Indexes/Indexes-CSV/${platform}-index.csv`);
  const byCode = new Map<string, { code: string; name: string; tactics: string[]; guids: Set<string> }>();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const [tactic, code, name, , , guid] = parseCsvLine(line);
    if (!code || !TECHNIQUE_RE.test(code)) continue;
    const entry = byCode.get(code) ?? { code, name: name || code, tactics: [], guids: new Set<string>() };
    if (tactic && !entry.tactics.includes(tactic)) entry.tactics.push(tactic);
    if (guid) entry.guids.add(guid);
    byCode.set(code, entry);
  }
  const value: IAtomicTechnique[] = [...byCode.values()]
    .map((entry) => ({
      code: entry.code,
      name: entry.name,
      tactics: entry.tactics,
      testCount: entry.guids.size,
      blocked: isBlockedTechnique(entry.code, entry.tactics),
      network: isNetworkTechnique(entry.code, entry.tactics)
    }))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  indexCache.set(platform, { at: Date.now(), value });
  return value;
};

export interface IAtomicPrereq {
  description: string;
  check: string | null;
  get: string | null;
}

export interface IAtomicTest {
  guid: string;
  name: string;
  description: string;
  executor: string;
  elevationRequired: boolean;
  command: string;
  cleanupCommand: string | null;
  prereqs: IAtomicPrereq[];
  arguments: { name: string; description: string; default: string }[];
  warnings: string[];
  platforms: string[]; // Atomic platforms, e.g. iaas:aws
}

type AnyRecord = Record<string, unknown>;
const str = (value: unknown): string => (typeof value === 'string' ? value : value == null ? '' : String(value));

const loadTechniqueYaml = async (code: string): Promise<AnyRecord> => {
  const cached = yamlCache.get(code);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value as AnyRecord;
  const text = await fetchText(`${ATOMIC_BASE}/${code}/${code}.yaml`);
  let value: AnyRecord;
  try {
    value = (parseYaml(text) ?? {}) as AnyRecord;
  } catch {
    throw new ApiError(502, `The Atomic Red Team file for ${code} could not be read.`);
  }
  yamlCache.set(code, { at: Date.now(), value });
  return value;
};

// Atomic tests of one technique for one platform, with the default argument
// values filled in, so the analyst can copy the commands as they are.
export const getAtomicTests = async (
  code: string,
  platform: BasPlatform
): Promise<{ code: string; name: string; tests: IAtomicTest[] }> => {
  if (!TECHNIQUE_RE.test(code)) throw new ApiError(400, 'Give an ATT&CK technique id such as T1059.001.');
  if (BLOCKED_TECHNIQUES.has(code.split('.')[0])) {
    throw new ApiError(400, `${code} is blocked: it destroys data, stops systems or locks people out.`);
  }
  const doc = await loadTechniqueYaml(code);
  const tests = (Array.isArray(doc.atomic_tests) ? doc.atomic_tests : []) as AnyRecord[];
  return {
    code,
    name: str(doc.display_name) || code,
    tests: tests
      .filter((test) => Array.isArray(test.supported_platforms) && matchesPlatform(platform, (test.supported_platforms as unknown[]).map(str)))
      .map((test) => toAtomicTest(test, platform))
      .filter((test): test is IAtomicTest => !!test)
  };
};

const toAtomicTest = (test: AnyRecord, platform: BasPlatform): IAtomicTest | null => {
  const guid = str(test.auto_generated_guid);
  if (!guid) return null;
  const args = Object.entries((test.input_arguments ?? {}) as Record<string, AnyRecord>).map(([name, spec]) => ({
    name,
    description: str(spec?.description),
    default: str(spec?.default)
  }));
  const fill = (text: string): string =>
    args.reduce((out, arg) => out.split(`#{${arg.name}}`).join(arg.default), text).trim();
  const executor = (test.executor ?? {}) as AnyRecord;
  const executorName = str(executor.name) || 'manual';
  const command = fill(executorName === 'manual' ? str(executor.steps) : str(executor.command));
  const cleanup = fill(str(executor.cleanup_command));
  const prereqs = ((Array.isArray(test.dependencies) ? test.dependencies : []) as AnyRecord[]).map((dep) => ({
    description: str(dep.description).trim(),
    check: fill(str(dep.prereq_command)) || null,
    get: fill(str(dep.get_prereq_command)) || null
  }));

  const warnings: string[] = [];
  if (isCloudPlatform(platform)) warnings.push('Changes a cloud / SaaS tenant: run it only in a test tenant or account, never in the client\'s production.');
  if (executor.elevation_required === true) warnings.push('Needs administrator / root rights.');
  const everything = [command, ...prereqs.map((p) => p.get ?? '')].join('\n');
  if (/https?:\/\//i.test(everything)) warnings.push('Downloads files from the internet.');
  if (!cleanup) warnings.push('Has no cleanup command: undo the changes by hand.');
  if (executorName === 'manual') warnings.push('Manual steps, not a command.');
  if (/\b(mimikatz|lsass|procdump|sekurlsa|ntds\.dit|\/etc\/shadow)\b/i.test(everything)) {
    warnings.push('Touches credentials: run it only on a lab host with test accounts.');
  }

  return {
    guid,
    name: str(test.name),
    description: str(test.description).trim(),
    executor: executorName,
    elevationRequired: executor.elevation_required === true,
    command,
    cleanupCommand: cleanup || null,
    prereqs,
    arguments: args,
    warnings,
    platforms: (Array.isArray(test.supported_platforms) ? (test.supported_platforms as unknown[]) : []).map(str)
  };
};

// ===== Expected rules =====

export interface IExpectedRule {
  detailRuleId: string;
  useCaseName: string;
  ruleName: string | null; // YARA-L "rule <name> {"
  chronicleRuleId: string | null; // ru_...
  live: boolean | null;
  alerting: boolean | null;
}

// Rules deployed for the client whose use case maps to the technique (or to
// its parent technique, for a sub-technique).
export const expectedRulesFor = async (customerId: string, code: string): Promise<IExpectedRule[]> => {
  const codes = code.includes('.') ? [code, code.split('.')[0]] : [code];
  const rows = await prisma.detailRules.findMany({
    select: {
      id: true,
      detection: true,
      chronicleResourceName: true,
      chronicleLiveStatus: true,
      chronicleAlerting: true,
      rule: { select: { detection: true, useCase: { select: { name: true } } } }
    },
    where: {
      customerId,
      deletedAt: null,
      rule: { deletedAt: null, useCase: { deletedAt: null, techniques: { some: { code: { in: codes } } } } }
    }
  });
  return rows.map((row) => {
    const text = row.detection || row.rule.detection || '';
    return {
      detailRuleId: row.id,
      useCaseName: row.rule.useCase.name,
      ruleName: /\brule\s+([A-Za-z_]\w*)\s*\{/.exec(text)?.[1] ?? null,
      chronicleRuleId: /\bru_[\w-]+/.exec(row.chronicleResourceName ?? '')?.[0] ?? null,
      live: row.chronicleLiveStatus,
      alerting: row.chronicleAlerting
    };
  });
};

// Technique codes the client has deployed rules for, with the rule count.
export const coveredTechniques = async (customerId: string): Promise<Record<string, number>> => {
  const rows = await prisma.detailRules.findMany({
    select: { rule: { select: { useCase: { select: { techniques: { select: { code: true }, where: { deletedAt: null } } } } } } },
    where: { customerId, deletedAt: null, rule: { deletedAt: null, useCase: { deletedAt: null } } }
  });
  const counts: Record<string, number> = {};
  for (const row of rows) {
    for (const technique of row.rule.useCase.techniques) counts[technique.code] = (counts[technique.code] ?? 0) + 1;
  }
  return counts;
};

// Latest scored result per technique for a client (for the plan builder and
// the coverage view).
export const latestResults = async (
  customerId: string
): Promise<Record<string, { result: string; at: string; runId: string }>> => {
  const rows = await prisma.basRunTests.findMany({
    select: { techniqueCode: true, result: true, verifiedAt: true, executedAt: true, runId: true },
    where: {
      run: { customerId, deletedAt: null },
      result: { in: ['validated', 'detected_other', 'missed', 'gap'] }
    },
    orderBy: { verifiedAt: 'desc' }
  });
  const latest: Record<string, { result: string; at: string; runId: string }> = {};
  for (const row of rows) {
    if (latest[row.techniqueCode]) continue;
    const at = row.verifiedAt ?? row.executedAt;
    latest[row.techniqueCode] = { result: row.result, at: at ? at.toISOString() : '', runId: row.runId };
  }
  return latest;
};

// ===== Verification against SecOps alerts =====

export interface IMatchedAlert {
  id: string;
  title: string;
  time: string | null;
  severity: string | null;
  kind: 'rule' | 'technique';
  hostConfirmed: boolean;
}

export interface IAlert {
  id: string;
  title: string;
  time: number | null;
  severity: string | null;
  text: string; // lower-case JSON for matching
}

const lastSegment = (value: string | null): string => (value ? value.split('/').pop() ?? value : '');

export const toAlert = (raw: AnyRecord, index: number): IAlert => {
  const id = pick(raw, ['id', 'alertId', 'alert_id']) || lastSegment(pick(raw, ['name'])) || `alert-${index}`;
  const time = pick(raw, ['createdTime', 'detectionTimestamp', 'detectionTime', 'createTime', 'eventTime']);
  const parsed = time ? Date.parse(time) : NaN;
  return {
    id,
    title: pick(raw, ['detection.0.ruleName', 'ruleName', 'displayName', 'rule_name', 'name']) || `Alert ${id}`,
    time: Number.isFinite(parsed) ? parsed : null,
    severity: pick(raw, ['feedbackSummary.severityDisplay', 'detection.0.severity', 'severity']),
    text: JSON.stringify(raw).toLowerCase()
  };
};

const GRACE_BEFORE_MS = 2 * 60 * 1000; // host clocks drift a little
const MAX_SPAN_MS = 7 * 24 * 60 * 60 * 1000;

// Scores one executed test against the alerts read from SecOps (pure, so it
// can be tested without SecOps).
export const scoreTest = (
  test: { techniqueCode: string; executedAt: number; expected: IExpectedRule[] },
  alerts: IAlert[],
  options: { host: string | null; windowMs: number; now: number }
): { result: BasResult; matches: IMatchedAlert[]; latencySec: number | null } => {
  const { host, windowMs, now } = options;
  const start = test.executedAt - GRACE_BEFORE_MS;
  const end = test.executedAt + windowMs;
  const matches: IMatchedAlert[] = [];
  for (const alert of alerts) {
    if (alert.time !== null && (alert.time < start || alert.time > end)) continue;
    const byRule = test.expected.some(
      (rule) =>
        (rule.chronicleRuleId && alert.text.includes(rule.chronicleRuleId.toLowerCase())) ||
        (rule.ruleName && rule.ruleName.length >= 4 && alert.text.includes(rule.ruleName.toLowerCase())) ||
        alert.title.toLowerCase() === rule.useCaseName.toLowerCase()
    );
    const hostConfirmed = !!host && alert.text.includes(host);
    const byTechnique = alert.text.includes(test.techniqueCode.toLowerCase()) && (!host || hostConfirmed);
    if (!byRule && !byTechnique) continue;
    matches.push({
      id: alert.id,
      title: alert.title,
      time: alert.time ? new Date(alert.time).toISOString() : null,
      severity: alert.severity,
      kind: byRule ? 'rule' : 'technique',
      hostConfirmed
    });
  }
  matches.sort((a, b) => Number(b.kind === 'rule') - Number(a.kind === 'rule') || Number(b.hostConfirmed) - Number(a.hostConfirmed));
  const ruleHits = matches.filter((match) => match.kind === 'rule');
  let result: BasResult;
  if (ruleHits.length) result = 'validated';
  else if (matches.length) result = 'detected_other';
  else if (now < end) result = 'waiting';
  else result = test.expected.length ? 'missed' : 'gap';
  const times = (ruleHits.length ? ruleHits : matches).map((match) => (match.time ? Date.parse(match.time) : NaN)).filter(Number.isFinite);
  const first = times.length ? Math.min(...times) : NaN;
  return {
    result,
    matches,
    latencySec: Number.isFinite(first) ? Math.max(0, Math.round((first - test.executedAt) / 1000)) : null
  };
};

// Reads the SecOps alerts around each executed test and scores it. Manual
// results are kept. Never writes anything to SecOps.
export const verifyRun = async (runId: string): Promise<{ message: string }> => {
  const run = await prisma.basRuns.findFirst({
    where: { id: runId, deletedAt: null },
    include: { tests: true }
  });
  if (!run) throw new ApiError(404, 'Validation run not found.');
  const now = Date.now();
  const windowMs = run.windowMinutes * 60 * 1000;
  const toCheck = run.tests.filter((test) => test.status === 'executed' && test.executedAt && test.resultSource !== 'manual');
  if (!toCheck.length) throw new ApiError(400, 'Mark at least one test as executed first.');

  // Merge the test windows into as few alert queries as possible.
  const windows = toCheck
    .map((test) => ({ start: test.executedAt!.getTime() - GRACE_BEFORE_MS, end: Math.min(now, test.executedAt!.getTime() + windowMs) }))
    .sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const window of windows) {
    const last = merged[merged.length - 1];
    if (last && window.start <= last.end && window.end - last.start <= MAX_SPAN_MS) last.end = Math.max(last.end, window.end);
    else merged.push({ ...window });
  }
  if (merged.length > 20) throw new ApiError(400, 'The tests are spread over too many days. Split them into separate runs.');

  const target = await getSecopsTarget(run.customerId);
  const alerts: IAlert[] = [];
  const seen = new Set<string>();
  for (const window of merged) {
    const result = await callSecops(target, 'listAlerts', {
      startTime: new Date(window.start).toISOString(),
      endTime: new Date(window.end).toISOString(),
      hoursBack: Math.max(1, Math.ceil((now - window.start) / 3_600_000)),
      maxAlerts: 1000
    });
    findList(result, ['alerts', 'alertList', 'securityAlerts', 'items']).forEach((raw, index) => {
      const alert = toAlert(raw, alerts.length + index);
      if (seen.has(alert.id)) return;
      seen.add(alert.id);
      alerts.push(alert);
    });
  }

  const host = run.hostName?.trim().toLowerCase() || null;
  const counts: Record<string, number> = {};
  for (const test of toCheck) {
    const scored = scoreTest(
      { techniqueCode: test.techniqueCode, executedAt: test.executedAt!.getTime(), expected: parseJson<IExpectedRule[]>(test.expectedRules, []) },
      alerts,
      { host, windowMs, now }
    );
    await prisma.basRunTests.update({
      where: { id: test.id },
      data: {
        result: scored.result,
        resultSource: 'auto',
        matchedAlerts: JSON.stringify(scored.matches.slice(0, 10)),
        latencySec: scored.latencySec,
        verifiedAt: new Date()
      }
    });
    counts[scored.result] = (counts[scored.result] ?? 0) + 1;
  }

  const summary = Object.entries(counts)
    .map(([result, count]) => `${count} ${result.replace('_', ' ')}`)
    .join(', ');
  const message = `Checked ${alerts.length} SecOps alert(s) for ${toCheck.length} test(s): ${summary}.`;
  await prisma.basRuns.update({ where: { id: run.id }, data: { verifiedAt: new Date(), verifyMessage: message } });
  return { message };
};

export const parseJson = <T>(text: string | null | undefined, fallback: T): T => {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
};

// Shape sent to the browser.
export const serializeTest = (test: Awaited<ReturnType<typeof prisma.basRunTests.findFirstOrThrow>>) => ({
  id: test.id,
  sortOrder: test.sortOrder,
  techniqueCode: test.techniqueCode,
  techniqueName: test.techniqueName,
  tactic: test.tactic,
  atomicGuid: test.atomicGuid,
  atomicName: test.atomicName,
  description: test.description,
  executor: test.executor,
  elevationRequired: test.elevationRequired,
  command: test.command,
  cleanupCommand: test.cleanupCommand,
  prereqs: parseJson<IAtomicPrereq[]>(test.prereqs, []),
  warnings: parseJson<string[]>(test.warnings, []),
  expectedRules: parseJson<IExpectedRule[]>(test.expectedRules, []),
  status: test.status,
  executedAt: test.executedAt?.toISOString() ?? null,
  result: test.result,
  resultSource: test.resultSource,
  matchedAlerts: parseJson<IMatchedAlert[]>(test.matchedAlerts, []),
  latencySec: test.latencySec,
  notes: test.notes,
  verifiedAt: test.verifiedAt?.toISOString() ?? null
});

export const summarizeTests = (tests: { status: string; result: string }[]) => {
  const scored = tests.filter((test) => ['validated', 'detected_other', 'missed', 'gap'].includes(test.result));
  const detected = scored.filter((test) => test.result === 'validated' || test.result === 'detected_other').length;
  return {
    total: tests.length,
    executed: tests.filter((test) => test.status === 'executed').length,
    validated: tests.filter((test) => test.result === 'validated').length,
    detectedOther: tests.filter((test) => test.result === 'detected_other').length,
    missed: tests.filter((test) => test.result === 'missed').length,
    gap: tests.filter((test) => test.result === 'gap').length,
    waiting: tests.filter((test) => test.result === 'waiting').length,
    detectionRate: scored.length ? Math.round((detected / scored.length) * 100) : null
  };
};
