import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { keyHint } from '@/utils/ai';
import { parseAiProvider } from '@/utils/ai-validate';
import { getSession } from '@/utils/auth';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'PUT' && req.method !== 'DELETE') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    const session: ISession = getSession(req);
    const existing = await prisma.aiProviders.findFirst({
      select: { id: true, name: true, apiKey: true, isDefault: true, provider: true, baseUrl: true },
      where: { id, deletedAt: null }
    });
    if (!existing) {
      return res
        .status(404)
        .json({ isSuccess: false, message: 'Provider not found.' });
    }

    if (req.method === 'DELETE') {
      await prisma.$transaction(async (tx) => {
        await tx.aiProviders.update({
          where: { id },
          data: {
            deletedAt: new Date(),
            isDefault: false,
            apiKey: null,
            lastUpdatedById: session.id
          }
        });
        if (existing.isDefault) {
          // Promote the oldest remaining active provider.
          const next = await tx.aiProviders.findFirst({
            select: { id: true },
            where: { deletedAt: null, isActive: true },
            orderBy: { createdAt: 'asc' }
          });
          if (next) {
            await tx.aiProviders.update({
              where: { id: next.id },
              data: { isDefault: true }
            });
          }
        }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Provider ${existing.name} has been deleted.`
      });
    }

    // PUT with only { isDefault: true } = "Set as default".
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (Object.keys(body).length === 1 && body.isDefault === true) {
      await prisma.$transaction([
        prisma.aiProviders.updateMany({
          where: { isDefault: true },
          data: { isDefault: false }
        }),
        prisma.aiProviders.update({
          where: { id },
          data: { isDefault: true, isActive: true, lastUpdatedById: session.id }
        })
      ]);
      return res.status(200).json({
        isSuccess: true,
        message: `${existing.name} is now the default provider.`
      });
    }

    const input = parseAiProvider(body, !!existing.apiKey);
    if (typeof input === 'string') {
      return res.status(400).json({ isSuccess: false, message: input });
    }
    // A stored key stays with the endpoint it was given for: a new provider or
    // base URL needs it again (otherwise an edit could send it to another host).
    if (
      existing.apiKey &&
      !input.apiKey &&
      !input.clearApiKey &&
      (input.provider !== existing.provider || (input.baseUrl ?? '') !== (existing.baseUrl ?? ''))
    ) {
      return res.status(400).json({ isSuccess: false, message: 'The provider or base URL changed: enter the API key again.' });
    }

    await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.aiProviders.updateMany({
          where: { isDefault: true, NOT: { id } },
          data: { isDefault: false }
        });
      }
      await tx.aiProviders.update({
        where: { id },
        data: {
          name: input.name,
          provider: input.provider,
          baseUrl: input.baseUrl,
          model: input.model,
          ...(input.apiKey
            ? { apiKey: encrypt(input.apiKey), apiKeyHint: keyHint(input.apiKey) }
            : input.clearApiKey
              ? { apiKey: null, apiKeyHint: null }
              : {}),
          isDefault: input.isDefault,
          isActive: input.isActive,
          lastUpdatedById: session.id
        }
      });
    });

    return res
      .status(200)
      .json({ isSuccess: true, message: `Provider ${input.name} has been updated.` });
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
