import { ETemplateError } from '@/enums/template-error-enum';
import { ILogTypeMappingAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ILogTypeMappingAPI>
): Promise<void> {
  if (req.method !== 'PATCH') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'PATCH') {
      const id: string = req.query.id as string;

      const record = await prisma.dataSourceLogTypes.findUnique({
        where: { id }
      });
      if (!record) {
        return res
          .status(404)
          .json({ isSuccess: false, message: 'Mapping not found.' });
      }

      if (!record.isEdit) {
        return res.status(400).json({
          isSuccess: false,
          message: 'Baseline mappings cannot be modified.'
        });
      }

      const updated = await prisma.dataSourceLogTypes.update({
        where: { id },
        data: {
          deletedAt: record.deletedAt ? null : new Date(),
          source: 'manual'
        }
      });

      const action: string = updated.deletedAt ? 'archived' : 'restored';
      return res.status(200).json({
        isSuccess: true,
        message: `Mapping for "${record.logType}" has been ${action}.`,
        data: updated
      });
    }
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error ? error.message : ETemplateError.err500other
    });
  }
}