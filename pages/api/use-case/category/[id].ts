import { ETemplateError } from '@/enums/template-error-enum';
import { IUseCaseCategoryAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaUseCaseCategory } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IUseCaseCategoryAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'PATCH') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'GET') {
      const useCaseCategory = await prisma.useCaseCategories.findFirst({
        select: {
          id: true,
          identifier: true,
          name: true,
          description: true,
          sortOrder: true
        },
        where: { id: id, deletedAt: null }
      });
      if (!useCaseCategory) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case category not found.'
        });
      }

      return res.status(200).json({
        isSuccess: true,
        message: 'Use case category found.',
        data: [useCaseCategory]
      });
    } else if (req.method === 'PUT') {
      const { identifier, name, description } = req.body;

      try {
        await schemaUseCaseCategory.validateAsync(
          { identifier: identifier, name: name, description: description },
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

      await prisma.useCaseCategories.update({
        data: {
          identifier: identifier.toUpperCase(),
          name: name,
          description: description
        },
        where: { id: id }
      });

      return res.status(200).json({
        isSuccess: true,
        message: 'Use case category has been updated.'
      });
    } else if (req.method === 'PATCH') {
      const useCaseCategory = await prisma.useCaseCategories.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!useCaseCategory) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case category not found.'
        });
      }

      await prisma.useCaseCategories.update({
        data: { deletedAt: useCaseCategory.deletedAt ? null : new Date() },
        where: { id: useCaseCategory.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Use case category status has been updated.'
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
