import { ApiError, bodyString } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { buildIocQueries, clientNameMap } from '@/utils/threat-intel';
import 'server-only';

export const HUNT_STATUSES = ['draft', 'ready', 'closed'];
export const HUNT_PLATFORMS = ['secops', 'sentinel'];
export const HUNT_RESULTS = ['no_hits', 'hits', 'inconclusive', 'error'];

export const validCustomerId = async (raw: unknown): Promise<string | null> => {
  if (typeof raw !== 'string' || !raw) return null;
  const customer = await prisma.customers.findFirst({
    select: { id: true },
    where: { id: raw, deletedAt: null }
  });
  if (!customer) throw new ApiError(400, 'Client not found.');
  return customer.id;
};

// Fill an IOC hunt's queries from the article's IOCs (no AI needed).
export const applyIocTemplate = async (huntId: string): Promise<number> => {
  const hunt = await prisma.tiHunts.findUniqueOrThrow({
    where: { id: huntId },
    include: { article: { include: { iocs: true } } }
  });
  const iocs = hunt.article?.iocs ?? [];
  if (iocs.length === 0) {
    throw new ApiError(400, 'This article has no IOCs yet. Run the AI analysis or add IOCs first.');
  }
  const { secops, sentinel } = buildIocQueries(iocs);
  await prisma.tiHunts.update({
    where: { id: huntId },
    data: {
      secopsQuery: secops,
      sentinelQuery: sentinel,
      queryNotes:
        'Generated from the IOC list. Any hit is worth triage: check the host, user and time, then pivot on related activity. Re-generate after adding IOCs.',
      queryStatus: 'done',
      queryError: null,
      status: hunt.status === 'draft' ? 'ready' : hunt.status
    }
  });
  return iocs.length;
};

export const listHunts = async () => {
  const [rows, names] = await Promise.all([
    prisma.tiHunts.findMany({
      where: { deletedAt: null },
      include: {
        article: { select: { id: true, title: true, priority: true } },
        logs: { orderBy: { ranAt: 'desc' }, take: 1 },
        _count: { select: { logs: true } }
      },
      orderBy: { createdAt: 'desc' }
    }),
    clientNameMap()
  ]);
  return rows.map((hunt) => ({
    id: hunt.id,
    type: hunt.type,
    title: hunt.title,
    hypothesis: hunt.hypothesis,
    status: hunt.status,
    customerId: hunt.customerId,
    customerName: hunt.customerId ? names.get(hunt.customerId) ?? null : null,
    article: hunt.article,
    hasSecops: !!hunt.secopsQuery,
    hasSentinel: !!hunt.sentinelQuery,
    queryStatus: hunt.queryStatus,
    queryError: hunt.queryError,
    logCount: hunt._count.logs,
    lastLog: hunt.logs[0]
      ? {
          ...hunt.logs[0],
          customerName: hunt.logs[0].customerId ? names.get(hunt.logs[0].customerId) ?? null : null
        }
      : null,
    createdAt: hunt.createdAt,
    updatedAt: hunt.updatedAt
  }));
};

export const parseHuntBody = (body: Record<string, unknown>) => ({
  title: bodyString(body, 'title', 300),
  hypothesis: bodyString(body, 'hypothesis', 10_000) || null
});
