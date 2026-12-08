import { ETemplateError } from '@/enums/template-error-enum';
import { ISecretKeyAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaSecretKey } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ISecretKeyAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { fetchAll } = req.query;
      const [secretKeys, secretKeyTags] = await Promise.all([
        prisma.secretKeys.findMany({
          select: {
            id: true,
            toolName: true,
            tag: true,
            startedAt: true,
            expiredAt: true,
            participants: true,
            ...(fetchAll && {
              createdAt: true,
              updatedAt: true,
              deletedAt: true
            })
          },
          ...(!fetchAll && { where: { deletedAt: null } }),
          orderBy: { createdAt: 'asc' }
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
      const secretKeyTagsUnique = secretKeyTags
        .map(
          (secretKey: { tag: string | null }): string | null => secretKey.tag
        )
        .filter((tag): tag is string => tag !== null);

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${secretKeys.length} secret key(s).`,
        data: secretKeys,
        tags: secretKeyTagsUnique
      });
    } else if (req.method === 'POST') {
      const { toolName, tag, startedAt, expiredAt, participants } = req.body;

      try {
        await schemaSecretKey.validateAsync({
          toolName: toolName,
          tag: tag,
          startedAt: new Date(startedAt),
          expiredAt: new Date(expiredAt),
          participants: participants
        });
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      await prisma.secretKeys.create({
        data: {
          toolName: toolName,
          tag: tag || null,
          startedAt: new Date(startedAt),
          expiredAt: new Date(expiredAt),
          participants: participants || null
        }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Secret key has been added.'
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
