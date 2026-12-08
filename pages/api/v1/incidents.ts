import { ApiError } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { clientScope, intParam, ok, publicApi } from '@/utils/public-api';
import {
  customerMatcher,
  IIncidentInput,
  IncidentRow,
  listIncidents,
  parseMetricsQuery,
  toIncidentRow,
  upsertIncidentRows
} from '@/utils/soc-metrics';

const MAX_BATCH = 500;

export default publicApi({
  GET: {
    scope: 'incidents:read',
    handler: async (req, res, key) => {
      const query = parseMetricsQuery(req.query, clientScope(req, key));
      const data = await listIncidents({
        ...query,
        limit: intParam(req.query.limit, 500, 1, 2000),
        skip: intParam(req.query.skip, 0, 0, 1_000_000),
        openOnly: req.query.open === '1'
      });
      ok(res, data, `Found ${data.total} incident(s).`);
    }
  },
  POST: {
    scope: 'incidents:write',
    handler: async (req, res, key) => {
      const body = req.body as unknown;
      const list = Array.isArray(body)
        ? body
        : body && typeof body === 'object' && Array.isArray((body as { incidents?: unknown }).incidents)
          ? (body as { incidents: unknown[] }).incidents
          : body && typeof body === 'object'
            ? [body]
            : [];
      if (!list.length) throw new ApiError(400, 'Send { "incidents": [ ... ] } with at least one incident.');
      if (list.length > MAX_BATCH) throw new ApiError(400, `Send at most ${MAX_BATCH} incidents per request.`);

      const matchCustomer = await customerMatcher();
      const rows: IncidentRow[] = [];
      const errors: { index: number; externalId: string | null; message: string }[] = [];
      const seen = new Set<string>();
      list.forEach((item, index) => {
        const input = (item && typeof item === 'object' ? item : {}) as IIncidentInput;
        try {
          if (key.customerId && input.customerId && matchCustomer(input.customerId) !== key.customerId) {
            throw new ApiError(403, 'This API key can only send incidents for its own client.');
          }
          const row = toIncidentRow('api', { ...input, customerId: key.customerId ?? input.customerId ?? null }, matchCustomer);
          if (seen.has(row.externalId)) throw new ApiError(400, `externalId "${row.externalId}" is sent twice.`);
          seen.add(row.externalId);
          rows.push({ ...row, apiKeyId: key.id });
        } catch (error) {
          errors.push({
            index,
            externalId: typeof input.externalId === 'string' ? input.externalId : null,
            message: error instanceof Error ? error.message : 'Invalid incident.'
          });
        }
      });

      // A client-bound key may not overwrite another client's incident.
      if (key.customerId && rows.length) {
        const others = await prisma.socIncidents.findMany({
          select: { externalId: true },
          where: { source: 'api', externalId: { in: rows.map((r) => r.externalId) }, NOT: { customerId: key.customerId } }
        });
        const blocked = new Set(others.map((o) => o.externalId));
        for (let i = rows.length - 1; i >= 0; i--) {
          if (blocked.has(rows[i].externalId)) {
            errors.push({ index: -1, externalId: rows[i].externalId, message: 'This externalId belongs to another client.' });
            rows.splice(i, 1);
          }
        }
      }

      const result = await upsertIncidentRows(rows);
      res.status(errors.length && !rows.length ? 400 : 200).json({
        isSuccess: rows.length > 0,
        message: `${result.created} created, ${result.updated} updated, ${errors.length} rejected.`,
        data: { ...result, rejected: errors.length, errors }
      });
    }
  },
  DELETE: {
    scope: 'incidents:write',
    handler: async (req, res, key) => {
      const externalId = typeof req.query.externalId === 'string' ? req.query.externalId.trim() : '';
      if (!externalId) throw new ApiError(400, 'Give the externalId to delete.');
      const result = await prisma.socIncidents.updateMany({
        where: { source: 'api', externalId, deletedAt: null, ...(key.customerId && { customerId: key.customerId }) },
        data: { deletedAt: new Date() }
      });
      if (!result.count) throw new ApiError(404, 'No incident sent through the API has this externalId.');
      ok(res, { deleted: result.count }, 'Incident deleted.');
    }
  }
});
