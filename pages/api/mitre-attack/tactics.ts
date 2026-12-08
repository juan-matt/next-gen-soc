import { ETemplateError } from '@/enums/template-error-enum';
import { ITacticAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ITacticAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { wTechniques, wSubTechniques } = req.query;

      const tactics = await prisma.tactics.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          version: true,
          url: true,
          techniques: wTechniques !== undefined && {
            select: {
              id: true,
              code: true,
              name: true,
              version: true,
              url: true,
              subTechniques: wSubTechniques !== undefined && {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  version: true,
                  url: true
                },
                where: { deletedAt: null },
                orderBy: { code: 'asc' }
              }
            },
            where: { parentTechniqueId: null, deletedAt: null },
            orderBy: { name: 'asc' }
          }
        },
        where: { deletedAt: null },
        orderBy: { sortOrder: 'asc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${tactics.length} tactic(s).`,
        data: tactics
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
