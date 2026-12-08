import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { keyHint } from '@/utils/ai';
import { parseAiProvider } from '@/utils/ai-validate';
import { getSession } from '@/utils/auth';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

// Fields safe to return to the browser (never the encrypted key itself).
const AI_PROVIDER_SELECT = {
  id: true,
  name: true,
  provider: true,
  baseUrl: true,
  model: true,
  apiKeyHint: true,
  isDefault: true,
  isActive: true,
  lastTestedAt: true,
  lastTestSuccess: true,
  lastTestMessage: true,
  createdAt: true,
  updatedAt: true
} as const;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const data = await prisma.aiProviders.findMany({
        select: AI_PROVIDER_SELECT,
        where: { deletedAt: null },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }]
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Found ${data.length} provider(s).`,
        data
      });
    }

    const session: ISession = getSession(req);
    const input = parseAiProvider(req.body ?? {}, false);
    if (typeof input === 'string') {
      return res.status(400).json({ isSuccess: false, message: input });
    }

    const isFirst =
      (await prisma.aiProviders.count({ where: { deletedAt: null } })) === 0;
    const isDefault = input.isDefault || isFirst;

    await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.aiProviders.updateMany({
          where: { isDefault: true },
          data: { isDefault: false }
        });
      }
      await tx.aiProviders.create({
        data: {
          name: input.name,
          provider: input.provider,
          baseUrl: input.baseUrl,
          model: input.model,
          apiKey: input.apiKey ? encrypt(input.apiKey) : null,
          apiKeyHint: input.apiKey ? keyHint(input.apiKey) : null,
          isDefault,
          isActive: input.isActive,
          createdById: session.id,
          lastUpdatedById: session.id
        }
      });
    });

    return res
      .status(201)
      .json({ isSuccess: true, message: `Provider ${input.name} has been added.` });
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
