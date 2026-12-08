import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { IDetailRuleAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import { findActiveBypassPassword } from '@/utils/bypass';
import { triggerRuleDeploy } from '@/utils/deploy';
import prisma from '@/utils/prisma';
import { schemaDetailRule } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IDetailRuleAPI>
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
      const { detection, jiraTicketKey } = req.body;

      try {
        await schemaDetailRule.validateAsync(
          { detection: detection, jiraTicketKey: jiraTicketKey },
          { context: { id: id, userId: session.id } }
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

      await prisma.detailRules.update({
        data: {
          detectionDraft: detection,
          isPendingDeployment: true,
          jiraTicketKey: jiraTicketKey,
          lastUpdatedById: session.id!
        },
        where: { id: id }
      });

      const bypass = jiraTicketKey
        ? await findActiveBypassPassword(jiraTicketKey, session.id!)
        : null;
      if (bypass) {
        const { isSuccess: deploySuccess, message: deployMessage } =
          await triggerRuleDeploy(id, session.id!);
        return res.status(200).json({
          isSuccess: true,
          message: deploySuccess
            ? 'Use case customer rule has been saved and deployed automatically using a bypass passphrase.'
            : `Use case customer rule has been saved as draft, but automatic bypass deployment failed: ${deployMessage ?? 'unknown error'}.`
        });
      }

      return res.status(200).json({
        isSuccess: true,
        message: `Use case customer rule has been saved as draft.`
      });
    } else if (req.method === 'PATCH') {
      const rule = await prisma.detailRules.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!rule) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case customer rule not found.'
        });
      }

      await prisma.detailRules.update({
        data: {
          deletedAt: rule.deletedAt ? null : new Date(),
          lastUpdatedById: session.id!
        },
        where: { id: rule.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Use case customer rule status has been updated.`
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
