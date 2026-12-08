import { ETemplateError } from '@/enums/template-error-enum';
import { IToolAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaTool } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IToolAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { fetchAll } = req.query;
      const tools = await prisma.tools.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          ...(fetchAll && {
            createdAt: true,
            updatedAt: true,
            deletedAt: true
          })
        },
        ...(!fetchAll && { where: { deletedAt: null } }),
        orderBy: { createdAt: 'asc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${tools.length} tool(s).`,
        data: tools
      });
    } else if (req.method === 'POST') {
      const { code, name } = req.body;

      try {
        await schemaTool.validateAsync({ code: code, name: name });
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      await prisma.tools.create({
        data: {
          code: code.toUpperCase(),
          name: name
        }
      });

      return res.status(200).json({
        isSuccess: true,
        message: 'Tool has been added.'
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
