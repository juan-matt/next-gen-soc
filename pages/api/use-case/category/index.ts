import { ETemplateError } from '@/enums/template-error-enum';
import { IUseCaseCategoryAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaUseCaseCategory } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IUseCaseCategoryAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { fetchAll } = req.query;
      const useCaseCategories = await prisma.useCaseCategories.findMany({
        select: {
          id: true,
          identifier: true,
          name: true,
          ...(fetchAll && {
            description: true,
            sortOrder: true,
            createdAt: true,
            updatedAt: true,
            deletedAt: true
          })
        },
        ...(!fetchAll && { where: { deletedAt: null } }),
        orderBy: { sortOrder: 'asc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${useCaseCategories.length} use case ${useCaseCategories.length === 1 ? 'category' : 'categories'}.`,
        data: useCaseCategories
      });
    } else if (req.method === 'POST') {
      const { identifier, name, description } = req.body;

      try {
        await schemaUseCaseCategory.validateAsync({
          identifier: identifier,
          name: name,
          description: description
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

      const totalUseCaseCategories: number =
        await prisma.useCaseCategories.count();
      await prisma.useCaseCategories.create({
        data: {
          identifier: identifier.toUpperCase(),
          name: name,
          description: description,
          sortOrder: totalUseCaseCategories + 1
        }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Use case category has been added.'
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
