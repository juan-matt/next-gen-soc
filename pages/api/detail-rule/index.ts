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
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const session: ISession = getSession(req);

    if (req.method === 'POST') {
      const {
        detection,
        jiraTicketKey,
        ruleId,
        customerId,
        useCaseId,
        toolId,
        chronicleResourceName
      } = req.body;

      try {
        await schemaDetailRule.validateAsync(
          {
            detection: detection,
            jiraTicketKey: jiraTicketKey
          },
          {
            context: {
              customerId: customerId,
              ruleId: ruleId,
              useCaseId: useCaseId,
              toolId: toolId,
              userId: session.id
            }
          }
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

      const customer: { isDataRBAC: boolean } | null =
        await prisma.customers.findUnique({
          select: { isDataRBAC: true },
          where: { id: customerId }
        });

      if (customer?.isDataRBAC) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Cannot add a detection rule for a Data RBAC customer.'
        });
      }

      let resolvedRuleId: string | undefined = ruleId;
      if (!resolvedRuleId && useCaseId && toolId) {
        const existingRule: { id: string } | null =
          await prisma.rules.findFirst({
            select: { id: true },
            where: { useCaseId: useCaseId, toolId: toolId, deletedAt: null }
          });
        if (existingRule) {
          resolvedRuleId = existingRule.id;
        } else {
          const newRule = await prisma.rules.create({
            data: {
              detection: detection,
              useCaseId,
              toolId,
              createdById: session.id!,
              lastUpdatedById: session.id!
            },
            select: { id: true }
          });
          resolvedRuleId = newRule.id;
        }
      }

      if (!resolvedRuleId) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Use case default rule is required.'
        });
      }

      const createdDetailRule = await prisma.detailRules.create({
        data: {
          detectionDraft: detection,
          isPendingDeployment: true,
          jiraTicketKey: jiraTicketKey,
          ruleId: resolvedRuleId,
          customerId: customerId,
          createdById: session.id!,
          lastUpdatedById: session.id!,
          ...(chronicleResourceName ? { chronicleResourceName } : {})
        },
        select: { id: true }
      });

      const bypass = jiraTicketKey
        ? await findActiveBypassPassword(jiraTicketKey, session.id!)
        : null;
      if (bypass) {
        const { isSuccess: deploySuccess, message: deployMessage } =
          await triggerRuleDeploy(createdDetailRule.id, session.id!);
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
