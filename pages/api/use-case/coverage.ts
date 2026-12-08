import { ETemplateError } from '@/enums/template-error-enum';
import { IUseCase } from '@/interfaces/core';
import { IUseCaseCoverageAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IUseCaseCoverageAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      let { customerId, toolId } = req.query;
      if (Array.isArray(toolId)) toolId = toolId[0];
      if (Array.isArray(customerId)) customerId = customerId[0];

      const [tactics, useCaseCategories, techniqueWithLogTypes] =
        await Promise.all([
          prisma.tactics.findMany({
            select: {
              id: true,
              code: true,
              name: true,
              url: true,
              techniques: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  url: true,
                  useCases: {
                    select: {
                      id: true,
                      name: true
                    },
                    where: {
                      deletedAt: null,
                      ...(toolId !== undefined && {
                        rules: {
                          some: {
                            toolId: toolId,
                            deletedAt: null,
                            ...(customerId !== undefined && {
                              detailRules: {
                                some: {
                                  customerId: customerId,
                                  deletedAt: null
                                }
                              }
                            })
                          }
                        }
                      })
                    }
                  },
                  subTechniques: {
                    select: {
                      id: true,
                      code: true,
                      name: true,
                      url: true,
                      useCases: {
                        select: {
                          id: true,
                          name: true
                        },
                        where: {
                          deletedAt: null,
                          ...(toolId !== undefined && {
                            rules: {
                              some: {
                                toolId: toolId,
                                deletedAt: null,
                                ...(customerId !== undefined && {
                                  detailRules: {
                                    some: {
                                      customerId: customerId,
                                      deletedAt: null
                                    }
                                  }
                                })
                              }
                            }
                          })
                        }
                      }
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
          }),
          prisma.useCaseCategories.findMany({
            select: {
              id: true,
              identifier: true,
              name: true,
              useCases: {
                select: {
                  id: true,
                  name: true
                },
                where: {
                  deletedAt: null,
                  ...(toolId !== undefined && {
                    rules: {
                      some: {
                        toolId: toolId,
                        deletedAt: null,
                        ...(customerId !== undefined && {
                          detailRules: {
                            some: {
                              customerId: customerId,
                              deletedAt: null
                            }
                          }
                        })
                      }
                    }
                  })
                }
              }
            },
            where: { deletedAt: null },
            orderBy: { sortOrder: 'asc' }
          }),
          prisma.techniques.findMany({
            select: { code: true },
            where: {
              deletedAt: null,
              dataSourceTechniques: {
                some: {
                  isEdit: true,
                  deletedAt: null,
                  dataSource: {
                    deletedAt: null,
                    dataSourceLogTypes: {
                      some: { isEdit: true, deletedAt: null }
                    }
                  }
                }
              }
            }
          })
        ]);
      const logTypeTechniqueCodes: Set<string> = new Set(
        techniqueWithLogTypes.map(
          (technique: { code: string }): string => technique.code
        )
      );

      const tacticsWithCoverage = tactics.map((tactic) => {
        const allUseCases: IUseCase[] = [];

        tactic.techniques.forEach((technique): void => {
          if (technique.useCases) {
            allUseCases.push(...technique.useCases);
          }
          technique.subTechniques.forEach((subTechnique): void => {
            if (subTechnique.useCases) {
              allUseCases.push(...subTechnique.useCases);
            }
          });
        });

        const uniqueUseCasesMap = new Map();
        allUseCases.forEach((useCase: IUseCase): void => {
          if (!uniqueUseCasesMap.has(useCase.id)) {
            uniqueUseCasesMap.set(useCase.id, useCase);
          }
        });

        return {
          ...tactic,
          techniques: tactic.techniques.map((technique) => ({
            ...technique,
            hasLogTypes: logTypeTechniqueCodes.has(technique.code),
            subTechniques: technique.subTechniques.map((subTechnique) => ({
              ...subTechnique,
              hasLogTypes: logTypeTechniqueCodes.has(subTechnique.code)
            }))
          })),
          coverage: {
            count: uniqueUseCasesMap.size,
            useCases: Array.from(uniqueUseCasesMap.values())
          }
        };
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found coverage for ${tacticsWithCoverage.length} tactic(s).`,
        data: {
          tactics: tacticsWithCoverage,
          useCaseCategories: useCaseCategories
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