'use client';

import { useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Alert, Button } from '@mui/material';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactElement } from 'react';

interface IRequirement {
  enabled: boolean;
  requirement: { required: boolean; enabled: boolean; deadline: string | null; overdue: boolean };
}

// Shown on every page while the 2FA policy requires the user to set up 2FA.
export default function MfaPolicyBanner(): ReactElement | null {
  const { t } = useI18n();
  const pathname = usePathname();
  const { data } = useTiData<IRequirement>('/api/account/2fa');
  const r = data?.requirement;
  if (!r || !r.required || data.enabled || !r.deadline) return null;
  const date = new Date(r.deadline).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const onSetupPage = pathname === '/demc/account/security';
  return (
    <Alert
      severity={r.overdue ? 'error' : 'warning'}
      square
      action={
        onSetupPage ? undefined : (
          <Button color="inherit" size="small" component={Link} href="/demc/account/security">
            {t('Set up 2FA')}
          </Button>
        )
      }
    >
      {r.overdue
        ? t('Your organisation requires two-factor authentication. Set it up to keep using AgenticSOC.')
        : `${t('Your organisation requires two-factor authentication. Set it up before')} ${date}.`}
    </Alert>
  );
}
