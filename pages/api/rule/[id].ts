import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { IRuleAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import prisma from '@/utils/prisma';
import { schemaRule } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IRuleAPI>
): Promise<void> {
  if (req.method !== 'PUT' && req.method !== 'PATCH') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    const session: ISession = getSession(req);

    if (req.method === 'PUT') {
      const { detection } = req.body;

      try {
        await schemaRule.validateAsync(
          { detection: detection },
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

      await prisma.rules.update({
        data: {
          detection: detection,
          lastUpdatedById: session.id!
        },
        where: { id: id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Use case default rule has been updated.'
      });
    } else if (req.method === 'PATCH') {
      const rule = await prisma.rules.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!rule) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case default rule not found.'
        });
      }

      await prisma.rules.update({
        data: {
          deletedAt: rule.deletedAt ? null : new Date(),
          lastUpdatedById: session.id!
        },
        where: { id: rule.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Use case default rule status has been updated.`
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
