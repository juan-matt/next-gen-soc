import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { COLLECTORS } from '@/utils/log-health-core';
import { getSettings } from '@/utils/log-health';
import prisma from '@/utils/prisma';

const int = (value: unknown, min: number, max: number, name: string): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new ApiError(400, `${name} must be a whole number from ${min} to ${max}.`);
  return n;
};

// Per-client settings: collector, delay target, period, log types to keep in full.
export default apiHandler({
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const customerId = bodyString(body, 'customerId', 25);
    if (!(await prisma.customers.findFirst({ where: { id: customerId, deletedAt: null } }))) throw new ApiError(404, 'Client not found.');
    const collector = bodyString(body, 'collector', 20);
    if (!(COLLECTORS as readonly string[]).includes(collector)) throw new ApiError(400, 'Choose BindPlane or Cribl Stream.');
    const protectedLogTypes = Array.isArray(body.protectedLogTypes)
      ? [...new Set(body.protectedLogTypes.map((v) => String(v).trim().toUpperCase()).filter((v) => /^[A-Z0-9_]{2,100}$/.test(v)))].slice(0, 200)
      : [];
    const data = {
      collector,
      retentionDays: int(body.retentionDays, 1, 3650, 'Retention'),
      maxDelayMinutes: int(body.maxDelayMinutes, 1, 1440, 'Maximum delay'),
      periodDays: int(body.periodDays, 7, 90, 'Analysis period'),
      protectedLogTypes: JSON.stringify(protectedLogTypes),
      lastUpdatedById: session.id
    };
    await prisma.logHealthSettings.upsert({ where: { customerId }, update: data, create: { customerId, ...data } });
    res.status(200).json({ isSuccess: true, message: 'Settings saved.', data: await getSettings(customerId) });
  }
});
