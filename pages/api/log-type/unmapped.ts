import { ETemplateError } from '@/enums/template-error-enum';
import { ILogTypeUnmappedAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ILogTypeUnmappedAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const assets: { logType: string | null }[] = await prisma.assets.findMany(
        {
          select: { logType: true },
          where: { deletedAt: null },
          distinct: ['logType']
        }
      );
      const allAssetLogTypes: Set<string> = new Set(
        assets
          .map(
            (asset: { logType: string | null }): string => asset.logType ?? ''
          )
          .filter((logType: string): boolean => logType.length > 0)
      );

      const activeMappings: { logType: string }[] =
        await prisma.dataSourceLogTypes.findMany({
          select: { logType: true },
          where: { isEdit: true, deletedAt: null },
          distinct: ['logType']
        });
      const mappedLogTypes: Set<string> = new Set(
        activeMappings.map(
          (mapping: { logType: string }): string => mapping.logType
        )
      );

      const unmappedLogTypes: string[] = [...allAssetLogTypes]
        .filter((logType: string): boolean => !mappedLogTypes.has(logType))
        .sort();

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${unmappedLogTypes.length} unmapped log types.`,
        data: { unmappedLogTypes }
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
