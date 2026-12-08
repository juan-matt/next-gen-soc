import { ETemplateError } from '@/enums/template-error-enum';
import { ISecretKeyAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaSecretKey } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ISecretKeyAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'PATCH') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'GET') {
      const [secretKey, secretKeyTags] = await Promise.all([
        prisma.secretKeys.findFirst({
          select: {
            id: true,
            toolName: true,
            tag: true,
            startedAt: true,
            expiredAt: true,
            participants: true
          },
          where: { id: id, deletedAt: null }
        }),
        prisma.secretKeys.findMany({
          select: {
            tag: true
          },
          where: { deletedAt: null, tag: { not: null } },
          orderBy: { tag: 'asc' },
          distinct: ['tag']
        })
      ]);
      if (!secretKey) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Secret key not found.'
        });
      }

      const secretKeyTagsUnique = secretKeyTags
        .map(
          (secretKeyTag: { tag: string | null }): string | null =>
            secretKeyTag.tag
        )
        .filter((tag): tag is string => tag !== null);

      return res.status(200).json({
        isSuccess: true,
        message: 'Secret key found.',
        data: [secretKey],
        tags: secretKeyTagsUnique
      });
    } else if (req.method === 'PUT') {
      const { toolName, tag, startedAt, expiredAt, participants } = req.body;

      try {
        await schemaSecretKey.validateAsync(
          {
            toolName: toolName,
            tag: tag,
            startedAt: new Date(startedAt),
            expiredAt: new Date(expiredAt),
            participants
          },
          { context: { id: id } }
        );
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      await prisma.secretKeys.update({
        data: {
          toolName,
          tag: tag || null,
          startedAt: new Date(startedAt),
          expiredAt: new Date(expiredAt),
          participants: participants || null
        },
        where: { id: id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Secret key has been updated.'
      });
    } else if (req.method === 'PATCH') {
      const secretKey = await prisma.secretKeys.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!secretKey) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Secret key not found.'
        });
      }

      await prisma.secretKeys.update({
        data: { deletedAt: secretKey.deletedAt ? null : new Date() },
        where: { id: secretKey.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Secret key status has been updated.'
      });
    }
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
