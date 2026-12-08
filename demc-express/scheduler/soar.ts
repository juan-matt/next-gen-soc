import { mailRecipients } from '%/utils/mail/email-settings';
import { sendSOARIntegrationUpdate } from '%/utils/mail/soar';
import { getSOARIntegrationUpdate, getSOARPowerUpUpdate } from '%/utils/soar';
import cron from 'node-cron';

const checkSOARIntegrationUpdate = async (): Promise<void> => {
  const integrations = await getSOARIntegrationUpdate();
  if (integrations.length === 0) {
    console.log(
      '[SOAR] Success - All SOAR integrations are up to date. No email sent.'
    );
    return;
  }

  const to = (await mailRecipients()).to;
  const cc = (await mailRecipients()).cc;
  await sendSOARIntegrationUpdate(integrations, to, cc);
  console.log(
    `[SOAR] Success - '${integrations.length}' SOAR integration update(s) found.`
  );
};

export const runCheckSOARIntegrationUpdate = (): void => {
  cron.schedule(
    '0 11 * * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting SOAR integration update available check...');
      try {
        await checkSOARIntegrationUpdate();
      } catch (error) {
        console.error('[SOAR] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log(
    '[CRON] SOAR integration update available check scheduled - runs daily at 11:00 WIB.'
  );
};

const checkSOARPowerUpUpdate = async (): Promise<void> => {
  const powerUps = await getSOARPowerUpUpdate();
  if (powerUps.length === 0) {
    console.log(
      '[SOAR] Success - All SOAR power ups are up to date. No email sent.'
    );
    return;
  }

  const to = (await mailRecipients()).to;
  const cc = (await mailRecipients()).cc;
  await sendSOARIntegrationUpdate(powerUps, to, cc, 'Power Up');
  console.log(
    `[SOAR] Success - '${powerUps.length}' SOAR power up update(s) found.`
  );
};

export const runCheckSOARPowerUpUpdate = (): void => {
  cron.schedule(
    '0 11 * * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting SOAR power up update available check...');
      try {
        await checkSOARPowerUpUpdate();
      } catch (error) {
        console.error('[SOAR] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log(
    '[CRON] SOAR power up update available check scheduled - runs daily at 11:00 WIB.'
  );
};
