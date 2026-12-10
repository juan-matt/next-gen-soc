import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { IDetailRuleAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import { triggerRuleDeploy } from '@/utils/deploy';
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
  // Google SecOps is read-only for AgenticSOC (see utils/axios): say so plainly.
  if (process.env.CHRONICLE_ALLOW_WRITES !== 'true') {
    return res.status(403).json({
      isSuccess: false,
      message:
        'Google SecOps is read-only for AgenticSOC: deploying rules and changing live / alerting are turned off. Make the change in Google SecOps itself, then sync.'
    });
  }

  try {
    const session: ISession = getSession(req);

    if (req.method === 'PUT') {
      const rule = await prisma.detailRules.findFirst({
        select: {
          id: true,
          isPendingDeployment: true,
          jiraTicketKey: true
        },
        where: { id: id, deletedAt: null }
      });
      if (!rule) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case customer rule not found.'
        });
      } else if (!rule.isPendingDeployment || !rule.jiraTicketKey) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Use case customer rule has nothing to deploy.'
        });
      }

      const { isSuccess, message } = await triggerRuleDeploy(
        rule.id,
        session.id
      );

      return res.status(200).json({
        isSuccess: isSuccess,
        message: isSuccess
          ? 'Use case customer rule has been deployed.'
          : (message ??
            'Use case customer rule deployment failed, check jira ticket status or chronicle configuration.')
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
