import { ETemplateError } from '@/enums/template-error-enum';
import { ISession, IUseCase } from '@/interfaces/core';
import { IUseCaseAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import prisma from '@/utils/prisma';
import { schemaUseCase } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IUseCaseAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const session: ISession = getSession(req);

    if (req.method === 'GET') {
      const { fetchAll } = req.query;
      const fetchAllBool: boolean = fetchAll === 'true';
      const [useCases, aggregateUseCases] = await Promise.all([
        prisma.useCases.findMany({
          select: {
            id: true,
            name: true,
            description: true,
            classification: true,
            severity: true,
            riskScore: true,
            useCaseCategories: {
              select: {
                id: true,
                identifier: true,
                name: true
              },
              where: { deletedAt: null },
              orderBy: { sortOrder: 'asc' }
            },
            techniques: {
              select: {
                id: true,
                code: true,
                name: true,
                url: true,
                tactics: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    url: true,
                    sortOrder: true
                  },
                  where: { deletedAt: null }
                }
              },
              where: { deletedAt: null },
              orderBy: { name: 'asc' }
            },
            rules: {
              select: {
                id: true,
                tool: {
                  select: {
                    id: true,
                    code: true,
                    name: true
                  }
                },
                detailRules: {
                  select: {
                    id: true,
                    customer: {
                      select: {
                        id: true,
                        code: true,
                        name: true,
                        isDataRBAC: true
                      }
                    }
                  },
                  where: { deletedAt: null }
                }
              },
              where: { deletedAt: null }
            },
            createdBy: {
              select: {
                id: true,
                name: true
              }
            },
            lastUpdatedBy: {
              select: {
                id: true,
                name: true
              }
            },
            ...(fetchAllBool && {
              createdAt: true,
              updatedAt: true,
              deletedAt: true
            })
          },
          where: { ...(!fetchAllBool && { deletedAt: null }) },
          orderBy: { name: 'asc' }
        }),
        prisma.useCases.findMany({
          select: {
            classification: true
          },
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' }
        })
      ]);

      const uniqueClassifications: string[] = [
        ...new Set(
          aggregateUseCases
            .map(
              (useCase: IUseCase): string | null | undefined =>
                useCase.classification
            )
            .filter(
              (value: string | null | undefined): value is string =>
                value != null
            )
        )
      ];

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${useCases.length} use case(s).`,
        data: useCases,
        classifications: uniqueClassifications
      });
    } else if (req.method === 'POST') {
      const {
        name,
        description,
        classification,
        severity,
        riskScore,
        useCaseCategoryIds,
        techniqueIds
      } = req.body;

      try {
        await schemaUseCase.validateAsync({
          name: name,
          description: description,
          classification: classification,
          severity: severity,
          riskScore: parseInt(riskScore)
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

      const createdUseCase: { id: string } = await prisma.useCases.create({
        data: {
          name: name,
          description: description,
          classification: classification,
          severity: severity,
          riskScore: parseInt(riskScore),
          useCaseCategories: {
            connect: useCaseCategoryIds.map((id: string) => ({ id }))
          },
          techniques: {
            connect: techniqueIds.map((id: string) => ({ id }))
          },
          createdBy: {
            connect: {
              id: session.id!
            }
          },
          lastUpdatedBy: {
            connect: {
              id: session.id!
            }
          }
        },
        select: {
          id: true
        }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Use case has been added.`,
        data: [createdUseCase]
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
