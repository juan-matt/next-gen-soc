import { getAbuseChKey } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import axios from 'axios';
import { createHash } from 'crypto';
import 'server-only';

// Global threat feeds: public lists downloaded on a schedule and kept in
// ti_feed_items. Only downloads: no value AgenticSOC checks is ever sent to a feed.
// The IP / URL check looks values up here first.

export type FeedKind = 'ip' | 'cidr' | 'url' | 'domain' | 'cve';
export type FeedGroup = 'vulnerability' | 'c2' | 'ip' | 'url';

export interface IFeedItem {
  kind: FeedKind;
  value: string;
  host?: string | null;
  title?: string | null;
  description?: string | null;
  meta?: Record<string, unknown>;
  publishedAt?: Date | null;
}

interface IFeedSource {
  id: string;
  name: string;
  group: FeedGroup;
  description: string;
  url: string; // home page, for the link in the UI
  everyHours: number;
  // How a hit counts in the IP / URL check.
  verdict: 'malicious' | 'suspicious' | 'info';
  score: number;
  needsAbuseCh?: boolean;
  allowEmpty?: boolean; // a list that is sometimes empty (e.g. SSLBL)
  fetch: (key: string | null) => Promise<IFeedItem[]>;
}

const UA = { 'User-Agent': 'AgenticSOC-ThreatFeeds/1.0' };
const get = async (url: string, timeout = 60_000): Promise<string> =>
  (await axios.get<string>(url, { timeout, headers: UA, responseType: 'text', transformResponse: (d) => d })).data;

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith(';'));
const ipList = (text: string): IFeedItem[] =>
  [...new Set(lines(text).map((l) => l.split(/[\s,;]/)[0]).filter((v) => IPV4.test(v) || /^[0-9a-f:]+:[0-9a-f:]+$/i.test(v)))].map(
    (value) => ({ kind: 'ip' as const, value })
  );
const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
};
const date = (value: unknown): Date | null => {
  if (!value) return null;
  const d = new Date(String(value).replace(' UTC', 'Z').replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
};

// EPSS for a list of CVEs (FIRST.org, up to 100 per request).
export const fetchEpss = async (cves: string[]): Promise<Map<string, { epss: number; percentile: number }>> => {
  const result = new Map<string, { epss: number; percentile: number }>();
  for (let i = 0; i < cves.length; i += 100) {
    const batch = cves.slice(i, i + 100);
    try {
      const response = await axios.get<{ data?: { cve: string; epss: string; percentile: string }[] }>(
        'https://api.first.org/data/v1/epss',
        { params: { cve: batch.join(','), limit: 100 }, timeout: 30_000, headers: UA }
      );
      for (const row of response.data.data ?? []) result.set(row.cve, { epss: Number(row.epss), percentile: Number(row.percentile) });
    } catch {
      // EPSS is extra information; the feed still works without it.
    }
  }
  return result;
};

export const FEED_SOURCES: IFeedSource[] = [
  {
    id: 'cisa-kev',
    name: 'CISA KEV',
    group: 'vulnerability',
    description: 'Known Exploited Vulnerabilities: CVEs exploited in the wild, with EPSS from FIRST.org.',
    url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
    everyHours: 12,
    verdict: 'malicious',
    score: 90,
    fetch: async () => {
      const data = JSON.parse(await get('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json')) as {
        vulnerabilities: Record<string, string | string[]>[];
      };
      const epss = await fetchEpss(data.vulnerabilities.map((v) => String(v.cveID)));
      return data.vulnerabilities.map((v) => ({
        kind: 'cve' as const,
        value: String(v.cveID),
        title: String(v.vulnerabilityName ?? ''),
        description: String(v.shortDescription ?? ''),
        publishedAt: date(v.dateAdded),
        meta: {
          vendor: v.vendorProject,
          product: v.product,
          dueDate: v.dueDate,
          ransomware: v.knownRansomwareCampaignUse === 'Known',
          action: v.requiredAction,
          cwes: v.cwes,
          epss: epss.get(String(v.cveID))?.epss ?? null,
          percentile: epss.get(String(v.cveID))?.percentile ?? null
        }
      }));
    }
  },
  {
    id: 'feodo',
    name: 'abuse.ch Feodo Tracker',
    group: 'c2',
    description: 'Botnet command and control servers (Emotet, Dridex, QakBot, ...), recommended block list.',
    url: 'https://feodotracker.abuse.ch/',
    everyHours: 3,
    verdict: 'malicious',
    score: 95,
    fetch: async () => {
      const rows = JSON.parse(await get('https://feodotracker.abuse.ch/downloads/ipblocklist_recommended.json')) as Record<string, unknown>[];
      return rows.map((r) => ({
        kind: 'ip' as const,
        value: String(r.ip_address),
        title: `${r.malware ?? 'Botnet'} C2`,
        publishedAt: date(r.first_seen),
        meta: { port: r.port, malware: r.malware, status: r.status, asName: r.as_name, asNumber: r.as_number, country: r.country, lastOnline: r.last_online }
      }));
    }
  },
  {
    id: 'sslbl',
    name: 'abuse.ch SSL Blacklist',
    group: 'c2',
    description: 'IP addresses of botnet C2 servers seen with malicious SSL certificates.',
    url: 'https://sslbl.abuse.ch/',
    everyHours: 6,
    verdict: 'malicious',
    score: 90,
    allowEmpty: true,
    fetch: async () =>
      lines(await get('https://sslbl.abuse.ch/blacklist/sslipblacklist.csv'))
        .map((l) => l.split(','))
        .filter((p) => IPV4.test(p[1] ?? ''))
        .map((p) => ({ kind: 'ip' as const, value: p[1], title: p[3] ?? 'C2', publishedAt: date(p[0]), meta: { port: p[2], malware: p[3] } }))
  },
  {
    id: 'threatfox',
    name: 'abuse.ch ThreatFox',
    group: 'c2',
    description: 'Malware IOCs (C2 IP:port, domains, URLs) shared by the community, last 7 days.',
    url: 'https://threatfox.abuse.ch/',
    everyHours: 3,
    verdict: 'malicious',
    score: 90,
    needsAbuseCh: true,
    fetch: async (key) => {
      const response = await axios.post<{ query_status: string; data?: Record<string, unknown>[] }>(
        'https://threatfox-api.abuse.ch/api/v1/',
        { query: 'get_iocs', days: 7 },
        { headers: { 'Auth-Key': key ?? '', ...UA }, timeout: 120_000 }
      );
      const items: IFeedItem[] = [];
      for (const r of response.data.data ?? []) {
        const type = String(r.ioc_type);
        const raw = String(r.ioc);
        const kind: FeedKind | null = type === 'ip:port' ? 'ip' : type === 'domain' ? 'domain' : type === 'url' ? 'url' : null;
        if (!kind) continue;
        const value = kind === 'ip' ? raw.split(':')[0] : raw;
        items.push({
          kind,
          value,
          host: kind === 'url' ? hostOf(value) : kind === 'domain' ? value.toLowerCase() : null,
          title: `${r.malware_printable ?? 'Malware'} ${r.threat_type_desc ?? ''}`.trim(),
          publishedAt: date(r.first_seen),
          meta: {
            port: kind === 'ip' ? raw.split(':')[1] : undefined,
            malware: r.malware_printable,
            threatType: r.threat_type,
            confidence: r.confidence_level,
            tags: r.tags,
            reference: r.reference
          }
        });
      }
      return items;
    }
  },
  {
    id: 'urlhaus',
    name: 'abuse.ch URLhaus',
    group: 'url',
    description: 'URLs that serve malware, most recent 1,000.',
    url: 'https://urlhaus.abuse.ch/',
    everyHours: 3,
    verdict: 'malicious',
    score: 85,
    needsAbuseCh: true,
    fetch: async (key) => {
      const response = await axios.get<{ urls?: Record<string, unknown>[] }>('https://urlhaus-api.abuse.ch/v1/urls/recent/limit/1000/', {
        headers: { 'Auth-Key': key ?? '', ...UA },
        timeout: 120_000
      });
      return (response.data.urls ?? []).map((r) => ({
        kind: 'url' as const,
        value: String(r.url),
        host: String(r.host ?? hostOf(String(r.url)) ?? '').toLowerCase() || null,
        title: String(r.threat ?? 'malware_download'),
        publishedAt: date(r.date_added),
        meta: { status: r.url_status, tags: r.tags, reference: r.urlhaus_reference }
      }));
    }
  },
  {
    id: 'openphish',
    name: 'OpenPhish',
    group: 'url',
    description: 'Active phishing (credential theft) URLs, community feed.',
    url: 'https://openphish.com/',
    everyHours: 6,
    verdict: 'malicious',
    score: 85,
    fetch: async () =>
      [...new Set(lines(await get('https://openphish.com/feed.txt')))]
        .filter((l) => /^https?:\/\//i.test(l))
        .map((value) => ({ kind: 'url' as const, value, host: hostOf(value), title: 'Phishing' }))
  },
  {
    id: 'spamhaus-drop',
    name: 'Spamhaus DROP',
    group: 'ip',
    description: 'Netblocks hijacked or run by criminals ("Don\'t Route Or Peer"), IPv4 and IPv6.',
    url: 'https://www.spamhaus.org/blocklists/do-not-route-or-peer/',
    everyHours: 24,
    verdict: 'malicious',
    score: 80,
    fetch: async () => {
      const items: IFeedItem[] = [];
      for (const url of ['https://www.spamhaus.org/drop/drop_v4.json', 'https://www.spamhaus.org/drop/drop_v6.json']) {
        for (const line of lines(await get(url))) {
          try {
            const row = JSON.parse(line) as { cidr?: string; sblid?: string; rir?: string };
            if (row.cidr) items.push({ kind: 'cidr', value: row.cidr, title: row.sblid ?? 'DROP', meta: { sblid: row.sblid, rir: row.rir } });
          } catch {
            // the last line is a summary object without cidr
          }
        }
      }
      return items;
    }
  },
  {
    id: 'et-compromised',
    name: 'Emerging Threats compromised IPs',
    group: 'ip',
    description: 'Hosts known to be compromised, from Proofpoint Emerging Threats.',
    url: 'https://rules.emergingthreats.net/',
    everyHours: 12,
    verdict: 'malicious',
    score: 75,
    fetch: async () => ipList(await get('https://rules.emergingthreats.net/blockrules/compromised-ips.txt'))
  },
  {
    id: 'cins',
    name: 'CINS Army',
    group: 'ip',
    description: 'IP addresses with a poor reputation from the Sentinel IPS network (scanning, brute force).',
    url: 'https://cinsscore.com/',
    everyHours: 12,
    verdict: 'suspicious',
    score: 60,
    fetch: async () => ipList(await get('https://cinsscore.com/list/ci-badguys.txt'))
  },
  {
    id: 'blocklist-de',
    name: 'blocklist.de',
    group: 'ip',
    description: 'IP addresses reported for attacks (SSH, mail, web, brute force) in the last 48 hours.',
    url: 'https://www.blocklist.de/',
    everyHours: 12,
    verdict: 'suspicious',
    score: 55,
    fetch: async () => ipList(await get('https://lists.blocklist.de/lists/all.txt'))
  },
  {
    id: 'tor-exit',
    name: 'Tor exit nodes',
    group: 'ip',
    description: 'Current Tor exit relays (anonymised traffic, not malicious by itself).',
    url: 'https://check.torproject.org/',
    everyHours: 6,
    verdict: 'suspicious',
    score: 45,
    fetch: async () => ipList(await get('https://check.torproject.org/torbulkexitlist'))
  }
];

export const feedSource = (id: string): IFeedSource | undefined => FEED_SOURCES.find((s) => s.id === id);

export const valueHash = (value: string): string => createHash('sha256').update(value.trim().toLowerCase()).digest('hex');

// ===== Sync =====

let running: Promise<void> | null = null;

const syncSource = async (source: IFeedSource, key: string | null): Promise<void> => {
  if (source.needsAbuseCh && !key) {
    await prisma.tiFeedSources.upsert({
      where: { id: source.id },
      create: { id: source.id, lastStatus: 'skipped', lastError: 'Needs the abuse.ch Auth-Key (Admin > Integrations).', lastSyncAt: new Date() },
      update: { lastStatus: 'skipped', lastError: 'Needs the abuse.ch Auth-Key (Admin > Integrations).', lastSyncAt: new Date() }
    });
    return;
  }
  try {
    const fetched = await source.fetch(key);
    const unique = new Map<string, IFeedItem>();
    for (const item of fetched) if (item.value && item.value.length <= 1000) unique.set(valueHash(item.value), item);
    if (!unique.size && !source.allowEmpty) throw new Error('The feed returned no entries.');
    const existing = await prisma.tiFeedItems.findMany({ where: { source: source.id }, select: { valueHash: true, firstSeen: true } });
    const firstSeen = new Map(existing.map((e) => [e.valueHash, e.firstSeen]));
    const now = new Date();
    const rows = [...unique.entries()].map(([hash, item]) => ({
      source: source.id,
      kind: item.kind,
      value: item.value.trim(),
      valueHash: hash,
      host: item.host ? item.host.slice(0, 255) : null,
      title: item.title ? item.title.slice(0, 500) : null,
      description: item.description ?? null,
      meta: item.meta ? JSON.stringify(item.meta) : null,
      publishedAt: item.publishedAt ?? null,
      firstSeen: firstSeen.get(hash) ?? now,
      lastSeen: now
    }));
    await prisma.$transaction(
      async (tx) => {
        await tx.tiFeedItems.deleteMany({ where: { source: source.id } });
        for (let i = 0; i < rows.length; i += 1000) await tx.tiFeedItems.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true });
      },
      { timeout: 300_000, maxWait: 30_000 }
    );
    await prisma.tiFeedSources.upsert({
      where: { id: source.id },
      create: { id: source.id, lastSyncAt: now, lastStatus: 'ok', lastError: null, itemCount: rows.length },
      update: { lastSyncAt: now, lastStatus: 'ok', lastError: null, itemCount: rows.length }
    });
  } catch (error) {
    const message = axios.isAxiosError(error)
      ? `${error.response?.status ?? error.code ?? 'error'}: ${error.message}`
      : error instanceof Error
        ? error.message
        : String(error);
    await prisma.tiFeedSources.upsert({
      where: { id: source.id },
      create: { id: source.id, lastSyncAt: new Date(), lastStatus: 'error', lastError: message.slice(0, 1000) },
      update: { lastSyncAt: new Date(), lastStatus: 'error', lastError: message.slice(0, 1000) }
    });
  }
};

// force: every source now; otherwise only the ones older than their interval.
export const syncFeeds = (force = false, only?: string): Promise<void> => {
  if (running) return running;
  running = (async () => {
    const key = await getAbuseChKey();
    const states = await prisma.tiFeedSources.findMany();
    for (const source of FEED_SOURCES) {
      if (only && source.id !== only) continue;
      const state = states.find((s) => s.id === source.id);
      // A failed or skipped source is tried again after an hour.
      const every = state?.lastStatus === 'ok' ? source.everyHours * 3_600_000 : 3_600_000;
      if (!force && state?.lastSyncAt && Date.now() - state.lastSyncAt.getTime() < every) continue;
      await syncSource(source, key);
    }
    cidrCache = null;
  })().finally(() => {
    running = null;
  });
  return running;
};
export const feedsSyncing = (): boolean => !!running;

export const feedStatus = async () => {
  const [states, key] = await Promise.all([prisma.tiFeedSources.findMany(), getAbuseChKey()]);
  return FEED_SOURCES.map((s) => {
    const state = states.find((x) => x.id === s.id);
    return {
      id: s.id,
      name: s.name,
      group: s.group,
      description: s.description,
      url: s.url,
      everyHours: s.everyHours,
      verdict: s.verdict,
      needsKey: !!s.needsAbuseCh && !key,
      lastSyncAt: state?.lastSyncAt ?? null,
      lastStatus: state?.lastStatus ?? null,
      lastError: state?.lastError ?? null,
      itemCount: state?.itemCount ?? 0
    };
  });
};

// ===== Lookups (used by the IP / URL check) =====

export interface IFeedHit {
  source: string;
  name: string;
  group: FeedGroup;
  verdict: 'malicious' | 'suspicious' | 'info';
  score: number;
  kind: FeedKind;
  value: string;
  title: string | null;
  description: string | null;
  meta: Record<string, unknown>;
  publishedAt: Date | null;
  firstSeen: Date;
  url: string;
}

const toHit = (row: {
  source: string;
  kind: string;
  value: string;
  title: string | null;
  description: string | null;
  meta: string | null;
  publishedAt: Date | null;
  firstSeen: Date;
}): IFeedHit | null => {
  const source = feedSource(row.source);
  if (!source) return null;
  let meta: Record<string, unknown> = {};
  try {
    meta = row.meta ? (JSON.parse(row.meta) as Record<string, unknown>) : {};
  } catch {}
  return {
    source: source.id,
    name: source.name,
    group: source.group,
    verdict: source.verdict,
    score: source.score,
    kind: row.kind as FeedKind,
    value: row.value,
    title: row.title,
    description: row.description,
    meta,
    publishedAt: row.publishedAt,
    firstSeen: row.firstSeen,
    url: source.url
  };
};

const SELECT = { source: true, kind: true, value: true, title: true, description: true, meta: true, publishedAt: true, firstSeen: true } as const;

let cidrCache: { at: number; rows: { start: bigint; end: bigint; v6: boolean; row: Parameters<typeof toHit>[0] }[] } | null = null;

const ipToBig = (ip: string): { value: bigint; v6: boolean } | null => {
  if (IPV4.test(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.some((p) => p > 255)) return null;
    return { value: parts.reduce((acc, p) => (acc << BigInt(8)) + BigInt(p), BigInt(0)), v6: false };
  }
  if (!ip.includes(':')) return null;
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  if (groups.length !== 8) return null;
  return { value: groups.reduce((acc, g) => (acc << BigInt(16)) + BigInt(parseInt(g || '0', 16)), BigInt(0)), v6: true };
};

const cidrRows = async () => {
  if (cidrCache && Date.now() - cidrCache.at < 10 * 60_000) return cidrCache.rows;
  const rows = await prisma.tiFeedItems.findMany({ where: { kind: 'cidr' }, select: SELECT });
  const parsed = rows.flatMap((row) => {
    const [base, bitsRaw] = row.value.split('/');
    const ip = ipToBig(base);
    if (!ip) return [];
    const total = ip.v6 ? 128 : 32;
    const bits = Number(bitsRaw ?? total);
    const size = BigInt(1) << BigInt(total - bits);
    const start = (ip.value / size) * size;
    return [{ start, end: start + size - BigInt(1), v6: ip.v6, row }];
  });
  cidrCache = { at: Date.now(), rows: parsed };
  return parsed;
};

// Feed entries for an IP (exact and in a listed netblock).
export const lookupIp = async (ip: string): Promise<IFeedHit[]> => {
  const exact = await prisma.tiFeedItems.findMany({ where: { valueHash: valueHash(ip) }, select: SELECT });
  const big = ipToBig(ip);
  const inBlock = big ? (await cidrRows()).filter((c) => c.v6 === big.v6 && big.value >= c.start && big.value <= c.end).map((c) => c.row) : [];
  return [...exact, ...inBlock].map(toHit).filter((h): h is IFeedHit => !!h);
};

// Feed entries for a domain: listed as a domain, or URLs on that host.
export const lookupDomain = async (domain: string): Promise<IFeedHit[]> => {
  const host = domain.toLowerCase();
  const rows = await prisma.tiFeedItems.findMany({
    where: { OR: [{ valueHash: valueHash(host) }, { host }, { host: { endsWith: `.${host}` } }] },
    select: SELECT,
    take: 200
  });
  return rows.map(toHit).filter((h): h is IFeedHit => !!h);
};

export const lookupUrl = async (url: string): Promise<IFeedHit[]> => {
  const rows = await prisma.tiFeedItems.findMany({
    where: { valueHash: { in: [valueHash(url), valueHash(url.replace(/\/$/, '')), valueHash(`${url.replace(/\/$/, '')}/`)] } },
    select: SELECT
  });
  return rows.map(toHit).filter((h): h is IFeedHit => !!h);
};

export const lookupCves = async (cves: string[]): Promise<Map<string, IFeedHit>> => {
  if (!cves.length) return new Map();
  const rows = await prisma.tiFeedItems.findMany({ where: { source: 'cisa-kev', valueHash: { in: cves.map(valueHash) } }, select: SELECT });
  return new Map(
    rows
      .map(toHit)
      .filter((h): h is IFeedHit => !!h)
      .map((h) => [h.value.toUpperCase(), h])
  );
};

// ===== Listing for the Threat Feeds page =====

export const listFeedItems = async (input: { group: FeedGroup; source?: string; search?: string; ransomware?: boolean; take?: number }) => {
  const sources = FEED_SOURCES.filter((s) => s.group === input.group && (!input.source || s.id === input.source)).map((s) => s.id);
  const search = input.search?.trim();
  const where = {
    source: { in: sources },
    ...(search
      ? { OR: [{ value: { contains: search } }, { title: { contains: search } }, { description: { contains: search } }, { meta: { contains: search } }] }
      : {}),
    ...(input.ransomware ? { meta: { contains: '"ransomware":true' } } : {})
  };
  const [total, rows] = await Promise.all([
    prisma.tiFeedItems.count({ where }),
    prisma.tiFeedItems.findMany({
      where,
      select: { id: true, ...SELECT, lastSeen: true },
      orderBy: [{ publishedAt: 'desc' }, { firstSeen: 'desc' }],
      take: Math.min(input.take ?? 500, 1000)
    })
  ]);
  return {
    total,
    items: rows.map((row) => {
      const hit = toHit(row)!;
      return { id: row.id, ...hit, lastSeen: row.lastSeen };
    })
  };
};
