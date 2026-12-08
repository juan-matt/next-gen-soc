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
  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'PATCH') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    const session: ISession = getSession(req);

    if (req.method === 'GET') {
      const [useCase, aggregateUseCases] = await Promise.all([
        prisma.useCases.findFirst({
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
                  where: { deletedAt: null },
                  orderBy: { sortOrder: 'asc' }
                }
              },
              where: { deletedAt: null },
              orderBy: { code: 'asc' }
            },
            rules: {
              select: {
                id: true,
                detection: true,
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
                    detection: true,
                    detectionDraft: true,
                    isPendingDeployment: true,
                    jiraTicketKey: true,
                    chronicleResourceName: true,
                    chronicleLiveStatus: true,
                    chronicleAlerting: true,
                    chronicleArchive: true,
                    customer: {
                      select: {
                        id: true,
                        code: true,
                        name: true,
                        isDataRBAC: true
                      }
                    },
                    deletedAt: true
                  },
                  orderBy: [
                    { deletedAt: { sort: 'asc', nulls: 'first' } },
                    { createdAt: 'asc' }
                  ]
                },
                deletedAt: true
              }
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
            createdAt: true,
            updatedAt: true,
            deletedAt: true
          },
          where: { id: id, deletedAt: null }
        }),
        prisma.useCases.findMany({
          select: {
            classification: true
          },
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' }
        })
      ]);
      if (!useCase) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case not found.'
        });
      }

      const uniqueClassifications: string[] = [
        ...new Set(
          aggregateUseCases
            .map(
              (aggregateUseCase: IUseCase): string | null | undefined =>
                aggregateUseCase.classification
            )
            .filter(
              (value: string | null | undefined): value is string =>
                value != null
            )
        )
      ];

      return res.status(200).json({
        isSuccess: true,
        message: 'Use case found.',
        data: [useCase],
        classifications: uniqueClassifications
      });
    } else if (req.method === 'PUT') {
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
        await schemaUseCase.validateAsync(
          {
            name: name,
            description: description,
            classification: classification,
            severity: severity,
            riskScore: parseInt(riskScore)
          },
          { context: { id: id } }
        );
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      await prisma.useCases.update({
        data: {
          name: name,
          description: description,
          classification: classification,
          severity: severity,
          riskScore: parseInt(riskScore),
          useCaseCategories: {
            set: useCaseCategoryIds.map((id: string) => ({ id }))
          },
          techniques: {
            set: techniqueIds.map((id: string) => ({ id }))
          },
          lastUpdatedBy: {
            connect: {
              id: session.id!
            }
          }
        },
        where: { id: id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Use case has been updated.`
      });
    } else if (req.method === 'PATCH') {
      const useCase = await prisma.useCases.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!useCase) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case not found.'
        });
      }

      await prisma.useCases.update({
        data: {
          deletedAt: useCase.deletedAt ? null : new Date(),
          lastUpdatedBy: {
            connect: {
              id: session.id!
            }
          }
        },
        where: { id: useCase.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Use case status has been updated.`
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
