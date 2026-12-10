import { IChronicle } from '%/interfaces/core';
import { findActiveBypassPassword, getUtcNow } from '%/utils/bypass';
import { deployRule, enableRuleDeployment } from '%/utils/chronicle';
import { getTicketDetail, transitionTicket } from '%/utils/jira';
import prisma from '%/utils/prisma';
import cron from 'node-cron';

const CHECK_TRANSITION = 'READY FOR DEPLOYMENT';
const NEXT_TRANSITION = 'DEPLOYED';

export const deployPendingRules = async (
  id?: string,
  userId?: string
): Promise<boolean> => {
  const activeBypassPassphrases = id
    ? []
    : (
        await prisma.bypassPassword.findMany({
          where: {
            isEnable: true,
            expiredDate: { gt: getUtcNow() },
            deletedAt: null
          },
          select: { passPhrase: true }
        })
      ).map((bypass): string => bypass.passPhrase);

  const detailRules = await prisma.detailRules.findMany({
    select: {
      id: true,
      detectionDraft: true,
      jiraTicketKey: true,
      chronicleResourceName: true,
      customer: {
        select: {
          name: true,
          chronicle: {
            select: {
              name: true,
              gCustomerId: true,
              gcpProjectNumber: true,
              region: true,
              serviceAccount: true
            }
          }
        }
      },
      rule: {
        select: {
          tool: {
            select: {
              name: true
            }
          },
          useCase: {
            select: {
              name: true
            }
          }
        }
      }
    },
    where: {
      ...(id && { id: id }),
      isPendingDeployment: true,
      customer: { deletedAt: null },
      jiraTicketKey: {
        not: null,
        ...(activeBypassPassphrases.length > 0 && {
          notIn: activeBypassPassphrases
        })
      },
      deletedAt: null
    }
  });

  if (detailRules.length === 0) {
    console.log('[DE] Success - No pending use case customer rule to deploy.');
    return true;
  }
  console.log(
    `[DE] Info - Fetched '${detailRules.length}' pending use case customer rule(s).`
  );

  let deployedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const detailRule of detailRules) {
    const useCaseName = detailRule.rule?.useCase?.name ?? '-';
    const customerName = detailRule.customer?.name ?? '-';
    const jiraTicketKey = detailRule.jiraTicketKey!;

    console.log(
      `[DE] Info - Checking use case customer rule '${useCaseName}' for customer '${customerName}' with ticket '${jiraTicketKey}'.`
    );

    try {
      const bypass = userId
        ? await findActiveBypassPassword(jiraTicketKey, userId)
        : null;

      let isNeedDeploy = !!bypass;
      if (!bypass) {
        const ticketDetail = await getTicketDetail(jiraTicketKey);
        isNeedDeploy =
          !!ticketDetail.jiraStatus &&
          ticketDetail.jiraStatus.trim().toUpperCase() ===
            CHECK_TRANSITION.toUpperCase();
      }
      if (!isNeedDeploy) {
        console.log(
          `[DE] Info - Use case customer rule is not ready to deploy. Skipping use case customer rule check.`
        );
        skippedCount++;
        continue;
      } else if (!detailRule.customer?.chronicle) {
        console.log(
          `[DE] Info - Chronicle details not found for customer '${customerName}'. Skipping use case customer rule check.`
        );
        skippedCount++;
        continue;
      }

      if (!detailRule.detectionDraft) {
        console.error(
          `[DE] Validation error - Detection draft is missing for use case customer rule. Skipping  use case customer rule check.`
        );
        failedCount++;
        continue;
      }

      const ruleName = await deployRule(
        detailRule.customer.chronicle as IChronicle,
        detailRule.detectionDraft
      );
      if (!ruleName) {
        console.error(
          `[DE] Validation error - Use case customer rule not found in the Google SecOps.`
        );
        failedCount++;
        continue;
      }

      const isRuleEnabled = await enableRuleDeployment(
        detailRule.customer.chronicle as IChronicle,
        ruleName
      );
      if (!isRuleEnabled) {
        console.error(
          `[DE] Warning - Failed to enable live status and alerting for use case customer rule '${useCaseName}'.`
        );
      }

      await prisma.detailRules.update({
        data: {
          detection: detailRule.detectionDraft,
          detectionDraft: null,
          isPendingDeployment: false,
          jiraTicketKey: null,
          chronicleResourceName: ruleName,
          chronicleLiveStatus: isRuleEnabled,
          chronicleAlerting: isRuleEnabled,
          chronicleArchive: false,
          lastUpdatedById: userId
        },
        where: { id: detailRule.id }
      });
      if (!bypass) {
        await transitionTicket(jiraTicketKey, NEXT_TRANSITION);
      }

      deployedCount++;
      console.log(
        `[DE] Info - Use case customer rule deployed with resource name '${ruleName}'.`
      );
    } catch (error) {
      failedCount++;
      console.error(
        `[DE] Unexpected error - Failed to deploy use case customer rule.`,
        error
      );
    }
  }

  console.log(
    `[DE] Success - '${deployedCount}' deployed, '${skippedCount}' skipped, '${failedCount}' failed.`
  );
  return deployedCount > 0;
};

export const runDeployPendingRules = (): void => {
  cron.schedule(
    '0 0 * * 4',
    async (): Promise<void> => {
      // Switch in Use Case > Detection > Google SecOps Sync (integration_settings
      // id "deploy-schedule"). Off unless someone turned it on.
      const setting = await prisma.integrationSettings
        .findUnique({ where: { id: 'deploy-schedule' } })
        .catch(() => null);
      let enabled = false;
      try {
        enabled = JSON.parse(setting?.config ?? '{}').enabled === true;
      } catch {}
      if (!enabled) {
        console.log('[CRON] Weekly rule deployment is turned off. Skipped.');
        return;
      }
      console.log('[CRON] Starting pending rule deployment...');
      try {
        await deployPendingRules();
      } catch (error) {
        console.error('[DE] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log(
    '[CRON] Rule deployment scheduled - runs every Thursday at 00:00 WIB.'
  );
};
