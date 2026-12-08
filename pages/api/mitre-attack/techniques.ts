import { ETemplateError } from '@/enums/template-error-enum';
import { ITechniqueAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ITechniqueAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const techniques = await prisma.techniques.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          tactics: {
            select: {
              id: true,
              code: true,
              name: true,
              sortOrder: true
            },
            where: { deletedAt: null }
          },
          parentTechnique: {
            select: {
              tactics: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  sortOrder: true
                },
                where: { deletedAt: null }
              }
            },
            where: { deletedAt: null }
          }
        },
        where: { deletedAt: null },
        orderBy: { code: 'asc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${techniques.length} technique(s).`,
        data: techniques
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
