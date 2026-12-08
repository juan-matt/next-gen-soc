import { mailRecipients } from '%/utils/mail/email-settings';
import { getCurrentTimezone } from '%/utils/datetime';
import { sendSecretKeyExpiryReminder } from '%/utils/mail/secret-key';
import prisma from '%/utils/prisma';
import cron from 'node-cron';

const secretKeyExpiryReminder = async (): Promise<void> => {
  const currentTime = getCurrentTimezone();

  const secretKeys = await prisma.secretKeys.findMany({
    select: {
      toolName: true,
      tag: true,
      expiredAt: true,
      participants: true,
      createdBy: {
        select: {
          email: true,
          name: true
        }
      }
    },
    where: { deletedAt: null }
  });

  for (const secretKey of secretKeys) {
    const diffTime = secretKey.expiredAt.getTime() - currentTime.getTime();
    let daysLeft: number;
    if (diffTime <= 0) daysLeft = 0;
    else if (diffTime < 24 * 60 * 60 * 1000) daysLeft = 1;
    else daysLeft = Math.floor(diffTime / (24 * 60 * 60 * 1000));

    try {
      if ([7, 3, 0].includes(daysLeft)) {
        const to = (await mailRecipients()).to;
        const cc = [
          ...(await mailRecipients()).cc,
          ...(secretKey.participants ? secretKey.participants.split(',') : [])
        ];
        await sendSecretKeyExpiryReminder(
          secretKey.toolName,
          secretKey.tag,
          secretKey.expiredAt,
          daysLeft,
          to,
          cc
        );
        console.log(
          `[SECRETKEY] Info - '${secretKey.toolName}' notified with ${daysLeft} day${daysLeft !== 1 ? 's' : ''} remaining.`
        );
      } else {
        console.log(`[SECRETKEY] Info - '${secretKey.toolName}' skipped.`);
      }
    } catch (error) {
      console.error(
        `[SECRETKEY] Unexpected error - Failed to check '${secretKey.toolName}'.`,
        error
      );
    }
  }
  console.log(
    `[SECRETKEY] Success - '${secretKeys.length}' secret or key(s) checked.`
  );
};

export const runSecretKeyExpiryReminder = (): void => {
  cron.schedule(
    '0 11 * * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting secret or key expiry reminder check...');
      try {
        await secretKeyExpiryReminder();
      } catch (error) {
        console.error('[SECRETKEY] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );

  console.log(
    '[CRON] Secret or key expiry reminder check scheduled - runs daily at 11:00 WIB.'
  );
};
