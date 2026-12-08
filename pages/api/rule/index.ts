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
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const session: ISession = getSession(req);

    if (req.method === 'POST') {
      const { detection, useCaseId, toolId } = req.body;

      try {
        await schemaRule.validateAsync(
          { detection: detection },
          { context: { useCaseId: useCaseId ?? '', toolId: toolId ?? '' } }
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

      await prisma.rules.create({
        data: {
          detection: detection,
          useCaseId: useCaseId,
          toolId: toolId,
          createdById: session.id!,
          lastUpdatedById: session.id!
        }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Use case default rule has been added.'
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
