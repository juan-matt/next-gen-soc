import { ApiError, bodyString } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { KeywordType, STORED_KEYWORD_TYPES } from '@/utils/threat-intel';
import 'server-only';

export const parseKeywordBody = async (body: Record<string, unknown>) => {
  const type = bodyString(body, 'type', 20) as KeywordType;
  const value = bodyString(body, 'value', 150);
  if (!STORED_KEYWORD_TYPES.includes(type)) throw new ApiError(400, 'Keyword type is not valid.');
  if (value.length < 2) throw new ApiError(400, 'Keyword must be at least 2 characters.');
  const ids = Array.isArray(body.customerIds)
    ? body.customerIds.filter((id): id is string => typeof id === 'string')
    : [];
  const valid = ids.length
    ? (
        await prisma.customers.findMany({
          select: { id: true },
          where: { id: { in: ids }, deletedAt: null }
        })
      ).map((c) => c.id)
    : [];
  return { type, value, customerIds: valid, isActive: body.isActive !== false };
};

