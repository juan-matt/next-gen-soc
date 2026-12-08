import { ETemplateError } from '@/enums/template-error-enum';
import { ILogTypeAPI, ILogTypeMappingAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ILogTypeAPI | ILogTypeMappingAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'PUT') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }
  try {
    if (req.method === 'GET') {
      const dataSources = await prisma.dataSources.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          url: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
          dataSourceLogTypes: {
            select: {
              id: true,
              dataSourceId: true,
              logType: true,
              source: true,
              isEdit: true,
              createdAt: true,
              updatedAt: true,
              deletedAt: true
            },
            orderBy: { logType: 'asc' }
          },
          dataSourceTechniques: {
            select: {
              id: true,
              dataSourceId: true,
              techniqueId: true,
              source: true,
              isEdit: true,
              createdAt: true,
              updatedAt: true,
              deletedAt: true,
              technique: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  url: true,
                  parentTechniqueId: true
                }
              }
            },
            orderBy: { technique: { code: 'asc' } }
          }
        },
        where: { deletedAt: null },
        orderBy: { name: 'asc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${dataSources.length} data sources.`,
        data: { dataSources }
      });
    }
    if (req.method === 'POST') {
      const { dataSourceIds, logType } = req.body;
      if (
        !dataSourceIds ||
        !Array.isArray(dataSourceIds) ||
        dataSourceIds.length === 0 ||
        !logType
      ) {
        res.status(400).json({
          isSuccess: false,
          message: 'dataSourceIds (array) and [id] are required.'
        });
        return;
      }

      let created = 0;
      let restored = 0;
      let skipped = 0;

      for (const dataSourceId of dataSourceIds as string[]) {
        const existing = await prisma.dataSourceLogTypes.findFirst({
          where: { dataSourceId, logType, isEdit: true, deletedAt: null }
        });
        if (existing) {
          skipped++;
          continue;
        }

        const archived = await prisma.dataSourceLogTypes.findFirst({
          where: {
            dataSourceId,
            logType,
            isEdit: true,
            NOT: { deletedAt: null }
          }
        });
        if (archived) {
          await prisma.dataSourceLogTypes.update({
            where: { id: archived.id },
            data: { deletedAt: null, source: 'manual' }
          });
          restored++;
          continue;
        }

        await prisma.dataSourceLogTypes.create({
          data: { dataSourceId, logType, source: 'manual', isEdit: true }
        });
        created++;
      }

      res.status(200).json({
        isSuccess: true,
        message: `Log type "${logType}" mapped to ${dataSourceIds.length} data source(s). Created: ${created}, Restored: ${restored}, Skipped: ${skipped}.`
      });
    }
    if (req.method === 'PUT') {
      const { logType, dataSourceIds } = req.body;
      if (!logType || !Array.isArray(dataSourceIds)) {
        res.status(400).json({
          isSuccess: false,
          message: '[id] and dataSourceIds (array) are required.'
        });
        return;
      }

      const currentMappings = await prisma.dataSourceLogTypes.findMany({
        where: { logType, isEdit: true, deletedAt: null }
      });
      const currentDataSourceIds: Set<string> = new Set(
        currentMappings.map((mapping) => mapping.dataSourceId)
      );
      const targetDataSourceIds: Set<string> = new Set(
        dataSourceIds as string[]
      );

      const toRemove = currentMappings.filter(
        (mapping) => !targetDataSourceIds.has(mapping.dataSourceId)
      );
      if (toRemove.length > 0) {
        await prisma.dataSourceLogTypes.updateMany({
          where: { id: { in: toRemove.map((mapping) => mapping.id) } },
          data: { deletedAt: new Date(), source: 'manual' }
        });
      }

      const toAdd = [...targetDataSourceIds].filter(
        (dataSourceId: string): boolean =>
          !currentDataSourceIds.has(dataSourceId)
      );
      for (const dataSourceId of toAdd) {
        const archived = await prisma.dataSourceLogTypes.findFirst({
          where: {
            dataSourceId,
            logType,
            isEdit: true,
            NOT: { deletedAt: null }
          }
        });
        if (archived) {
          await prisma.dataSourceLogTypes.update({
            where: { id: archived.id },
            data: { deletedAt: null, source: 'manual' }
          });
        } else {
          await prisma.dataSourceLogTypes.create({
            data: { dataSourceId, logType, source: 'manual', isEdit: true }
          });
        }
      }

      res.status(200).json({
        isSuccess: true,
        message: `Mappings for "${logType}" updated. Added ${toAdd.length}, removed ${toRemove.length}.`
      });
    }
    return res.status(405).json({
      isSuccess: false,
      message: ETemplateError.err405
    });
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
