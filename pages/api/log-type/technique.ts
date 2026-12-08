import { ETemplateError } from '@/enums/template-error-enum';
import { ILogTypeTechniqueAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ILogTypeTechniqueAPI>
): Promise<void> {
  if (req.method !== 'PUT') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'PUT') {
      const { dataSourceId, techniqueIds } = req.body;
      if (!dataSourceId || !Array.isArray(techniqueIds)) {
        return res.status(400).json({
          isSuccess: false,
          message: 'dataSourceId and techniqueIds[] are required.'
        });
      }

      const dataSource = await prisma.dataSources.findUnique({
        where: { id: dataSourceId }
      });
      if (!dataSource) {
        return res
          .status(404)
          .json({ isSuccess: false, message: 'Data source not found.' });
      }

      const currentMappings = await prisma.dataSourceTechniques.findMany({
        where: { dataSourceId, isEdit: true, deletedAt: null }
      });
      const currentTechIds: Set<string> = new Set(
        currentMappings.map((mapping): string => mapping.techniqueId)
      );
      const targetTechIds: Set<string> = new Set(techniqueIds as string[]);

      const toRemove = currentMappings.filter(
        (mapping): boolean => !targetTechIds.has(mapping.techniqueId)
      );
      if (toRemove.length > 0) {
        await prisma.dataSourceTechniques.updateMany({
          where: { id: { in: toRemove.map((mapping): string => mapping.id) } },
          data: { deletedAt: new Date(), source: 'manual' }
        });
      }

      const toAdd: string[] = [...targetTechIds].filter(
        (techniqueId: string): boolean => !currentTechIds.has(techniqueId)
      );
      for (const techniqueId of toAdd) {
        const archived = await prisma.dataSourceTechniques.findFirst({
          where: {
            dataSourceId,
            techniqueId,
            isEdit: true,
            NOT: { deletedAt: null }
          }
        });
        if (archived) {
          await prisma.dataSourceTechniques.update({
            where: { id: archived.id },
            data: { deletedAt: null, source: 'manual' }
          });
        } else {
          await prisma.dataSourceTechniques.create({
            data: { dataSourceId, techniqueId, source: 'manual', isEdit: true }
          });
        }
      }

      return res.status(200).json({
        isSuccess: true,
        message: `Technique mapping for "${dataSource.name}" updated. Added ${toAdd.length}, removed ${toRemove.length}.`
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