import { ETemplateError } from '@/enums/template-error-enum';
import { IToolAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaTool } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IToolAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'PATCH') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'GET') {
      const tool = await prisma.tools.findFirst({
        select: {
          id: true,
          code: true,
          name: true
        },
        where: { id: id, deletedAt: null }
      });
      if (!tool) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Tool not found.'
        });
      }

      return res.status(200).json({
        isSuccess: true,
        message: 'Tool found.',
        data: [tool]
      });
    } else if (req.method === 'PUT') {
      const { code, name } = req.body;

      try {
        await schemaTool.validateAsync(
          { code: code, name: name },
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

      await prisma.tools.update({
        data: {
          code: code.toUpperCase(),
          name: name
        },
        where: { id: id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Tool has been updated.'
      });
    } else if (req.method === 'PATCH') {
      const tool = await prisma.tools.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!tool) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Tool not found.'
        });
      }

      await prisma.tools.update({
        data: { deletedAt: tool.deletedAt ? null : new Date() },
        where: { id: tool.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Tool status has been updated.`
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
