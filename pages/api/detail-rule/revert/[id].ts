import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { IDetailRuleAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IDetailRuleAPI>
): Promise<void> {
  if (req.method !== 'PUT') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    const session: ISession = getSession(req);

    if (req.method === 'PUT') {
      const rule = await prisma.detailRules.findFirst({
        select: {
          id: true,
          detectionDraft: true,
          isPendingDeployment: true
        },
        where: { id: id, deletedAt: null }
      });
      if (!rule) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case customer rule not found.'
        });
      } else if (!rule.isPendingDeployment || !rule.detectionDraft) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Use case customer rule has nothing to revert.'
        });
      }

      await prisma.detailRules.update({
        data: {
          detectionDraft: null,
          isPendingDeployment: false,
          jiraTicketKey: null,
          lastUpdatedById: session.id!
        },
        where: { id: rule.id }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Use case customer rule has been reverted.`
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
