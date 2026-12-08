import { mailRecipients } from '%/utils/mail/email-settings';
import { executeUDMQuery } from '%/utils/chronicle';
import { convertFullDateTime, getCurrentTimezone } from '%/utils/datetime';
import {
  addCommentToTicket,
  createTicket,
  transitionTicket
} from '%/utils/jira';
import { sendLogAbsence } from '%/utils/mail/log-absence';
import prisma from '%/utils/prisma';
import cron from 'node-cron';

const checkLogAbsence = async (): Promise<void> => {
  const currentTime = new Date();

  const assets = await prisma.assets.findMany({
    select: {
      id: true,
      hostname: true,
      ipAddress: true,
      logType: true,
      query: true,
      threshold: true,
      customerId: true,
      isSnoozed: true,
      customer: {
        select: {
          name: true,
          isMonitored: true,
          isDataRBAC: true,
          jiraProject: true,
          jiraOrganizationId: true,
          jiraPlatformIssueId: true
        }
      },
      logAbsenceExecutions: {
        select: {
          endTime: true
        },
        orderBy: {
          endTime: 'desc'
        },
        take: 1
      }
    },
    where: {
      isMonitored: true,
      deletedAt: null,
      customer: {
        deletedAt: null,
        isMonitored: true,
        chronicle: {
          deletedAt: null
        }
      }
    }
  });

  let executedAsset = 0;
  for (const asset of assets) {
    const currentHour = getCurrentTimezone().getUTCHours();
    if (asset.isSnoozed && currentHour !== 8) {
      console.log(
        `[LOGABSENCE] Info - Snoozing log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}' for customer '${asset.customer.name}'.`
      );
      continue;
    }

    console.log(
      `[LOGABSENCE] Info - Checking log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}' for customer '${asset.customer.name}'.`
    );

    const lastExecution = asset.logAbsenceExecutions[0] ?? null;
    const thresholdMs = (asset.threshold ?? 1) * 60 * 60 * 1000;
    const diffThresholdMs = 30 * 60 * 1000;

    const startTime = new Date(
      lastExecution?.endTime.getTime() ?? currentTime.getTime() - thresholdMs
    );
    const endTime = new Date(startTime.getTime() + thresholdMs);
    if (endTime.getTime() - diffThresholdMs > currentTime.getTime()) {
      continue;
    } else if (endTime.getTime() - diffThresholdMs < currentTime.getTime()) {
      endTime.setTime(currentTime.getTime());
    }

    const baseQuery = asset.query
      ? `metadata.log_type = "${asset.logType}" AND ${asset.query}`
      : `metadata.log_type = "${asset.logType}"`;
    const fullQuery = asset.customer.isDataRBAC
      ? `metadata.base_labels.namespaces = "${asset.customer.name}" AND ${baseQuery}`
      : baseQuery;

    try {
      const chronicle = await prisma.chronicles.findFirst({
        select: {
          id: true,
          name: true,
          gCustomerId: true,
          gcpProjectNumber: true,
          region: true,
          serviceAccount: true
        },
        where: { customerId: asset.customerId, deletedAt: null }
      });
      if (!chronicle) {
        console.log(
          `[LOGABSENCE] Info - Chronicle details not found for customer '${asset.customer.name}'. Skipping asset check for asset '${asset.id}'.`
        );
        continue;
      }
      const to = (await mailRecipients()).to;
      const cc = (await mailRecipients()).ccLogAbsence;
      const udmResult = await executeUDMQuery(
        chronicle,
        fullQuery,
        startTime,
        endTime
      );

      if (udmResult.status === 'error') {
        console.error(
          `[LOGABSENCE] Chronicle error - Failed to check log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}' for customer '${asset.customer.name}': ${udmResult.error}`
        );
        await prisma.logAbsenceExecutions.create({
          data: {
            assetId: asset.id,
            query: fullQuery,
            startTime: startTime,
            endTime: endTime,
            eventCount: -1,
            errorMessage: udmResult.error
          }
        });
        await sendLogAbsence({
          alertId: udmResult.error,
          assetId: asset.id,
          customerName: asset.customer?.name,
          hostname: asset.hostname ?? null,
          ipAddress: asset.ipAddress ?? null,
          logType: asset.logType ?? undefined,
          fullQuery: fullQuery,
          threshold: asset.threshold ?? undefined,
          status: 'open',
          startTime: startTime,
          endTime: currentTime,
          to: to,
          cc: cc
        });
        executedAsset++;
        continue;
      }

      const udmEvents = udmResult.events;

      const logAbsenceAlert = await prisma.logAbsenceAlerts.findFirst({
        select: {
          id: true,
          status: true,
          startTime: true,
          originalThreshold: true,
          jiraTicketKey: true
        },
        where: { assetId: asset.id, status: 'open' }
      });

      if (udmEvents.length === 0 && !logAbsenceAlert) {
        let jiraTicketKey: string | null = null;

        const summary = `Log Absence - ${asset.logType ?? 'UNKNOWN'} - ${asset.hostname ?? asset.ipAddress ?? asset.id}`;
        const description = `Customer : ${asset.customer?.name ?? '-'}
Hostname : ${asset.hostname ?? '-'}
IP Address : ${asset.ipAddress ?? '-'}
Log Type : ${asset.logType ?? '-'}
Query : ${fullQuery}
Threshold : ${asset.threshold ?? '-'} hour${(asset.threshold ?? 1) > 1 ? 's' : ''}
Start Time : ${convertFullDateTime(startTime)}`;
        jiraTicketKey = await createTicket(
          asset.customer.jiraProject!,
          asset.customer.jiraPlatformIssueId!,
          asset.customer.jiraOrganizationId!,
          summary,
          description
        );
        if (jiraTicketKey) {
          await transitionTicket(jiraTicketKey, 'ANALYST ON CHECK');
          await transitionTicket(jiraTicketKey, 'ENGINEER ON CHECK');
          await addCommentToTicket(
            jiraTicketKey,
            `Log absence detected with the following details:
Query : ${fullQuery}
Period : ${convertFullDateTime(startTime)} to ${convertFullDateTime(endTime)}
Total Events : ${udmEvents.length} event${udmEvents.length > 1 ? 's' : ''}`
          );
        }

        const createdLogAbsenceAlert = await prisma.logAbsenceAlerts.create({
          data: {
            status: 'open',
            startTime: startTime,
            originalThreshold: asset.threshold,
            assetId: asset.id,
            ...(jiraTicketKey && { jiraTicketKey: jiraTicketKey })
          },
          select: {
            id: true
          }
        });
        if ((asset.threshold ?? 0) > 1) {
          await prisma.assets.update({
            data: { threshold: 1 },
            where: { id: asset.id }
          });
          console.log(
            `[LOGABSENCE] Info - Threshold for asset '${asset.id}' will be updated to 1h.`
          );
        }

        await sendLogAbsence({
          alertId: createdLogAbsenceAlert.id,
          assetId: asset.id,
          ticketKey: jiraTicketKey ?? null,
          customerName: asset.customer?.name,
          hostname: asset.hostname ?? null,
          ipAddress: asset.ipAddress ?? null,
          logType: asset.logType ?? undefined,
          fullQuery: fullQuery,
          threshold: asset.threshold ?? undefined,
          status: 'open',
          startTime: startTime,
          endTime: currentTime,
          to: to,
          cc: cc
        });
        console.log(
          `[LOGABSENCE] Info - Log absence alert ticket created '${jiraTicketKey ?? '-'}' and notification email sent for log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}'.`
        );
      } else if (udmEvents.length === 0 && logAbsenceAlert) {
        if (logAbsenceAlert.jiraTicketKey) {
          await addCommentToTicket(
            logAbsenceAlert.jiraTicketKey,
            `Log absence is still ongoing with the following details:
Query : ${fullQuery}
Period : ${convertFullDateTime(startTime)} to ${convertFullDateTime(endTime)}
Total Events : ${udmEvents.length} event${udmEvents.length > 1 ? 's' : ''}`
          );
        }

        await sendLogAbsence({
          alertId: logAbsenceAlert.id,
          assetId: asset.id,
          ticketKey: logAbsenceAlert.jiraTicketKey ?? null,
          customerName: asset.customer?.name,
          hostname: asset.hostname ?? null,
          ipAddress: asset.ipAddress ?? null,
          logType: asset.logType ?? undefined,
          fullQuery: fullQuery,
          threshold: asset.threshold ?? undefined,
          status: 'open',
          startTime: logAbsenceAlert.startTime,
          endTime: currentTime,
          to: to,
          cc: cc
        });
        console.log(
          `[LOGABSENCE] Info - Log absence alert notification email re-sent for log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}'.`
        );
      } else if (udmEvents.length > 0 && logAbsenceAlert) {
        if (logAbsenceAlert.jiraTicketKey) {
          await transitionTicket(logAbsenceAlert.jiraTicketKey, 'CLOSE ISSUE');
          await addCommentToTicket(
            logAbsenceAlert.jiraTicketKey,
            `Log absence resolved with the following details:
Query : ${fullQuery}
Period : ${convertFullDateTime(startTime)} to ${convertFullDateTime(endTime)}
Total Events : ${udmEvents.length} event${udmEvents.length > 1 ? 's' : ''}`
          );
        }

        await prisma.logAbsenceAlerts.update({
          data: {
            status: 'closed',
            endTime: currentTime
          },
          where: { id: logAbsenceAlert.id }
        });

        if (logAbsenceAlert.originalThreshold) {
          await prisma.assets.update({
            data: {
              threshold: logAbsenceAlert.originalThreshold,
              isSnoozed: false
            },
            where: { id: asset.id }
          });
          console.log(
            `[LOGABSENCE] Info - Threshold for asset '${asset.id}' restored to '${logAbsenceAlert.originalThreshold}h' and unsnoozed.`
          );
        }

        await sendLogAbsence({
          alertId: logAbsenceAlert.id,
          assetId: asset.id,
          ticketKey: logAbsenceAlert.jiraTicketKey ?? null,
          customerName: asset.customer?.name,
          hostname: asset.hostname ?? null,
          ipAddress: asset.ipAddress ?? null,
          logType: asset.logType ?? undefined,
          fullQuery: fullQuery,
          threshold: asset.threshold ?? undefined,
          status: 'closed',
          startTime: startTime,
          endTime: currentTime,
          to: to,
          cc: cc
        });
        console.log(
          `[LOGABSENCE] Info - Log absence alert ticket closed '${logAbsenceAlert.jiraTicketKey ?? '-'}' and notification email sent for log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}'.`
        );
      } else {
        console.log(
          `[LOGABSENCE] Info - Log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}' for customer '${asset.customer.name}' is healthy ('${udmEvents.length}' event${udmEvents.length > 1 ? 's' : ''} found).`
        );
      }

      await prisma.logAbsenceExecutions.create({
        data: {
          assetId: asset.id,
          query: fullQuery,
          startTime: startTime,
          endTime: endTime,
          eventCount: udmEvents.length
        }
      });
      executedAsset++;
    } catch (error) {
      await prisma.logAbsenceExecutions.create({
        data: {
          assetId: asset.id,
          query: fullQuery,
          startTime: startTime,
          endTime: endTime,
          eventCount: 0,
          errorMessage: String(error)
        }
      });
      console.error(
        `[LOGABSENCE] Unexpected error - Failed to check log type '${asset.logType ?? 'UNKNOWN'}' on asset '${asset.hostname ?? asset.ipAddress ?? asset.id ?? '-'}' for customer '${asset.customer.name}'.`,
        error
      );
    }
  }
  console.log(
    `[LOGABSENCE] Success - '${executedAsset}' of '${assets.length}' asset(s) checked.`
  );
};

export const runCheckLogAbsence = (): void => {
  cron.schedule(
    '0 * * * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting log absence check...');
      try {
        await checkLogAbsence();
      } catch (error) {
        console.error('[LOGABSENCE] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log('[CRON] Log absence check scheduled - runs every hour.');
};
