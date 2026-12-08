import { ETemplateError } from '@/enums/template-error-enum';
import { ISyncLogItem } from '@/interfaces/core';
import { IMITREATTACKSyncAPI } from '@/interfaces/core/api';
import { TechniquesPython } from '@/interfaces/python';
import { IMITREATTACKPythonAPI } from '@/interfaces/python/api';
import { axiosSupport } from '@/utils/axios/client';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';
import { remark } from 'remark';
import html from 'remark-html';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IMITREATTACKSyncAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { fetch } = req.query;

      const { tactics }: IMITREATTACKPythonAPI = (
        await axiosSupport.get('/mitre_attack_tactics', {
          params: { fetch },
          headers: {
            Authorization: req.headers.authorization
          }
        })
      ).data;

      const logs: ISyncLogItem[] = [];
      const tacticIDs: string[] = [];
      const techniqueIDs: string[] = [];

      for (const tactic of tactics) {
        tacticIDs.push(tactic.id);
        const tacticData = {
          name: tactic.name,
          description: String(
            await remark().use(html).process(tactic.description)
          ),
          version: tactic.version,
          url: tactic.url,
          createdAtMITRE: tactic.created,
          modifiedAtMITRE: tactic.modified
        };

        const isTacticExist: {
          id: string;
          name: string;
          version: string;
          deletedAt: Date | null;
        } | null = await prisma.tactics.findFirst({
          select: {
            id: true,
            name: true,
            version: true,
            deletedAt: true
          },
          where: { code: tactic.id }
        });
        if (!isTacticExist) {
          await prisma.tactics.create({
            data: { code: tactic.id, sortOrder: 0, ...tacticData }
          });
          logs.push({
            type: 'created',
            category: 'tactic',
            code: tactic.id,
            name: tactic.name,
            description: tacticData.description,
            version: tactic.version,
            url: tactic.url
          });
        } else {
          if (isTacticExist.deletedAt) {
            logs.push({
              type: 'restored',
              category: 'tactic',
              code: tactic.id,
              name: tactic.name,
              description: tacticData.description,
              version: tactic.version,
              url: tactic.url
            });
          } else if (
            isTacticExist.version !== tactic.version ||
            isTacticExist.name !== tactic.name
          ) {
            logs.push({
              type: 'updated',
              category: 'tactic',
              code: tactic.id,
              name: tactic.name,
              description: tacticData.description,
              version: tactic.version,
              url: tactic.url
            });
          }
          await prisma.tactics.update({
            where: { id: isTacticExist.id },
            data: { ...tacticData, deletedAt: null }
          });
        }

        for (const technique of tactic.techniques) {
          techniqueIDs.push(technique.id);
          const techniqueData = {
            name: technique.name,
            description: String(
              await remark().use(html).process(technique.description)
            ),
            version: technique.version,
            url: technique.url,
            createdAtMITRE: technique.created,
            modifiedAtMITRE: technique.modified
          };

          const isTechniqueExist: {
            id: string;
            name: string;
            version: string;
            deletedAt: Date | null;
          } | null = await prisma.techniques.findFirst({
            select: {
              id: true,
              name: true,
              version: true,
              deletedAt: true
            },
            where: { code: technique.id }
          });
          if (!isTechniqueExist) {
            await prisma.techniques.create({
              data: { code: technique.id, ...techniqueData }
            });
            logs.push({
              type: 'created',
              category: 'technique',
              code: technique.id,
              name: technique.name,
              description: techniqueData.description,
              version: technique.version,
              url: technique.url
            });
          } else {
            if (isTechniqueExist.deletedAt) {
              logs.push({
                type: 'restored',
                category: 'technique',
                code: technique.id,
                name: technique.name,
                description: techniqueData.description,
                version: technique.version,
                url: technique.url
              });
            } else if (
              isTechniqueExist.version !== technique.version ||
              isTechniqueExist.name !== technique.name
            ) {
              logs.push({
                type: 'updated',
                category: 'technique',
                code: technique.id,
                name: technique.name,
                description: techniqueData.description,
                version: technique.version,
                url: technique.url
              });
            }
            await prisma.techniques.update({
              where: { id: isTechniqueExist.id },
              data: { ...techniqueData, deletedAt: null }
            });
          }

          if (technique.subTechniques) {
            for (const subTechnique of technique.subTechniques) {
              techniqueIDs.push(subTechnique.id);
              const subTechniqueData = {
                name: subTechnique.name,
                description: String(
                  await remark().use(html).process(subTechnique.description)
                ),
                version: subTechnique.version,
                url: subTechnique.url,
                createdAtMITRE: subTechnique.created,
                modifiedAtMITRE: subTechnique.modified
              };

              const isSubTechniqueExist: {
                id: string;
                name: string;
                version: string;
                deletedAt: Date | null;
              } | null = await prisma.techniques.findFirst({
                where: { code: subTechnique.id },
                select: {
                  id: true,
                  name: true,
                  version: true,
                  deletedAt: true
                }
              });
              if (!isSubTechniqueExist) {
                await prisma.techniques.create({
                  data: {
                    code: subTechnique.id,
                    ...subTechniqueData,
                    parentTechnique: { connect: { code: technique.id } }
                  }
                });
                logs.push({
                  type: 'created',
                  category: 'sub-technique',
                  code: subTechnique.id,
                  name: subTechnique.name,
                  description: subTechniqueData.description,
                  version: subTechnique.version,
                  url: subTechnique.url
                });
              } else {
                if (isSubTechniqueExist.deletedAt) {
                  logs.push({
                    type: 'restored',
                    category: 'sub-technique',
                    code: subTechnique.id,
                    name: subTechnique.name,
                    description: subTechniqueData.description,
                    version: subTechnique.version,
                    url: subTechnique.url
                  });
                } else if (
                  isSubTechniqueExist.version !== subTechnique.version ||
                  isSubTechniqueExist.name !== subTechnique.name
                ) {
                  logs.push({
                    type: 'updated',
                    category: 'sub-technique',
                    code: subTechnique.id,
                    name: subTechnique.name,
                    description: subTechniqueData.description,
                    version: subTechnique.version,
                    url: subTechnique.url
                  });
                }
                await prisma.techniques.update({
                  where: { id: isSubTechniqueExist.id },
                  data: { ...subTechniqueData, deletedAt: null }
                });
              }
            }
          }
        }

        const processedCodes = new Set(
          tactic.techniques.map(
            (Techniques: TechniquesPython): string => Techniques.id
          )
        );
        const validCodes: string[] = tactic.technique_codes.filter(
          (code: string): boolean => processedCodes.has(code)
        );

        await prisma.tactics.update({
          where: { code: tactic.id },
          data: {
            techniques: {
              set: validCodes.map((code: string): { code: string } => ({
                code
              }))
            }
          }
        });
      }

      const listDeletedTactics = await prisma.tactics.findMany({
        select: { id: true, code: true, name: true },
        where: { NOT: { code: { in: tacticIDs } }, deletedAt: null }
      });

      for (const tactic of listDeletedTactics) {
        await prisma.tactics.update({
          where: { id: tactic.id },
          data: {
            deletedAt: new Date(),
            techniques: { set: [] }
          }
        });
        logs.push({
          type: 'deleted',
          category: 'tactic',
          code: tactic.code,
          name: tactic.name
        });
      }

      const listDeletedTechniques = await prisma.techniques.findMany({
        select: { id: true, code: true, name: true, parentTechniqueId: true },
        where: { NOT: { code: { in: techniqueIDs } }, deletedAt: null }
      });

      const deletedParentIds = new Set(
        listDeletedTechniques
          .filter((technique): boolean => !technique.parentTechniqueId)
          .map((technique): string => technique.id)
      );

      const orphanedSubTechniques = await prisma.techniques.findMany({
        select: { id: true, code: true, name: true, parentTechniqueId: true },
        where: {
          parentTechniqueId: { in: [...deletedParentIds] },
          deletedAt: null,
          NOT: {
            code: {
              in: [
                ...listDeletedTechniques.map(
                  (technique): string => technique.code
                ),
                ...techniqueIDs
              ]
            }
          }
        }
      });

      const allToDelete = [...listDeletedTechniques, ...orphanedSubTechniques];
      for (const technique of allToDelete) {
        await prisma.techniques.update({
          where: { id: technique.id },
          data: {
            deletedAt: new Date(),
            tactics: { set: [] }
          }
        });
        logs.push({
          type: 'deleted',
          category: technique.parentTechniqueId ? 'sub-technique' : 'technique',
          code: technique.code,
          name: technique.name
        });
      }

      return res.status(200).json({
        isSuccess: true,
        message:
          'MITRE ATT&CK tactics and techniques have been synced to the latest version.',
        data: logs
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
