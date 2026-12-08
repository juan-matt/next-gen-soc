import prisma from '@/utils/prisma';
import 'server-only';

// Ingestion SLA: the share of time each monitored log source (asset) was
// sending logs. Down time comes from log absence alerts (start to end, or
// to now while still open), clipped to the window.

export const DEFAULT_SLA_TARGET = 99;
export const SLA_WINDOWS: Record<string, number> = { '24h': 1, '7d': 7, '30d': 30 };

export interface IAssetSla {
  assetId: string;
  status: 'up' | 'down' | 'unmonitored' | 'archived';
  sla: number | null; // percent, null when not monitored
  downMinutes: number;
  incidents: number;
  openSince: string | null;
  openTicket: string | null;
  lastCheckedAt: string | null;
  lastEventCount: number | null;
}

export const windowDays = (value: unknown): number => SLA_WINDOWS[String(value)] ?? 7;

export const assetSla = async (input: {
  days: number;
  customerId?: string | null;
  assetIds?: string[];
}): Promise<Map<string, IAssetSla>> => {
  const now = Date.now();
  const from = now - input.days * 86_400_000;
  const assets = await prisma.assets.findMany({
    select: {
      id: true,
      isMonitored: true,
      deletedAt: true,
      createdAt: true,
      logAbsenceAlerts: {
        select: { status: true, startTime: true, endTime: true, jiraTicketKey: true },
        where: { OR: [{ status: 'open' }, { endTime: null }, { endTime: { gte: new Date(from) } }] }
      },
      logAbsenceExecutions: {
        select: { endTime: true, eventCount: true },
        orderBy: { endTime: 'desc' },
        take: 1
      }
    },
    where: {
      ...(input.customerId && { customerId: input.customerId }),
      ...(input.assetIds && { id: { in: input.assetIds } })
    }
  });
  const result = new Map<string, IAssetSla>();
  for (const asset of assets) {
    // An asset added during the window is measured from when it was added.
    const start = Math.max(from, asset.createdAt.getTime());
    const span = Math.max(now - start, 60_000);
    // Merge overlapping alerts so down time is never counted twice.
    const periods = asset.logAbsenceAlerts
      .map((a) => [
        Math.max(a.startTime.getTime(), start),
        Math.min(a.status === 'open' || !a.endTime ? now : a.endTime.getTime(), now)
      ])
      .filter(([s, e]) => e > s)
      .sort((a, b) => a[0] - b[0]);
    let down = 0;
    let cursor = 0;
    let outages = 0;
    for (const [s, e] of periods) {
      if (s >= cursor) outages++;
      const begin = Math.max(s, cursor);
      if (e > begin) down += e - begin;
      cursor = Math.max(cursor, e);
    }
    const open = asset.logAbsenceAlerts
      .filter((a) => a.status === 'open')
      .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())[0];
    const monitored = asset.isMonitored && !asset.deletedAt;
    const last = asset.logAbsenceExecutions[0];
    result.set(asset.id, {
      assetId: asset.id,
      status: asset.deletedAt ? 'archived' : !asset.isMonitored ? 'unmonitored' : open ? 'down' : 'up',
      sla: monitored ? Math.max(0, Math.min(100, 100 - (down / span) * 100)) : null,
      downMinutes: Math.round(down / 60_000),
      incidents: outages,
      openSince: open ? open.startTime.toISOString() : null,
      openTicket: open?.jiraTicketKey ?? null,
      lastCheckedAt: last ? last.endTime.toISOString() : null,
      lastEventCount: last ? last.eventCount : null
    });
  }
  return result;
};

const average = (values: (number | null)[]): number | null => {
  const list = values.filter((v): v is number => v !== null);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
};

export interface ISourceSummary {
  logType: string;
  hosts: number;
  up: number;
  down: number;
  sla: number | null;
}
export interface ITenantSummary {
  id: string;
  code: string;
  name: string;
  monitored: boolean;
  hasSecops: boolean;
  slaTarget: number;
  sources: number;
  hosts: number;
  monitoredHosts: number;
  up: number;
  open: number;
  openTickets: number;
  incidents: number;
  sla: number | null;
  lastCheckedAt: string | null;
  sourceList: ISourceSummary[];
}

export const tenantSummaries = async (days: number, customerId?: string): Promise<ITenantSummary[]> => {
  const [customers, assets, sla] = await Promise.all([
    prisma.customers.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        isMonitored: true,
        ingestionSlaTarget: true,
        chronicle: { select: { id: true, deletedAt: true } }
      },
      where: { deletedAt: null, ...(customerId && { id: customerId }) },
      orderBy: { name: 'asc' }
    }),
    prisma.assets.findMany({
      select: { id: true, customerId: true, logType: true, isMonitored: true },
      where: { deletedAt: null, ...(customerId && { customerId }) }
    }),
    assetSla({ days, customerId })
  ]);
  return customers.map((customer) => {
    const own = assets.filter((a) => a.customerId === customer.id);
    const monitored = own.filter((a) => a.isMonitored);
    const rows = monitored.map((a) => sla.get(a.id)!).filter(Boolean);
    const byType = new Map<string, typeof own>();
    for (const asset of own) {
      const key = asset.logType ?? '(no log type)';
      byType.set(key, [...(byType.get(key) ?? []), asset]);
    }
    const lastChecked = rows.map((r) => r.lastCheckedAt).filter(Boolean).sort().pop() ?? null;
    return {
      id: customer.id,
      code: customer.code,
      name: customer.name,
      monitored: customer.isMonitored,
      hasSecops: !!customer.chronicle && !customer.chronicle.deletedAt,
      slaTarget: customer.ingestionSlaTarget ?? DEFAULT_SLA_TARGET,
      sources: byType.size,
      hosts: own.length,
      monitoredHosts: monitored.length,
      up: rows.filter((r) => r.status === 'up').length,
      open: rows.filter((r) => r.status === 'down').length,
      openTickets: rows.filter((r) => r.status === 'down' && r.openTicket).length,
      incidents: rows.reduce((sum, r) => sum + r.incidents, 0),
      sla: average(rows.map((r) => r.sla)),
      lastCheckedAt: lastChecked,
      sourceList: [...byType.entries()]
        .map(([logType, list]) => {
          const states = list.filter((a) => a.isMonitored).map((a) => sla.get(a.id)!).filter(Boolean);
          return {
            logType,
            hosts: list.length,
            up: states.filter((r) => r.status === 'up').length,
            down: states.filter((r) => r.status === 'down').length,
            sla: average(states.map((r) => r.sla))
          };
        })
        .sort((a, b) => b.down - a.down || a.logType.localeCompare(b.logType))
    };
  });
};
