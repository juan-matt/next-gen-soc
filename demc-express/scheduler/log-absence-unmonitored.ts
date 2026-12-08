import { mailRecipients } from '%/utils/mail/email-settings';
import { getUnmonitoredLogTypes } from '%/utils/chronicle';
import { sendLogAbsenceUnmonitored } from '%/utils/mail/log-absence-unmonitored';
import prisma from '%/utils/prisma';
import cron from 'node-cron';

const checkLogAbsenceUnmonitored = async (): Promise<void> => {
  const customers = await prisma.customers.findMany({
    select: {
      id: true,
      name: true,
      isDataRBAC: true,
      chronicle: {
        select: {
          name: true,
          gCustomerId: true,
          gcpProjectNumber: true,
          region: true,
          serviceAccount: true
        }
      }
    },
    where: {
      deletedAt: null,
      isMonitored: true,
      chronicle: { deletedAt: null }
    }
  });

  let executedCount = 0;
  for (const customer of customers) {
    console.log(
      `[LOGABSENCEUNMONITORED] Info - Checking unmonitored log type for customer '${customer.name}'.`
    );

    if (!customer.chronicle) {
      console.log(
        `[LOGABSENCEUNMONITORED] Info - Chronicle details not found for customer '${customer.name}'. Skipping unmonitored log type check.`
      );
      continue;
    }

    const endTime = new Date();
    const thresholdMs = 24 * 60 * 60 * 1000;
    const startTime = new Date(endTime.getTime() - thresholdMs);

    try {
      const { fullQuery, unmonitoredLogTypes } = await getUnmonitoredLogTypes(
        customer.chronicle,
        customer,
        startTime,
        endTime
      );
      const unmonitoredLogTypeStr = unmonitoredLogTypes.join(', ');

      const to = (await mailRecipients()).to;
      const cc = (await mailRecipients()).ccLogAbsence;

      if (unmonitoredLogTypes.length === 0) {
        console.log(
          `[LOGABSENCEUNMONITORED] Info - All log types for customer '${customer.name}' are registered. No email sent.`
        );
      } else {
        await sendLogAbsenceUnmonitored({
          customerName: customer.name,
          logType: unmonitoredLogTypeStr,
          fullQuery: fullQuery,
          startTime: startTime,
          endTime: endTime,
          to: to,
          cc: cc
        });
        console.log(
          `[LOGABSENCEUNMONITORED] Info - '${unmonitoredLogTypes.length}' unmonitored log type${unmonitoredLogTypes.length > 1 ? 's' : ''} for customer '${customer.name}' found.`
        );
      }

      await prisma.logAbsenceUnmonitoredExecutions.create({
        data: {
          customerId: customer.id,
          startTime: startTime,
          endTime: endTime,
          unmonitoredLogType: unmonitoredLogTypes.length
        }
      });
      executedCount++;
    } catch (error) {
      await prisma.logAbsenceUnmonitoredExecutions.create({
        data: {
          customerId: customer.id,
          startTime: startTime,
          endTime: endTime,
          unmonitoredLogType: -1,
          errorMessage: String(error)
        }
      });
      console.error(
        `[LOGABSENCEUNMONITORED] Unexpected error - Failed to check customer '${customer.name}'.`,
        error
      );
    }
  }
  console.log(
    `[LOGABSENCEUNMONITORED] Success - '${executedCount}' of '${customers.length}' customer(s) checked.`
  );
};

export const runCheckLogAbsenceUnmonitored = (): void => {
  cron.schedule(
    '0 11 * * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting log absence unmonitored check...');
      try {
        await checkLogAbsenceUnmonitored();
      } catch (error) {
        console.error('[LOGABSENCEUNMONITORED] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log(
    '[CRON] Log absence unmonitored check scheduled - runs daily at 11:00 WIB.'
  );
};
