import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { IProfileField, LOG_CATEGORIES } from '@/utils/log-health-core';
import { profileFor } from '@/utils/log-health';
import prisma from '@/utils/prisma';

const LOG_TYPE_RE = /^[A-Z0-9_]{2,100}$/;
const FIELD_RE = /^[a-z_][a-z0-9_]*(\.[a-z0-9_]+)+$/;

// Expected UDM fields per log type.
export default apiHandler({
  GET: async (req, res) => {
    const logType = String(req.query.logType ?? '').trim().toUpperCase();
    if (!LOG_TYPE_RE.test(logType)) throw new ApiError(400, 'Give a log type.');
    res.status(200).json({ isSuccess: true, message: 'Profile found.', data: await profileFor(logType) });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const logType = bodyString(body, 'logType', 100).toUpperCase();
    if (!LOG_TYPE_RE.test(logType)) throw new ApiError(400, 'Invalid log type.');
    const category = bodyString(body, 'category', 50);
    if (!(LOG_CATEGORIES as readonly string[]).includes(category)) throw new ApiError(400, 'Choose a category.');
    const source = ['google-doc', 'baseline', 'custom'].includes(String(body.source)) ? String(body.source) : 'custom';
    const docUrl = bodyString(body, 'docUrl', 500) || null;
    if (docUrl && !/^https:\/\//.test(docUrl)) throw new ApiError(400, 'The documentation link must start with https://.');
    const fields: IProfileField[] = (Array.isArray(body.fields) ? body.fields : [])
      .map((x) => x as Record<string, unknown>)
      .map((x) => ({ path: String(x.path ?? '').trim(), required: x.required === true, ...(x.note ? { note: String(x.note).slice(0, 200) } : {}) }))
      .filter((x) => FIELD_RE.test(x.path))
      .slice(0, 60);
    if (!fields.length) throw new ApiError(400, 'Add at least one UDM field.');
    const data = { category, source, docUrl, fields: JSON.stringify(fields), notes: bodyString(body, 'notes', 2000) || null, lastUpdatedById: session.id };
    await prisma.logHealthProfiles.upsert({ where: { logType }, update: data, create: { logType, ...data } });
    res.status(200).json({ isSuccess: true, message: `Profile of ${logType} saved. It is used from the next analysis.`, data: await profileFor(logType) });
  },
  DELETE: async (req, res) => {
    const logType = String(req.query.logType ?? '').trim().toUpperCase();
    await prisma.logHealthProfiles.deleteMany({ where: { logType } });
    res.status(200).json({ isSuccess: true, message: `${logType} uses the category baseline again.`, data: await profileFor(logType) });
  }
});
