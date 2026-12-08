import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { getMispConfig } from '@/utils/integrations';
import {
  eventTags,
  MISP_THREAT_LEVEL,
  mispErrorMessage,
  readableTag,
  searchMispEvents
} from '@/utils/misp';
import { importMispEventById } from '@/utils/threat-intel';
import type { NextApiResponse } from 'next';

// Threat Hunting > Import from MISP: search events, then import one as an
// article whose IOCs can be hunted. Read-only towards MISP.
export default apiHandler({
  // body.action "search" lists events; otherwise body.eventId is imported.
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.action === 'search') {
      await searchEvents(body, res);
      return;
    }
    await importEvent(body, res, session.id);
  }
});

const searchEvents = async (
  body: Record<string, unknown>,
  res: NextApiResponse
): Promise<void> => {
  const config = await getMispConfig();
  if (!config)
    throw new ApiError(
      400,
      'MISP is not connected. Set it up in Admin > Integrations.'
    );
  const query = bodyString(body, 'query', 200).trim();
  const days = Math.min(Math.max(Number(body.days) || 30, 1), 365);
  try {
    const events = await searchMispEvents(config, { query, days, limit: 50 });
    res.status(200).json({
      isSuccess: true,
      message: `Found ${events.length} MISP event(s).`,
      data: events.map((event) => ({
        id: event.id,
        info: event.info,
        date: event.date ?? null,
        org: event.Orgc?.name ?? null,
        threatLevel: MISP_THREAT_LEVEL[event.threat_level_id ?? ''] ?? null,
        attributeCount: Number(event.attribute_count ?? 0),
        tags: eventTags(event)
          .filter((t) => !/^tlp:|^pap:/i.test(t))
          .map(readableTag)
          .slice(0, 8)
      }))
    });
  } catch (error) {
    throw new ApiError(400, mispErrorMessage(error));
  }
};

const importEvent = async (
  body: Record<string, unknown>,
  res: NextApiResponse,
  userId: string
): Promise<void> => {
  const eventId = bodyString(body, 'eventId', 40);
  if (!/^[\w-]+$/.test(eventId))
    throw new ApiError(400, 'Choose a MISP event.');
  let result;
  try {
    result = await importMispEventById(eventId, userId);
  } catch (error) {
    throw new ApiError(
      400,
      error instanceof Error && !('isAxiosError' in error)
        ? error.message
        : mispErrorMessage(error)
    );
  }
  res.status(result.isNew ? 201 : 200).json({
    isSuccess: true,
    message: result.isNew
      ? 'MISP event imported with its IOCs.'
      : 'This MISP event is already in the list.',
    data: { id: result.id }
  });
};
