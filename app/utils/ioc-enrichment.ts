import {
  abuseIpdbAxios,
  getAbuseIpdbKey,
  getMispConfig
} from '@/utils/integrations';
import {
  mispErrorMessage,
  mispEventUrl,
  readableTag,
  searchMispAttributes
} from '@/utils/misp';
import prisma from '@/utils/prisma';
import axios from 'axios';
import 'server-only';

// IOC reputation from MISP (events that hold the value) and AbuseIPDB (IP
// addresses only). Only the IOC values are sent; results are stored on the
// IOC so the page does not ask again on every view.

export interface IIocEnrichment {
  checkedAt: string;
  misp?: {
    events: {
      id: string;
      info: string;
      url: string;
      threatLevel: string | null;
    }[];
    tags: string[];
    lastSeen: string | null;
    toIds: boolean;
    error?: string;
  };
  abuseipdb?: {
    score: number;
    totalReports: number;
    distinctUsers: number;
    country: string | null;
    isp: string | null;
    usageType: string | null;
    isTor: boolean;
    isWhitelisted: boolean;
    lastReportedAt: string | null;
    url: string;
    error?: string;
  };
}

const FRESH_MS = 24 * 60 * 60 * 1000;
const MAX_ABUSE_CHECKS = 25; // per run, to protect the daily quota

const isPublicIpv4 = (ip: string): boolean =>
  /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) &&
  !/^(10\.|127\.|0\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|23\d\.|24\d\.|25[0-5]\.)/.test(
    ip
  );
export const isPublicIp = (value: string): boolean =>
  isPublicIpv4(value) || (/^[0-9a-f:]+$/i.test(value) && value.includes(':') && !/^(::1|fe80:|fc|fd)/i.test(value));
const isIp = (value: string): boolean =>
  isPublicIpv4(value) || (/^[0-9a-f:]+$/i.test(value) && value.includes(':'));

export const enrichmentAvailable = async (): Promise<{
  misp: boolean;
  abuseipdb: boolean;
}> => ({
  misp: !!(await getMispConfig()),
  abuseipdb: !!(await getAbuseIpdbKey())
});

export const parseEnrichment = (raw: string | null): IIocEnrichment | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as IIocEnrichment;
  } catch {
    return null;
  }
};

export interface IEnrichResult {
  results: Map<string, IIocEnrichment>; // by "type:value"
  mispHits: number;
  abuseChecked: number;
  skippedIps: number;
  errors: string[];
}

export const indicatorKey = (type: string, value: string): string => `${type}:${value.toLowerCase()}`;

// MISP and AbuseIPDB reputation for a list of indicators. Only the values are
// sent. Missing integrations are skipped.
export const enrichIndicators = async (
  indicators: { type: string; value: string }[],
  options: { maxAbuseChecks?: number } = {}
): Promise<IEnrichResult> => {
  const [mispConfig, abuseKey] = await Promise.all([getMispConfig(), getAbuseIpdbKey()]);
  const maxAbuse = options.maxAbuseChecks ?? MAX_ABUSE_CHECKS;
  const errors: string[] = [];
  const results = new Map<string, IIocEnrichment>(
    indicators.map((i) => [indicatorKey(i.type, i.value), { checkedAt: new Date().toISOString() }])
  );

  // MISP: one search for all values.
  let mispHits = 0;
  if (mispConfig && indicators.length) {
    try {
      const attributes = await searchMispAttributes(mispConfig, [...new Set(indicators.map((i) => i.value))]);
      const byValue = new Map<string, typeof attributes>();
      for (const attribute of attributes) {
        for (const part of attribute.value.split('|')) {
          const key = part.trim().toLowerCase();
          byValue.set(key, [...(byValue.get(key) ?? []), attribute]);
        }
      }
      for (const indicator of indicators) {
        const hits = byValue.get(indicator.value.toLowerCase()) ?? [];
        const events = new Map<string, { id: string; info: string; url: string; threatLevel: string | null }>();
        const tags = new Set<string>();
        let lastSeen = 0;
        for (const hit of hits) {
          const id = hit.Event?.id ?? hit.event_id;
          if (id && !events.has(id)) {
            events.set(id, {
              id,
              info: hit.Event?.info ?? `Event ${id}`,
              url: mispEventUrl(mispConfig, id),
              threatLevel: hit.Event?.threat_level_id ?? null
            });
          }
          for (const tag of hit.Tag ?? []) if (!/^tlp:|^pap:/i.test(tag.name)) tags.add(readableTag(tag.name));
          lastSeen = Math.max(lastSeen, Number(hit.timestamp ?? 0));
        }
        if (events.size) mispHits++;
        results.get(indicatorKey(indicator.type, indicator.value))!.misp = {
          events: [...events.values()].slice(0, 10),
          tags: [...tags].slice(0, 15),
          lastSeen: lastSeen ? new Date(lastSeen * 1000).toISOString() : null,
          toIds: hits.some((h) => h.to_ids)
        };
      }
    } catch (error) {
      errors.push(mispErrorMessage(error));
    }
  }

  // AbuseIPDB: public IP addresses only, a few at a time.
  let abuseChecked = 0;
  let skippedIps = 0;
  if (abuseKey) {
    const ips = indicators.filter((i) => i.type === 'ip' && isIp(i.value));
    skippedIps = Math.max(0, ips.length - maxAbuse);
    const client = abuseIpdbAxios(abuseKey);
    for (let i = 0; i < Math.min(ips.length, maxAbuse); i += 5) {
      await Promise.all(
        ips.slice(i, Math.min(i + 5, maxAbuse)).map(async (indicator) => {
          try {
            const { data } = await client.get('check', { params: { ipAddress: indicator.value, maxAgeInDays: 90 } });
            const d = data?.data ?? {};
            results.get(indicatorKey(indicator.type, indicator.value))!.abuseipdb = {
              score: Number(d.abuseConfidenceScore ?? 0),
              totalReports: Number(d.totalReports ?? 0),
              distinctUsers: Number(d.numDistinctUsers ?? 0),
              country: d.countryCode ?? null,
              isp: d.isp ?? null,
              usageType: d.usageType ?? null,
              isTor: !!d.isTor,
              isWhitelisted: !!d.isWhitelisted,
              lastReportedAt: d.lastReportedAt ?? null,
              url: `https://www.abuseipdb.com/check/${encodeURIComponent(indicator.value)}`
            };
            abuseChecked++;
          } catch (error) {
            const status = axios.isAxiosError(error) ? error.response?.status : undefined;
            const message =
              status === 401 || status === 403
                ? 'AbuseIPDB rejected the API key.'
                : status === 429
                  ? 'AbuseIPDB daily quota is used up.'
                  : `AbuseIPDB check failed${status ? ` (${status})` : ''}.`;
            if (!errors.includes(message)) errors.push(message);
          }
        })
      );
    }
  }
  return { results, mispHits, abuseChecked, skippedIps, errors };
};

// Check the IOCs of one article. force re-checks IOCs checked in the last 24 h.
export const enrichArticleIocs = async (
  articleId: string,
  force = false
): Promise<{
  checked: number;
  mispHits: number;
  abuseChecked: number;
  skippedIps: number;
  errors: string[];
}> => {
  const available = await enrichmentAvailable();
  if (!available.misp && !available.abuseipdb) throw new Error('Connect MISP or AbuseIPDB in Admin > Integrations first.');

  const all = await prisma.tiIocs.findMany({
    select: { id: true, type: true, value: true, enrichedAt: true },
    where: { articleId }
  });
  const iocs = all.filter(
    (ioc) => ioc.type !== 'other' && (force || !ioc.enrichedAt || Date.now() - ioc.enrichedAt.getTime() > FRESH_MS)
  );
  const { results, mispHits, abuseChecked, skippedIps, errors } = await enrichIndicators(iocs);

  // Store what was learned (an IOC whose checks all failed is tried again next time).
  await Promise.all(
    iocs.map((ioc) => {
      const result = results.get(indicatorKey(ioc.type, ioc.value))!;
      if (!result.misp && !result.abuseipdb) return Promise.resolve();
      return prisma.tiIocs.update({
        where: { id: ioc.id },
        data: { enrichment: JSON.stringify(result), enrichedAt: new Date() }
      });
    })
  );
  return { checked: iocs.length, mispHits, abuseChecked, skippedIps, errors };
};
