import { getAbuseIpdbKey, abuseIpdbAxios, getMispConfig } from '@/utils/integrations';
import { mispErrorMessage, mispEventUrl, readableTag, searchMispAttributes } from '@/utils/misp';
import prisma from '@/utils/prisma';
import {
  FEED_SOURCES,
  fetchEpss,
  IFeedHit,
  lookupCves,
  lookupDomain,
  lookupIp,
  lookupUrl,
  valueHash
} from '@/utils/threat-feeds';
import axios from 'axios';
import 'server-only';

// IP / domain / URL / CVE check: runs every source AgenticSOC has and scores the
// result. "quick" only uses what AgenticSOC already holds (downloaded feeds, MISP,
// AgenticSOC threat intel, AbuseIPDB). "deep" also asks public services
// (Shodan InternetDB, GreyNoise, SANS ISC, ipinfo, DNS, RDAP, crt.sh,
// FIRST EPSS, CVE.org, PoC-in-GitHub), which receive the checked value, and
// pivots from a domain or URL to its IP address.

export type IocType = 'ip' | 'domain' | 'url' | 'cve';
export type CheckMode = 'quick' | 'deep';
export type ModuleVerdict = 'malicious' | 'suspicious' | 'clean' | 'info' | 'error' | 'skipped';
export type Verdict = 'malicious' | 'suspicious' | 'clean' | 'unknown';
export type ModuleCategory = 'reputation' | 'malware' | 'infra' | 'vuln';

export interface IModuleResult {
  id: string;
  name: string;
  category: ModuleCategory;
  verdict: ModuleVerdict;
  score: number | null;
  summary: string;
  fields: { label: string; value: string }[];
  items: string[];
  link: string | null;
  pivot: string | null; // the value this module checked when it is not the target
  external: boolean; // the value was sent to this service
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
  type: IocType;
  value: string;
  mode: CheckMode;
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
  graph: { nodes: { id: string; label: string; sub: string; type: string; risk: 'critical' | 'suspicious' | 'infra' | 'clean' }[]; edges: { from: string; to: string; label: string }[] };
}

// ===== Input =====

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}$/i;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i;
const CVE = /^CVE-\d{4}-\d{4,}$/i;

// "hxxps://evil[.]com/x" -> "https://evil.com/x"
export const refang = (raw: string): string =>
  raw
    .trim()
    .replace(/^hxxp/i, 'http')
    .replace(/\[\.\]|\(\.\)|\{\.\}|\[dot\]/gi, '.')
    .replace(/\[:\]/g, ':')
    .replace(/\[\/\/\]/g, '//');

export const detectType = (raw: string): { type: IocType; value: string } | null => {
  const value = refang(raw);
  if (!value || value.length > 1000) return null;
  if (CVE.test(value)) return { type: 'cve', value: value.toUpperCase() };
  if (IPV4.test(value) && value.split('.').every((p) => Number(p) <= 255)) return { type: 'ip', value };
  if (IPV6.test(value)) return { type: 'ip', value: value.toLowerCase() };
  if (/^https?:\/\//i.test(value)) {
    try {
      new URL(value);
      return { type: 'url', value };
    } catch {
      return null;
    }
  }
  const host = value.toLowerCase().replace(/\.$/, '');
  if (DOMAIN.test(host)) return { type: 'domain', value: host };
  return null;
};

export const isPrivateIp = (ip: string): boolean =>
  /^(10\.|127\.|0\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|23\d\.|24\d\.|25[0-5]\.)/.test(ip) ||
  /^(::1|fe80:|fc|fd)/i.test(ip);

// ===== Helpers =====

const UA = { 'User-Agent': 'AgenticSOC-IOC-Check/1.0' };
const http = axios.create({ timeout: 20_000, headers: UA });
const errText = (error: unknown): string =>
  axios.isAxiosError(error)
    ? error.response?.status
      ? `HTTP ${error.response.status}`
      : error.code === 'ECONNABORTED'
        ? 'timed out'
        : (error.code ?? error.message)
    : error instanceof Error
      ? error.message
      : String(error);

const base = (id: string, name: string, category: ModuleCategory, external: boolean, pivot: string | null = null): IModuleResult => ({
  id,
  name,
  category,
  verdict: 'info',
  score: null,
  summary: '',
  fields: [],
  items: [],
  link: null,
  pivot,
  external,
  ms: 0,
  raw: null
});

const timed = async (module: IModuleResult, run: (m: IModuleResult) => Promise<void>): Promise<IModuleResult> => {
  const started = Date.now();
  try {
    await run(module);
  } catch (error) {
    module.verdict = 'error';
    module.score = null;
    module.summary = `Lookup failed: ${errText(error)}`;
  }
  module.ms = Date.now() - started;
  return module;
};

const trimRaw = (value: unknown): unknown => {
  const text = JSON.stringify(value ?? null);
  return text.length > 6000 ? `${text.slice(0, 6000)}…` : value;
};

const fmtDate = (value: unknown): string => {
  if (!value) return '-';
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString().slice(0, 10);
};

// ===== Feed modules (local, nothing sent) =====

const feedModules = async (hits: IFeedHit[], sourceIds: string[], pivot: string | null): Promise<IModuleResult[]> => {
  const synced = await prisma.tiFeedSources.findMany({ where: { id: { in: sourceIds }, lastStatus: 'ok' } });
  return FEED_SOURCES.filter((s) => sourceIds.includes(s.id) && synced.some((x) => x.id === s.id)).map((source) => {
    const module = base(`feed:${source.id}`, source.name, source.group === 'c2' || source.group === 'url' ? 'malware' : 'reputation', false, pivot);
    module.link = source.url;
    const found = hits.filter((h) => h.source === source.id);
    if (!found.length) {
      module.verdict = 'clean';
      module.score = 0;
      module.summary = 'Not listed.';
      return module;
    }
    const first = found[0];
    module.verdict = source.verdict === 'info' ? 'info' : source.verdict;
    module.score = source.score;
    const malware = [...new Set(found.map((h) => String(h.meta.malware ?? '')).filter(Boolean))];
    module.summary = `Listed${first.kind === 'cidr' ? ` in netblock ${first.value}` : ''}${first.title ? `: ${first.title}` : ''}${
      found.length > 1 ? ` (${found.length} entries)` : ''
    }.`;
    module.fields = [
      ...(malware.length ? [{ label: 'Malware', value: malware.join(', ') }] : []),
      ...(first.meta.port ? [{ label: 'Port', value: String(first.meta.port) }] : []),
      ...(first.meta.status ? [{ label: 'Status', value: String(first.meta.status) }] : []),
      { label: 'First seen', value: fmtDate(first.publishedAt ?? first.firstSeen) }
    ];
    module.items = found.slice(0, 10).map((h) => h.value);
    module.raw = trimRaw(found.slice(0, 5).map((h) => ({ value: h.value, title: h.title, meta: h.meta })));
    return module;
  });
};

// ===== MISP and AgenticSOC threat intel (local / own) =====

const mispModule = async (value: string, pivot: string | null): Promise<IModuleResult | null> => {
  const config = await getMispConfig();
  if (!config) return null;
  return timed(base('misp', 'MISP', 'reputation', false, pivot), async (m) => {
    m.link = config.url;
    try {
      const attributes = await searchMispAttributes(config, [value]);
      const events = new Map<string, string>();
      const tags = new Set<string>();
      for (const a of attributes) {
        const id = a.Event?.id ?? a.event_id;
        if (id) events.set(id, a.Event?.info ?? `Event ${id}`);
        for (const tag of a.Tag ?? []) if (!/^tlp:|^pap:/i.test(tag.name)) tags.add(readableTag(tag.name));
      }
      if (!events.size) {
        m.verdict = 'clean';
        m.score = 0;
        m.summary = 'No MISP event holds this value.';
        return;
      }
      m.verdict = attributes.some((a) => a.to_ids) ? 'malicious' : 'suspicious';
      m.score = m.verdict === 'malicious' ? 85 : 60;
      m.summary = `In ${events.size} MISP event(s).`;
      m.fields = [{ label: 'Events', value: String(events.size) }, ...(tags.size ? [{ label: 'Tags', value: [...tags].slice(0, 8).join(', ') }] : [])];
      m.items = [...events.entries()].slice(0, 8).map(([id, info]) => `${info} (${mispEventUrl(config, id)})`);
    } catch (error) {
      throw new Error(mispErrorMessage(error));
    }
  });
};

const demcModule = async (value: string, pivot: string | null): Promise<IModuleResult> =>
  timed(base('demc-ti', 'AgenticSOC threat intel', 'reputation', false, pivot), async (m) => {
    const rows = await prisma.tiIocs.findMany({
      where: { value },
      select: { article: { select: { id: true, title: true, priority: true } } },
      take: 20
    });
    if (!rows.length) {
      m.verdict = 'clean';
      m.score = 0;
      m.summary = 'Not in any AgenticSOC threat intel article.';
      return;
    }
    m.verdict = 'suspicious';
    m.score = 65;
    m.summary = `Named as an IOC in ${rows.length} threat intel article(s).`;
    m.items = rows.slice(0, 8).map((r) => r.article.title);
    m.link = '/demc/threat-intel/overview';
  });

// ===== IP modules =====

interface IIpContext {
  ports: number[];
  hostnames: string[];
  cves: string[];
  tags: string[];
  cpes: string[];
  geo: IIocCheckResult['geo'];
  skip: SkipModule[];
}

// Modules a caller can leave out: AbuseIPDB has a small daily quota, and MISP
// data must not reach the AI chat.
export type SkipModule = 'abuseipdb' | 'misp';

const abuseModule = async (ip: string, pivot: string | null): Promise<IModuleResult | null> => {
  const key = await getAbuseIpdbKey();
  if (!key) return null;
  return timed(base('abuseipdb', 'AbuseIPDB', 'reputation', true, pivot), async (m) => {
    const d = (await abuseIpdbAxios(key).get('check', { params: { ipAddress: ip, maxAgeInDays: 90, verbose: true } })).data.data as Record<
      string,
      unknown
    >;
    const score = Number(d.abuseConfidenceScore ?? 0);
    m.score = score;
    m.verdict = score >= 75 ? 'malicious' : score >= 25 ? 'suspicious' : 'clean';
    m.summary = `Abuse confidence ${score}% from ${d.totalReports ?? 0} report(s) by ${d.numDistinctUsers ?? 0} user(s).`;
    m.fields = [
      { label: 'Confidence', value: `${score}%` },
      { label: 'Reports', value: String(d.totalReports ?? 0) },
      { label: 'ISP', value: String(d.isp ?? '-') },
      { label: 'Usage', value: String(d.usageType ?? '-') },
      { label: 'Last report', value: fmtDate(d.lastReportedAt) }
    ];
    m.link = `https://www.abuseipdb.com/check/${ip}`;
    m.raw = trimRaw({ ...d, reports: undefined });
    // Keep the old AbuseIPDB table (Bulk tab) in step.
    const payload = {
      score,
      report: Number(d.totalReports ?? 0),
      isp: String(d.isp ?? '').slice(0, 100),
      countryCode: String(d.countryCode ?? '').slice(0, 10),
      countryName: String(d.countryName ?? '').slice(0, 100),
      isTor: !!d.isTor,
      usageType: String(d.usageType ?? '').slice(0, 100)
    };
    const known = await prisma.ips.findFirst({ where: { ipAddress: ip, deletedAt: null }, select: { id: true } });
    await (known
      ? prisma.ips.update({ where: { id: known.id }, data: payload })
      : prisma.ips.create({ data: { ipAddress: ip, ipVersion: ip.includes(':') ? 6 : 4, ...payload } })
    ).catch(() => undefined);
  });
};

const INTERESTING_TAGS = /c2|malware|compromised|botnet|scanner|honeypot|tor|proxy|vpn|eol|self-signed|database|ics|cryptocurrency/i;

const internetDbModule = (ip: string, ctx: IIpContext, pivot: string | null): Promise<IModuleResult> =>
  timed(base('internetdb', 'Shodan InternetDB', 'infra', true, pivot), async (m) => {
    m.link = `https://www.shodan.io/host/${ip}`;
    try {
      const d = (await http.get(`https://internetdb.shodan.io/${ip}`)).data as {
        ports?: number[];
        hostnames?: string[];
        vulns?: string[];
        tags?: string[];
        cpes?: string[];
      };
      ctx.ports.push(...(d.ports ?? []));
      ctx.hostnames.push(...(d.hostnames ?? []));
      ctx.cves.push(...(d.vulns ?? []));
      ctx.tags.push(...(d.tags ?? []));
      ctx.cpes.push(...(d.cpes ?? []));
      const bad = (d.tags ?? []).filter((t) => /c2|malware|compromised|botnet/i.test(t));
      m.verdict = bad.length ? 'malicious' : (d.vulns ?? []).length ? 'suspicious' : 'info';
      m.score = bad.length ? 80 : (d.vulns ?? []).length ? 35 : 0;
      m.summary = `${(d.ports ?? []).length} open port(s) and ${(d.vulns ?? []).length} CVE(s) indexed.`;
      m.fields = [
        { label: 'Open ports', value: (d.ports ?? []).join(', ') || '-' },
        { label: 'CVEs', value: String((d.vulns ?? []).length) },
        { label: 'Hostnames', value: String((d.hostnames ?? []).length) },
        { label: 'Tags', value: (d.tags ?? []).join(', ') || '-' }
      ];
      m.items = [...(d.cpes ?? []).slice(0, 6), ...(d.hostnames ?? []).slice(0, 6)];
      m.raw = trimRaw(d);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        m.verdict = 'clean';
        m.score = 0;
        m.summary = 'Not indexed: no open ports seen.';
        return;
      }
      throw error;
    }
  });

const greyNoiseModule = (ip: string, pivot: string | null): Promise<IModuleResult> =>
  timed(base('greynoise', 'GreyNoise Community', 'reputation', true, pivot), async (m) => {
    m.link = `https://viz.greynoise.io/ip/${ip}`;
    const response = await http.get(`https://api.greynoise.io/v3/community/${ip}`, { validateStatus: (s) => s === 200 || s === 404 });
    const d = response.data as { noise?: boolean; riot?: boolean; classification?: string; name?: string; last_seen?: string; message?: string };
    m.raw = trimRaw(d);
    if (response.status === 404 || (!d.noise && !d.riot)) {
      m.verdict = 'clean';
      m.score = 0;
      m.summary = 'Not seen scanning the internet.';
      return;
    }
    if (d.riot) {
      m.verdict = 'clean';
      m.score = 0;
      m.summary = `Known benign service${d.name ? `: ${d.name}` : ''}.`;
    } else {
      m.verdict = d.classification === 'malicious' ? 'malicious' : 'suspicious';
      m.score = d.classification === 'malicious' ? 75 : 40;
      m.summary = `Seen scanning the internet (${d.classification ?? 'unknown'}).`;
    }
    m.fields = [
      { label: 'Classification', value: d.classification ?? '-' },
      { label: 'Name', value: d.name ?? '-' },
      { label: 'Last seen', value: d.last_seen ?? '-' }
    ];
  });

const iscModule = (ip: string, pivot: string | null): Promise<IModuleResult> =>
  timed(base('sans-isc', 'SANS ISC DShield', 'reputation', true, pivot), async (m) => {
    m.link = `https://isc.sans.edu/ipinfo/${ip}`;
    const d = ((await http.get(`https://isc.sans.edu/api/ip/${ip}?json`)).data as { ip?: Record<string, unknown> }).ip ?? {};
    const reports = Number(d.count ?? 0);
    const attacks = Number(d.attacks ?? 0);
    m.raw = trimRaw(d);
    if (!reports && !attacks) {
      m.verdict = 'clean';
      m.score = 0;
      m.summary = 'No attacks reported by DShield sensors.';
      return;
    }
    m.verdict = attacks >= 50 || reports >= 100 ? 'malicious' : 'suspicious';
    m.score = m.verdict === 'malicious' ? 70 : 40;
    m.summary = `${reports} report(s) and ${attacks} target(s) attacked.`;
    m.fields = [
      { label: 'Reports', value: String(reports) },
      { label: 'Targets', value: String(attacks) },
      { label: 'First seen', value: String(d.mindate ?? '-') },
      { label: 'Last seen', value: String(d.maxdate ?? '-') }
    ];
  });

const geoModule = (ip: string, ctx: IIpContext, pivot: string | null): Promise<IModuleResult> =>
  timed(base('ipinfo', 'ipinfo.io geolocation & ASN', 'infra', true, pivot), async (m) => {
    m.link = `https://ipinfo.io/${ip}`;
    const d = (await http.get(`https://ipinfo.io/${ip}/json`)).data as Record<string, string>;
    const [asn, ...org] = (d.org ?? '').split(' ');
    ctx.geo = { country: d.country ?? null, city: d.city ?? null, org: org.join(' ') || null, asn: asn || null, hostname: d.hostname ?? null };
    if (d.hostname) ctx.hostnames.push(d.hostname);
    m.verdict = 'info';
    m.score = null;
    m.summary = [d.city, d.region, d.country].filter(Boolean).join(', ') || 'No location.';
    m.fields = [
      { label: 'ASN', value: asn || '-' },
      { label: 'Organisation', value: org.join(' ') || '-' },
      { label: 'Country', value: d.country ?? '-' },
      { label: 'Reverse DNS', value: d.hostname ?? '-' }
    ];
    m.raw = trimRaw(d);
  });

const IP_FEEDS = ['feodo', 'sslbl', 'threatfox', 'spamhaus-drop', 'et-compromised', 'cins', 'blocklist-de', 'tor-exit'];

const ipModules = async (ip: string, mode: CheckMode, ctx: IIpContext, pivot: string | null): Promise<IModuleResult[]> => {
  if (isPrivateIp(ip)) {
    const m = base('private', 'Private address', 'infra', false, pivot);
    m.summary = 'Private or reserved address: internal, not checked against internet sources.';
    return [m];
  }
  const tasks: Promise<IModuleResult | IModuleResult[] | null>[] = [
    lookupIp(ip).then((hits) => feedModules(hits, IP_FEEDS, pivot)),
    ctx.skip.includes('misp') ? Promise.resolve(null) : mispModule(ip, pivot),
    demcModule(ip, pivot),
    ctx.skip.includes('abuseipdb') ? Promise.resolve(null) : abuseModule(ip, pivot)
  ];
  if (mode === 'deep') tasks.push(internetDbModule(ip, ctx, pivot), greyNoiseModule(ip, pivot), iscModule(ip, pivot), geoModule(ip, ctx, pivot));
  const done = await Promise.all(tasks);
  return done.flatMap((m) => (Array.isArray(m) ? m : m ? [m] : []));
};

// ===== Domain / URL modules =====

const resolveDns = async (name: string): Promise<string[]> => {
  const out: string[] = [];
  for (const type of ['A', 'AAAA']) {
    const d = (await http.get('https://dns.google/resolve', { params: { name, type } })).data as { Answer?: { type: number; data: string }[] };
    for (const a of d.Answer ?? []) if (a.type === 1 || a.type === 28) out.push(a.data);
  }
  return [...new Set(out)];
};

let rdapBootstrap: { at: number; services: [string[], string[]][] } | null = null;
const rdapFor = async (domain: string): Promise<string | null> => {
  if (!rdapBootstrap || Date.now() - rdapBootstrap.at > 86_400_000) {
    const d = (await http.get('https://data.iana.org/rdap/dns.json')).data as { services: [string[], string[]][] };
    rdapBootstrap = { at: Date.now(), services: d.services };
  }
  const tld = domain.split('.').pop() ?? '';
  const service = rdapBootstrap.services.find((s) => s[0].includes(tld));
  return service ? service[1][0].replace(/\/?$/, '/') : null;
};

const registrable = (host: string): string => {
  const parts = host.split('.');
  const twoLevel = /^(co|com|net|org|gov|ac|or|go|edu|web|my|biz|sch)$/i.test(parts[parts.length - 2] ?? '') && parts.length > 2;
  return parts.slice(twoLevel ? -3 : -2).join('.');
};

const domainModules = async (
  domain: string,
  mode: CheckMode,
  ctx: IIpContext,
  resolved: string[],
  pivot: string | null
): Promise<IModuleResult[]> => {
  const tasks: Promise<IModuleResult | IModuleResult[] | null>[] = [
    lookupDomain(domain).then((hits) => feedModules(hits, ['openphish', 'urlhaus', 'threatfox'], pivot)),
    ctx.skip.includes('misp') ? Promise.resolve(null) : mispModule(domain, pivot),
    demcModule(domain, pivot)
  ];
  if (mode === 'deep') {
    tasks.push(
      timed(base('dns', 'DNS resolution (Google DNS)', 'infra', true, pivot), async (m) => {
        const ips = await resolveDns(domain);
        resolved.push(...ips);
        m.verdict = 'info';
        m.summary = ips.length ? `Resolves to ${ips.length} address(es).` : 'Does not resolve (no A/AAAA record).';
        m.fields = [{ label: 'Addresses', value: ips.join(', ') || '-' }];
        m.items = ips;
      }),
      timed(base('rdap', 'RDAP registration', 'infra', true, pivot), async (m) => {
        const root = registrable(domain);
        const server = await rdapFor(root);
        if (!server) {
          m.verdict = 'skipped';
          m.summary = 'No RDAP server for this top-level domain.';
          return;
        }
        const d = (await http.get(`${server}domain/${root}`)).data as {
          events?: { eventAction: string; eventDate: string }[];
          entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, string][]] }[];
        };
        const created = d.events?.find((e) => e.eventAction === 'registration')?.eventDate;
        const expires = d.events?.find((e) => e.eventAction === 'expiration')?.eventDate;
        const registrar = d.entities
          ?.find((e) => e.roles?.includes('registrar'))
          ?.vcardArray?.[1]?.find((v) => v[0] === 'fn')?.[3];
        const ageDays = created ? Math.floor((Date.now() - new Date(created).getTime()) / 86_400_000) : null;
        m.verdict = ageDays !== null && ageDays < 30 ? 'suspicious' : 'info';
        m.score = ageDays !== null && ageDays < 30 ? 45 : null;
        m.summary = ageDays !== null ? `${root} was registered ${ageDays} day(s) ago.` : 'No registration date.';
        m.fields = [
          { label: 'Registered', value: fmtDate(created) },
          { label: 'Expires', value: fmtDate(expires) },
          { label: 'Registrar', value: registrar ?? '-' },
          { label: 'Age (days)', value: ageDays === null ? '-' : String(ageDays) }
        ];
        m.link = `${server}domain/${root}`;
        if (ageDays !== null && ageDays < 30) ctx.tags.push('newly-registered');
      }),
      timed(base('crtsh', 'crt.sh certificate transparency', 'infra', true, pivot), async (m) => {
        const root = registrable(domain);
        const d = (await axios.get(`https://crt.sh/?q=${encodeURIComponent(`%.${root}`)}&output=json`, { timeout: 25_000, headers: UA }))
          .data as { name_value: string }[];
        const names = [...new Set(d.flatMap((r) => r.name_value.split('\n')).map((n) => n.toLowerCase().replace(/^\*\./, '')))].filter(
          (n) => n !== root
        );
        ctx.hostnames.push(...names.slice(0, 20));
        m.verdict = 'info';
        m.summary = `${d.length} certificate(s), ${names.length} sub-domain(s).`;
        m.fields = [
          { label: 'Certificates', value: String(d.length) },
          { label: 'Sub-domains', value: String(names.length) }
        ];
        m.items = names.slice(0, 15);
        m.link = `https://crt.sh/?q=${root}`;
      })
    );
  }
  const done = await Promise.all(tasks);
  return done.flatMap((m) => (Array.isArray(m) ? m : m ? [m] : []));
};

// ===== CVEs =====

const cvssOf = (record: Record<string, unknown>): { score: number | null; severity: string | null } => {
  const containers = record.containers as { cna?: { metrics?: Record<string, { baseScore?: number; baseSeverity?: string }>[] }; adp?: { metrics?: Record<string, { baseScore?: number; baseSeverity?: string }>[] }[] };
  const metrics = [...(containers?.cna?.metrics ?? []), ...(containers?.adp ?? []).flatMap((a) => a.metrics ?? [])];
  for (const key of ['cvssV4_0', 'cvssV3_1', 'cvssV3_0', 'cvssV2_0']) {
    const m = metrics.find((x) => x[key])?.[key];
    if (m?.baseScore !== undefined) return { score: m.baseScore, severity: m.baseSeverity ?? null };
  }
  return { score: null, severity: null };
};

export const enrichCves = async (ids: string[], deep: boolean): Promise<ICveInfo[]> => {
  const list = [...new Set(ids.map((c) => c.toUpperCase()))].slice(0, 12);
  if (!list.length) return [];
  const kev = await lookupCves(list);
  const epss = deep ? await fetchEpss(list) : new Map<string, { epss: number; percentile: number }>();
  return Promise.all(
    list.map(async (id): Promise<ICveInfo> => {
      const k = kev.get(id);
      const info: ICveInfo = {
        id,
        title: k?.title ?? null,
        description: k?.description ?? null,
        cvss: null,
        severity: null,
        epss: epss.get(id)?.epss ?? (k?.meta.epss as number | null) ?? null,
        percentile: epss.get(id)?.percentile ?? (k?.meta.percentile as number | null) ?? null,
        kev: !!k,
        kevAdded: k?.publishedAt ? k.publishedAt.toISOString().slice(0, 10) : null,
        kevDue: (k?.meta.dueDate as string) ?? null,
        kevAction: (k?.meta.action as string) ?? null,
        ransomware: !!k?.meta.ransomware,
        pocCount: 0,
        pocs: []
      };
      if (!deep) return info;
      await Promise.all([
        http
          .get(`https://cveawg.mitre.org/api/cve/${id}`)
          .then((r) => {
            const record = r.data as Record<string, unknown>;
            const cna = (record.containers as { cna?: { title?: string; descriptions?: { lang: string; value: string }[] } })?.cna;
            info.title = info.title ?? cna?.title ?? null;
            info.description = cna?.descriptions?.find((d) => d.lang.startsWith('en'))?.value ?? info.description;
            const cvss = cvssOf(record);
            info.cvss = cvss.score;
            info.severity = cvss.severity;
          })
          .catch(() => undefined),
        http
          .get('https://poc-in-github.motikan2010.net/api/v1/', { params: { cve_id: id } })
          .then((r) => {
            const pocs = ((r.data as { pocs?: Record<string, string>[] }).pocs ?? [])
              .map((p) => ({ name: p.full_name ?? p.name, url: p.html_url, stars: Number(p.stargazers_count ?? 0), description: p.description ?? '' }))
              .sort((a, b) => b.stars - a.stars);
            info.pocCount = pocs.length;
            info.pocs = pocs.slice(0, 6);
          })
          .catch(() => undefined)
      ]);
      return info;
    })
  );
};

const cveModules = (cves: ICveInfo[], pivot: string | null, deep: boolean): IModuleResult[] => {
  if (!cves.length) return [];
  const kev = cves.filter((c) => c.kev);
  const k = base('cve:kev', 'CISA KEV catalog', 'vuln', false, pivot);
  k.verdict = kev.length ? 'suspicious' : 'clean';
  k.score = kev.length ? 50 : 0;
  k.summary = kev.length ? `${kev.length} CVE(s) actively exploited in the wild (CISA KEV).` : 'No CVE in the CISA KEV catalog.';
  k.fields = [
    { label: 'KEV hits', value: String(kev.length) },
    { label: 'Ransomware linked', value: String(kev.filter((c) => c.ransomware).length) },
    { label: 'Checked CVEs', value: String(cves.length) }
  ];
  k.items = kev.map((c) => `${c.id}${c.title ? ` (${c.title})` : ''}`);
  k.link = 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog';
  const out = [k];
  if (!deep) return out;
  const peak = Math.max(...cves.map((c) => c.epss ?? 0));
  const e = base('cve:epss', 'FIRST.org EPSS', 'vuln', true, pivot);
  e.verdict = peak >= 0.5 ? 'suspicious' : 'info';
  e.score = peak >= 0.5 ? 40 : null;
  e.summary = `Peak 30-day exploitation probability ${(peak * 100).toFixed(2)}% across ${cves.length} CVE(s).`;
  e.items = cves
    .filter((c) => c.epss !== null)
    .sort((a, b) => (b.epss ?? 0) - (a.epss ?? 0))
    .slice(0, 6)
    .map((c) => `${c.id}: ${((c.epss ?? 0) * 100).toFixed(2)}%`);
  e.link = 'https://www.first.org/epss/';
  const pocTotal = cves.reduce((n, c) => n + c.pocCount, 0);
  const p = base('cve:poc', 'PoC-in-GitHub', 'vuln', true, pivot);
  p.verdict = pocTotal ? 'suspicious' : 'clean';
  p.score = pocTotal ? 35 : 0;
  p.summary = `${pocTotal} public exploit PoC repo(s) across ${cves.filter((c) => c.pocCount).length}/${cves.length} CVE(s).`;
  p.items = cves.filter((c) => c.pocCount).map((c) => `${c.id}: ${c.pocCount} repo(s)${c.pocs[0] ? ` (top ★${c.pocs[0].stars})` : ''}`);
  p.link = 'https://github.com/nomi-sec/PoC-in-GitHub';
  return [...out, e, p];
};

// ===== Outputs: hunting queries, rules, block commands, MITRE, graph =====

const esc = (value: string): string => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const reEsc = (value: string): string => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const ruleName = (value: string): string =>
  `demc_ioc_${value
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)}`;

const buildHunting = (type: IocType, value: string, ip: string | null, host: string | null, ports: number[], hostnames: string[]) => {
  const q: IIocCheckResult['hunting'] = [];
  if (ip) {
    q.push({
      title: 'Network traffic to or from the IP',
      logs: 'Firewall / NetFlow / EDR network / proxy',
      description: 'Every event where the address is the source or the destination.',
      query: `principal.ip = "${ip}" OR target.ip = "${ip}"`
    });
    if (ports.length)
      q.push({
        title: 'Outbound connections to its open ports',
        logs: 'EDR network / firewall',
        description: 'Connections from your hosts to the services seen open on the address.',
        query: `target.ip = "${ip}" AND (${ports
          .slice(0, 8)
          .map((p) => `target.port = ${p}`)
          .join(' OR ')})`
      });
    q.push({
      title: 'DNS answers that point to the IP',
      logs: 'DNS resolver / Sysmon EventID 22',
      description: 'Finds other names your hosts resolved to the same address.',
      query: `network.dns.answers.data = "${ip}"`
    });
    q.push({
      title: 'Allowed connections only',
      logs: 'Firewall / proxy',
      description: 'Traffic that was not blocked: the ones to look at first.',
      query: `(principal.ip = "${ip}" OR target.ip = "${ip}") AND security_result.action = "ALLOW"`
    });
  }
  if (host) {
    q.push({
      title: 'DNS queries for the domain and its sub-domains',
      logs: 'DNS resolver / Sysmon EventID 22 / Zeek dns.log',
      description: 'Hosts that looked the name up.',
      query: `network.dns.questions.name = "${host}" OR network.dns.questions.name = /\\.${reEsc(host)}$/ nocase`
    });
    q.push({
      title: 'Web and proxy traffic to the host',
      logs: 'Proxy / web gateway / firewall URL filtering',
      description: 'HTTP host, URL and TLS SNI matches.',
      query: `target.hostname = "${host}" OR network.tls.client.server_name = "${host}" OR target.url = /${reEsc(host)}/ nocase`
    });
    const related = hostnames.filter((h) => h !== host).slice(0, 8);
    if (related.length)
      q.push({
        title: 'Related hostnames (same IP or certificate)',
        logs: 'DNS / proxy',
        description: 'Other names on the same infrastructure.',
        query: related.map((h) => `network.dns.questions.name = "${h}"`).join(' OR ')
      });
  }
  if (type === 'url')
    q.unshift({
      title: 'Exact URL',
      logs: 'Proxy / web gateway / email security',
      description: 'Requests or clicks on this exact URL.',
      query: `target.url = "${esc(value)}"`
    });
  if (type === 'cve')
    q.push({
      title: 'Vulnerability findings for the CVE',
      logs: 'Vulnerability scanner / EDR vulnerability',
      description: 'Assets reported vulnerable to the CVE.',
      query: `extensions.vulns.vulnerabilities.cve_id = "${value}"`
    });
  return q;
};

const buildRules = (type: IocType, value: string, ip: string | null, host: string | null, verdict: Verdict): IIocCheckResult['rules'] => {
  const name = ruleName(value);
  const severity = verdict === 'malicious' ? 'HIGH' : verdict === 'suspicious' ? 'MEDIUM' : 'LOW';
  const yaraEvents =
    type === 'url'
      ? `    $e.target.url = "${esc(value)}"`
      : host
        ? `    (\n      $e.network.dns.questions.name = "${host}" or\n      $e.target.hostname = "${host}" or\n      $e.network.tls.client.server_name = "${host}"\n    )`
        : ip
          ? `    ($e.principal.ip = "${ip}" or $e.target.ip = "${ip}")`
          : `    $e.extensions.vulns.vulnerabilities.cve_id = "${value}"`;
  const yaral = `rule ${name} {
  meta:
    author = "AgenticSOC IOC check"
    description = "Activity involving ${esc(value)} (verdict: ${verdict})"
    severity = "${severity}"
  events:
${yaraEvents}
  condition:
    $e
}`;
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '/');
  const sigma = host
    ? `title: AgenticSOC IOC match - ${host}
status: experimental
description: DNS query for ${host} (verdict ${verdict})
author: AgenticSOC IOC check
date: ${date}
logsource:
  category: dns_query
detection:
  selection:
    QueryName|endswith: '${host}'
  condition: selection
level: ${severity.toLowerCase()}`
    : ip
      ? `title: AgenticSOC IOC match - ${ip}
status: experimental
description: Network connection to ${ip} (verdict ${verdict})
author: AgenticSOC IOC check
date: ${date}
logsource:
  category: network_connection
detection:
  selection:
    DestinationIp: '${ip}'
  condition: selection
level: ${severity.toLowerCase()}`
      : '';
  const sid = 9_100_000 + (parseInt(valueHash(value).slice(0, 5), 16) % 90_000);
  const suricata = [
    ip ? `alert ip $HOME_NET any -> ${ip} any (msg:"AgenticSOC ${severity} traffic to ${host ?? ip}"; classtype:trojan-activity; sid:${sid}; rev:1;)` : '',
    host ? `alert dns $HOME_NET any -> any any (msg:"AgenticSOC ${severity} DNS query ${host}"; dns.query; content:"${host}"; nocase; endswith; sid:${sid + 1}; rev:1;)` : '',
    host ? `alert tls $HOME_NET any -> $EXTERNAL_NET any (msg:"AgenticSOC ${severity} TLS SNI ${host}"; tls.sni; content:"${host}"; nocase; endswith; sid:${sid + 2}; rev:1;)` : ''
  ]
    .filter(Boolean)
    .join('\n');
  const kql = host
    ? `union DnsEvents, DeviceNetworkEvents, CommonSecurityLog
| where TimeGenerated > ago(30d)
| where Name has "${host}" or RemoteUrl has "${host}" or DestinationHostName has "${host}"
| summarize Hits = count() by Computer, DeviceName, RemoteIP, RemoteUrl`
    : ip
      ? `union DeviceNetworkEvents, CommonSecurityLog
| where TimeGenerated > ago(30d)
| where RemoteIP == "${ip}" or DestinationIP == "${ip}" or SourceIP == "${ip}"
| summarize Hits = count() by DeviceName, LocalIP, RemotePort`
      : '';
  const spl = host
    ? `index=* ("${host}") earliest=-30d | stats count values(query) values(url) by src_ip, user, sourcetype`
    : ip
      ? `index=* (src_ip="${ip}" OR dest_ip="${ip}") earliest=-30d | stats count by src_ip, dest_ip, dest_port, sourcetype`
      : '';
  return { yaral, sigma, suricata, kql, spl };
};

const buildBlock = (ip: string | null, host: string | null, type: IocType, value: string): IIocCheckResult['block'] => {
  const b: IIocCheckResult['block'] = [];
  if (ip && !ip.includes(':')) {
    b.push(
      { title: 'Linux iptables', command: `sudo iptables -I INPUT -s ${ip} -j DROP && sudo iptables -I OUTPUT -d ${ip} -j REJECT` },
      { title: 'Linux nftables', command: `sudo nft add rule inet filter input ip saddr ${ip} drop\nsudo nft add rule inet filter output ip daddr ${ip} reject` },
      {
        title: 'FortiGate (FortiOS CLI)',
        command: `config firewall address\n  edit "DEMC_BLOCK_${ip}"\n    set subnet ${ip} 255.255.255.255\n  next\nend\nconfig firewall addrgrp\n  edit "DEMC_BLOCKLIST"\n    append member "DEMC_BLOCK_${ip}"\n  next\nend`
      },
      { title: 'Palo Alto (PAN-OS CLI)', command: `set address DEMC_BLOCK_${ip} ip-netmask ${ip}/32\nset address-group DEMC_BLOCKLIST static DEMC_BLOCK_${ip}` },
      { title: 'MikroTik RouterOS', command: `/ip firewall address-list add list=DEMC_BLOCK address=${ip} comment="AgenticSOC IOC check"` },
      { title: 'Windows Firewall (PowerShell)', command: `New-NetFirewallRule -DisplayName "AgenticSOC block ${ip}" -Direction Outbound -RemoteAddress ${ip} -Action Block` },
      { title: 'Cloudflare WAF expression', command: `(ip.src eq ${ip})` }
    );
  }
  if (host) {
    b.push(
      { title: 'Cloudflare Gateway / WAF', command: `(http.host eq "${host}" or ssl.sni eq "${host}")` },
      { title: 'Unbound DNS sinkhole', command: `local-zone: "${host}" always_nxdomain` },
      { title: 'BIND RPZ', command: `${host}        CNAME .\n*.${host}      CNAME .` },
      { title: 'FortiGate DNS filter', command: `config dnsfilter domain-filter\n  edit 1\n    config entries\n      edit 0\n        set domain "*${host}"\n        set action block\n      next\n    end\n  next\nend` }
    );
  }
  if (type === 'url') b.push({ title: 'Proxy URL block (Squid)', command: `acl demc_block url_regex -i ^${reEsc(value)}\nhttp_access deny demc_block` });
  return b;
};

const MITRE: Record<string, { id: string; name: string; tactic: string; defense: string }> = {
  'botnet-c2': { id: 'T1071', name: 'Application Layer Protocol', tactic: 'Command and Control', defense: 'Block the address, then find hosts that talked to it: they may be infected.' },
  phishing: { id: 'T1566.002', name: 'Phishing: Spearphishing Link', tactic: 'Initial Access', defense: 'Block the URL on the proxy and mail gateway; find users who clicked it and reset their credentials.' },
  'malware-distribution': { id: 'T1105', name: 'Ingress Tool Transfer', tactic: 'Command and Control', defense: 'Block downloads from the host; hunt for the downloaded files on endpoints.' },
  'tor-exit': { id: 'T1090.003', name: 'Proxy: Multi-hop Proxy', tactic: 'Command and Control', defense: 'Block or alert on Tor exit nodes for inbound logins and outbound traffic.' },
  'anonymizer': { id: 'T1090', name: 'Proxy', tactic: 'Command and Control', defense: 'Alert on logins from VPN or proxy services that your users do not use.' },
  'attacker-reputation': { id: 'T1595', name: 'Active Scanning', tactic: 'Reconnaissance', defense: 'Block at the perimeter; check whether any scan reached an exposed service.' },
  'brute-force': { id: 'T1110', name: 'Brute Force', tactic: 'Credential Access', defense: 'Check failed and successful logins from the address; enforce MFA and lockout.' },
  'compromised-host': { id: 'T1584', name: 'Compromise Infrastructure', tactic: 'Resource Development', defense: 'Treat traffic with the host as hostile even if the owner is legitimate.' },
  'cisa-kev-exploited': { id: 'T1190', name: 'Exploit Public-Facing Application', tactic: 'Initial Access', defense: 'Patch the CVEs on your own exposed systems first, especially CISA KEV and high EPSS ones.' },
  'newly-registered': { id: 'T1583.001', name: 'Acquire Infrastructure: Domains', tactic: 'Resource Development', defense: 'Block or warn on domains registered in the last 30 days.' },
  'drop-listed': { id: 'T1583', name: 'Acquire Infrastructure', tactic: 'Resource Development', defense: 'Drop all traffic to and from the netblock at the edge.' }
};

const buildGraph = (
  type: IocType,
  value: string,
  ip: string | null,
  ctx: IIpContext,
  cves: ICveInfo[],
  malware: string[],
  mitre: IIocCheckResult['mitre'],
  verdict: Verdict
): IIocCheckResult['graph'] => {
  const nodes: IIocCheckResult['graph']['nodes'] = [];
  const edges: IIocCheckResult['graph']['edges'] = [];
  const risk = verdict === 'malicious' ? 'critical' : verdict === 'suspicious' ? 'suspicious' : verdict === 'clean' ? 'clean' : 'infra';
  const add = (id: string, label: string, sub: string, t: string, r: IIocCheckResult['graph']['nodes'][number]['risk'], from: string, edge: string) => {
    if (!nodes.some((n) => n.id === id)) nodes.push({ id, label, sub, type: t, risk: r });
    edges.push({ from, to: id, label: edge });
  };
  nodes.push({ id: 'target', label: value.length > 40 ? `${value.slice(0, 37)}…` : value, sub: type.toUpperCase(), type: 'target', risk });
  if (ip && ip !== value) add(`ip:${ip}`, ip, 'Resolved IP', 'ip', 'infra', 'target', 'RESOLVES_TO');
  const ipNode = ip && ip !== value ? `ip:${ip}` : 'target';
  if (ctx.geo.asn) add(`asn:${ctx.geo.asn}`, ctx.geo.asn, ctx.geo.org ?? 'ASN', 'asn', 'infra', ipNode, 'BGP_ASN');
  for (const port of ctx.ports.slice(0, 6)) add(`port:${port}`, `TCP/${port}`, 'Open port', 'port', 'infra', ipNode, 'EXPOSES');
  for (const h of ctx.hostnames.filter((x) => x !== value).slice(0, 6)) add(`host:${h}`, h, 'Hostname', 'host', 'suspicious', ipNode, 'ASSOCIATED_HOST');
  for (const c of cves.slice(0, 6)) add(`cve:${c.id}`, c.id, c.kev ? 'CISA KEV' : c.cvss ? `CVSS ${c.cvss}` : 'CVE', 'cve', c.kev ? 'critical' : 'suspicious', ipNode, c.kev ? 'ACTIVE_KEV' : 'VULNERABLE_TO');
  for (const m of malware.slice(0, 4)) add(`malware:${m}`, m, 'Malware family', 'malware', 'critical', 'target', 'LINKED_TO');
  for (const t of mitre.slice(0, 4)) add(`attack:${t.id}`, t.id, t.name, 'attack', 'suspicious', 'target', 'USES_TTP');
  return { nodes, edges };
};

// ===== Main =====

export const runIocCheck = async (raw: string, mode: CheckMode, options: { skip?: SkipModule[] } = {}): Promise<IIocCheckResult> => {
  const detected = detectType(raw);
  if (!detected) throw new Error('Enter an IP address, domain, URL (http/https) or CVE id.');
  const { type, value } = detected;
  const ctx: IIpContext = { ports: [], hostnames: [], cves: [], tags: [], cpes: [], geo: { country: null, city: null, org: null, asn: null, hostname: null }, skip: options.skip ?? [] };
  const modules: IModuleResult[] = [];
  let primaryIp: string | null = null;
  let host: string | null = null;
  const deep = mode === 'deep';

  if (type === 'ip') {
    primaryIp = value;
    modules.push(...(await ipModules(value, mode, ctx, null)));
  } else if (type === 'domain' || type === 'url') {
    if (type === 'url') {
      const urlHost = new URL(value).hostname.toLowerCase().replace(/^\[|\]$/g, '');
      const urlHits = await lookupUrl(value);
      modules.push(...(await feedModules(urlHits, ['openphish', 'urlhaus', 'threatfox'], null)).map((m) => ({ ...m, id: `${m.id}:url`, name: `${m.name} (exact URL)` })));
      modules.push(...[ctx.skip.includes('misp') ? null : await mispModule(value, null), await demcModule(value, null)].filter((m): m is IModuleResult => !!m));
      if (IPV4.test(urlHost) || IPV6.test(urlHost)) primaryIp = urlHost;
      else host = urlHost;
    } else host = value;
    const resolved: string[] = [];
    if (host) modules.push(...(await domainModules(host, mode, ctx, resolved, type === 'url' ? host : null)));
    if (!primaryIp) primaryIp = resolved.find((r) => IPV4.test(r)) ?? resolved[0] ?? null;
    // Pivot: check the address the name points to (deep only: it needs DNS).
    if (primaryIp && (deep || type === 'url')) modules.push(...(await ipModules(primaryIp, mode, ctx, primaryIp === value ? null : primaryIp)));
  }

  // CVEs: the one asked for, or the ones InternetDB lists for the address.
  const cveIds = type === 'cve' ? [value] : ctx.cves;
  const cves = await enrichCves(cveIds, deep || type === 'cve');
  if (type === 'cve') {
    const c = cves[0];
    const k = base('cve:kev', 'CISA KEV catalog', 'vuln', false);
    k.verdict = c?.kev ? 'malicious' : 'clean';
    k.score = c?.kev ? 90 : 0;
    k.summary = c?.kev ? `Actively exploited (added ${c.kevAdded}, due ${c.kevDue}).` : 'Not in the CISA KEV catalog.';
    k.link = 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog';
    const e = base('cve:epss', 'FIRST.org EPSS', 'vuln', true);
    e.verdict = (c?.epss ?? 0) >= 0.5 ? 'suspicious' : 'info';
    e.score = (c?.epss ?? 0) >= 0.5 ? Math.round((c?.epss ?? 0) * 70) : null;
    e.summary = c?.epss !== null && c?.epss !== undefined ? `${(c.epss * 100).toFixed(2)}% probability of exploitation in the next 30 days.` : 'No EPSS score.';
    const p = base('cve:poc', 'PoC-in-GitHub', 'vuln', true);
    p.verdict = c?.pocCount ? 'suspicious' : 'clean';
    p.score = c?.pocCount ? 40 : 0;
    p.summary = `${c?.pocCount ?? 0} public exploit repo(s).`;
    p.items = (c?.pocs ?? []).map((x) => `${x.name} (★${x.stars})`);
    const n = base('cve:record', 'CVE.org record', 'vuln', true);
    n.verdict = 'info';
    n.summary = c?.cvss !== null && c?.cvss !== undefined ? `CVSS ${c.cvss} ${c.severity ?? ''}`.trim() : 'No CVSS score.';
    n.link = `https://www.cve.org/CVERecord?id=${value}`;
    modules.push(k, e, p, n, (await demcModule(value, null)));
  } else {
    modules.push(...cveModules(cves, primaryIp && primaryIp !== value ? primaryIp : null, deep));
  }

  // Score: the strongest hit, plus a little for each other source that agrees.
  const hits = modules.filter((m) => m.verdict === 'malicious' || m.verdict === 'suspicious');
  const run = modules.filter((m) => m.verdict !== 'skipped' && m.verdict !== 'error').length;
  const strongest = Math.max(0, ...hits.map((m) => m.score ?? 0));
  const score = hits.length ? Math.min(100, strongest + 5 * (hits.length - 1)) : 0;
  const cleanRuns = modules.filter((m) => m.verdict === 'clean').length;
  const verdict: Verdict = score >= 75 ? 'malicious' : score >= 40 ? 'suspicious' : hits.length || cleanRuns ? 'clean' : 'unknown';

  // Tags
  const tags = new Set<string>();
  const hitIds = hits.map((m) => m.id.replace(/:url$/, ''));
  if (hitIds.some((id) => ['feed:feodo', 'feed:sslbl', 'feed:threatfox'].includes(id))) tags.add('botnet-c2');
  if (hitIds.includes('feed:openphish')) tags.add('phishing');
  if (hitIds.includes('feed:urlhaus')) tags.add('malware-distribution');
  if (hitIds.includes('feed:tor-exit')) tags.add('tor-exit');
  if (hitIds.includes('feed:spamhaus-drop')) tags.add('drop-listed');
  if (hitIds.includes('feed:et-compromised')) tags.add('compromised-host');
  if (hitIds.includes('feed:cins') || hitIds.includes('greynoise') || hitIds.includes('sans-isc')) tags.add('attacker-reputation');
  if (hitIds.includes('feed:blocklist-de')) tags.add('brute-force');
  if (hitIds.includes('abuseipdb')) tags.add('abuse-reported');
  if (hitIds.includes('misp')) tags.add('misp-listed');
  if (hitIds.includes('demc-ti')) tags.add('in-demc-threat-intel');
  for (const t of ctx.tags) if (INTERESTING_TAGS.test(t) || t === 'newly-registered') tags.add(t);
  if (ctx.tags.some((t) => /vpn|proxy/i.test(t))) tags.add('anonymizer');
  if (cves.some((c) => c.kev)) tags.add('cisa-kev-exploited');
  if (cves.some((c) => (c.epss ?? 0) >= 0.5)) tags.add('high-epss-risk');
  if (cves.some((c) => c.pocCount)) tags.add('public-exploit-poc');
  if (cves.some((c) => c.ransomware)) tags.add('ransomware-linked');

  const mitre = [...tags]
    .filter((t) => MITRE[t])
    .map((t) => ({ ...MITRE[t], reason: t, source: hits.find((m) => m.summary)?.name ?? 'AgenticSOC' }))
    .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
  for (const m of mitre) {
    m.source =
      m.reason === 'cisa-kev-exploited'
        ? 'CISA KEV + Shodan InternetDB'
        : hits
            .filter((h) => (m.reason === 'botnet-c2' ? /feodo|sslbl|threatfox/.test(h.id) : m.reason === 'phishing' ? /openphish/.test(h.id) : true))
            .map((h) => h.name)
            .slice(0, 2)
            .join(' + ') || 'AgenticSOC';
  }

  const malware = [...new Set(modules.flatMap((m) => m.fields.filter((f) => f.label === 'Malware').flatMap((f) => f.value.split(', '))))].filter(Boolean);
  const hostnames = [...new Set(ctx.hostnames.map((h) => h.toLowerCase()))].filter((h) => h !== value);
  const ports = [...new Set(ctx.ports)].sort((a, b) => a - b);
  ctx.ports = ports;
  ctx.hostnames = hostnames;

  const label = verdict === 'malicious' ? 'CONFIRMED THREAT' : verdict === 'suspicious' ? 'SUSPICIOUS' : verdict === 'clean' ? 'NO THREAT FOUND' : 'UNKNOWN';
  const kevCount = cves.filter((c) => c.kev).length;
  const pocTotal = cves.reduce((n, c) => n + c.pocCount, 0);
  const cveOnly = type === 'cve' ? cves[0] : null;
  const summary = cveOnly
    ? [
        `${label}: risk score ${score}/100. ${cveOnly.id}${cveOnly.title ? ` (${cveOnly.title})` : ''}${cveOnly.cvss !== null ? `, CVSS ${cveOnly.cvss}` : ''}.`,
        cveOnly.kev ? `Actively exploited in the wild (CISA KEV since ${cveOnly.kevAdded}${cveOnly.ransomware ? ', used by ransomware' : ''}).` : 'Not in the CISA KEV catalog.',
        cveOnly.epss !== null ? `EPSS ${(cveOnly.epss * 100).toFixed(2)}%.` : '',
        cveOnly.pocCount ? `${cveOnly.pocCount} public exploit PoC repo(s).` : '',
        'Find and patch affected assets in your clients first; the hunting query lists vulnerability findings.'
      ]
        .filter(Boolean)
        .join(' ')
    : [
    `${label}: risk score ${score}/100. ${type.toUpperCase()} ${value}${ctx.geo.org ? ` (${ctx.geo.org}${ctx.geo.country ? `, ${ctx.geo.country}` : ''})` : ''} was flagged by ${hits.length} of ${run} source(s) checked.`,
    malware.length ? `Linked to ${malware.join(', ')}.` : '',
    cves.length ? `${cves.length} CVE(s) on the host${kevCount ? `, ${kevCount} actively exploited (CISA KEV)` : ''}${pocTotal ? `, ${pocTotal} public PoC repo(s)` : ''}.` : '',
    verdict === 'malicious'
      ? 'Block it at the perimeter and run the hunting queries to find hosts that already talked to it.'
      : verdict === 'suspicious'
        ? 'Review the hits, then decide whether to block; the hunting queries show whether your clients saw it.'
        : ''
  ]
    .filter(Boolean)
    .join(' ');

  return {
    type,
    value,
    mode,
    checkedAt: new Date().toISOString(),
    score,
    verdict,
    summary,
    tags: [...tags],
    primaryIp,
    geo: ctx.geo,
    ports,
    hostnames,
    hits: hits.length,
    run,
    cves,
    modules,
    hunting: buildHunting(type, value, primaryIp, host, ports, hostnames),
    rules: buildRules(type, value, primaryIp, host, verdict),
    block: buildBlock(primaryIp, host, type, value),
    mitre,
    graph: buildGraph(type, value, primaryIp, ctx, cves, malware, mitre, verdict)
  };
};

export const saveIocCheck = async (result: IIocCheckResult, userId: string | null) =>
  prisma.tiIocChecks.create({
    data: {
      type: result.type,
      value: result.value,
      valueHash: valueHash(result.value),
      mode: result.mode,
      score: result.score,
      verdict: result.verdict,
      hits: result.hits,
      modulesRun: result.run,
      result: JSON.stringify(result),
      createdById: userId
    },
    select: { id: true }
  });
