import { ETemplateError } from '@/enums/template-error-enum';
import { ITechniqueDataQuality } from '@/interfaces/core';
import { ITechniqueDataQualityAPI } from '@/interfaces/core/api';
import { getHeatmapColor } from '@/utils/coverage';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ITechniqueDataQualityAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      let { customerId, logType } = req.query;
      if (Array.isArray(customerId)) customerId = customerId[0];
      if (Array.isArray(logType)) logType = logType[0];
      if (!customerId) {
        return res
          .status(400)
          .json({ isSuccess: false, message: 'Customer ID is required.' });
      }

      const [customer, assets, techniques] = await Promise.all([
        prisma.customers.findFirst({
          select: { name: true },
          where: { id: customerId, deletedAt: null }
        }),
        prisma.assets.findMany({
          select: { logType: true },
          where: { customerId, deletedAt: null },
          distinct: ['logType']
        }),
        prisma.techniques.findMany({
          select: {
            code: true,
            dataSourceTechniques: {
              select: {
                dataSource: {
                  select: {
                    dataSourceLogTypes: {
                      select: { logType: true },
                      where: {
                        isEdit: true,
                        deletedAt: null,
                        ...(logType ? { logType } : {})
                      }
                    }
                  }
                }
              },
              where: {
                isEdit: true,
                deletedAt: null,
                dataSource: { deletedAt: null }
              }
            }
          },
          where: {
            deletedAt: null,
            dataSourceTechniques: logType
              ? {
                  some: {
                    isEdit: true,
                    deletedAt: null,
                    dataSource: {
                      deletedAt: null,
                      dataSourceLogTypes: {
                        some: { isEdit: true, deletedAt: null, logType }
                      }
                    }
                  }
                }
              : undefined
          }
        })
      ]);
      const customerName: string | undefined = customer?.name;
      const customerLogTypes: Set<string> = new Set(
        assets
          .map((asset: { logType: string | null }): string => asset.logType ?? '')
          .filter((logType: string): boolean => logType.length > 0)
      );

      const result: ITechniqueDataQuality[] = techniques.map(
        (technique): ITechniqueDataQuality => {
          const neededSet: Set<string> = new Set<string>();
          for (const dataSourceTechnique of technique.dataSourceTechniques) {
            for (const dataSourceLogType of dataSourceTechnique.dataSource.dataSourceLogTypes) {
              neededSet.add(dataSourceLogType.logType);
            }
          }
          const needed: number = neededSet.size;
          const matched: number = [...neededSet].filter((logTypeItem: string): boolean =>
            customerLogTypes.has(logTypeItem)
          ).length;
          const score: number =
            needed > 0 ? Math.round((matched / needed) * 100) : 0;
          return {
            code: technique.code,
            score,
            color: getHeatmapColor(score, 100, true),
            matchedCount: matched,
            neededCount: needed
          };
        }
      );

      return res.status(200).json({
        isSuccess: true,
        message: `Data quality scored for ${result.length} technique(s). Customer ${customerName} has ${customerLogTypes.size} log type(s).`,
        data: {
          techniques: result,
          customerLogTypeCount: customerLogTypes.size,
          logTypes: [...customerLogTypes]
        }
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