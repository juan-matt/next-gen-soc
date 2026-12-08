'use client';

import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { LockOpen as UnlockIcon, NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField
} from '@mui/material';
import { ReactElement, ReactNode, useEffect, useState } from 'react';

type MfaPolicy = 'off' | 'admins' | 'everyone';
interface IOverview {
  policy: { mfaPolicy: MfaPolicy; graceDays: number; policySetAt: string | null };
  demo: boolean;
  summary: { users: number; withMfa: number; admins: number; adminsWithMfa: number; missing: number; overdue: number };
  users: {
    id: string;
    name: string;
    email: string;
    username: string | null;
    admin: boolean;
    required: boolean;
    enabledAt: string | null;
    deadline: string | null;
    overdue: boolean;
    lastLoginAt: string | null;
  }[];
  lockouts: { key: string; lockedUntil: string; lastFailAt: string | null }[];
}

const fmt = (value: string | null): string =>
  value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

function Section(props: { title: string; children: ReactNode }): ReactElement {
  return (
    <Paper variant="outlined" className="space-y-3 p-4">
      <Box className="text-base font-semibold">{props.title}</Box>
      {props.children}
    </Paper>
  );
}

function Stat(props: { label: string; value: string; tone?: 'error' | 'success' }): ReactElement {
  return (
    <Box className="rounded-md border px-3 py-2" sx={{ borderColor: 'divider' }}>
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {props.label}
      </Box>
      <Box className="text-xl font-semibold" sx={{ color: props.tone ? `${props.tone}.main` : 'text.primary' }}>
        {props.value}
      </Box>
    </Box>
  );
}

export default function SecurityPage(): ReactElement {
  const { t } = useI18n();
  const { data, isLoading, mutate } = useTiData<IOverview>('/api/security', () => 60_000);
  const { run, isAction } = useTiAction();
  const [policy, setPolicy] = useState<MfaPolicy>('off');
  const [grace, setGrace] = useState<string>('7');
  useEffect(() => {
    if (!data) return;
    setPolicy(data.policy.mfaPolicy);
    setGrace(String(data.policy.graceDays));
  }, [data]);

  const changed = !!data && (policy !== data.policy.mfaPolicy || Number(grace) !== data.policy.graceDays);
  // Who would have to set up 2FA under the chosen policy.
  const affected = data ? data.users.filter((u) => !u.enabledAt && (policy === 'everyone' || (policy === 'admins' && u.admin))).length : 0;

  const save = async (): Promise<void> => {
    const r = await run('put', '/api/security', { mfaPolicy: policy, graceDays: Number(grace) }, 'Saving the policy...');
    if (r.isSuccess) void mutate();
  };
  const unlock = async (key: string): Promise<void> => {
    const r = await run('post', '/api/security', { action: 'unlock', key }, 'Unlocking...');
    if (r.isSuccess) void mutate();
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Admin</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>Security</T>
        </Box>
      </Breadcrumbs>

      {isLoading || !data ? (
        <Skeleton variant="rounded" height={320} />
      ) : (
        <>
          <Box className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat label={t('Users with 2FA')} value={`${data.summary.withMfa} / ${data.summary.users}`} />
            <Stat label={t('Admins with 2FA')} value={`${data.summary.adminsWithMfa} / ${data.summary.admins}`} />
            <Stat label={t('Still to set up (required)')} value={String(data.summary.missing)} tone={data.summary.missing ? 'error' : 'success'} />
            <Stat label={t('Grace period over')} value={String(data.summary.overdue)} tone={data.summary.overdue ? 'error' : undefined} />
          </Box>

          <Section title={t('Two-factor authentication policy')}>
            {data.demo ? <Alert severity="info">{t('Change the security policy in the main AgenticSOC.')}</Alert> : null}
            <RadioGroup value={policy} onChange={(e): void => setPolicy(e.target.value as MfaPolicy)}>
              <FormControlLabel value="off" control={<Radio size="small" />} label={t('Off: 2FA is optional')} />
              <FormControlLabel
                value="admins"
                control={<Radio size="small" />}
                label={t('Required for admins (users with any .manage permission)')}
              />
              <FormControlLabel value="everyone" control={<Radio size="small" />} label={t('Required for everyone (recommended)')} />
            </RadioGroup>
            <TextField
              size="small"
              type="number"
              label={t('Grace period (days)')}
              value={grace}
              disabled={policy === 'off'}
              onChange={(e): void => setGrace(e.target.value)}
              slotProps={{ htmlInput: { min: 0, max: 30 } }}
              helperText={t('Days to set up 2FA. Until then users see a reminder; after it they can only open the 2FA setup page. 0 = at the next login.')}
              sx={{ maxWidth: 360 }}
            />
            {changed && policy !== 'off' ? (
              <Alert severity="warning">
                {`${affected} ${t('user(s) do not have 2FA yet and will have to set it up')}${Number(grace) > 0 ? ` ${t('within')} ${grace} ${t('day(s)')}` : ` ${t('at their next login')}`}.`}
              </Alert>
            ) : null}
            {data.policy.policySetAt && data.policy.mfaPolicy !== 'off' ? (
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {t('Policy in force since')} {fmt(data.policy.policySetAt)}
              </Box>
            ) : null}
            <Box>
              <Button variant="contained" disabled={!changed || data.demo || !(Number(grace) >= 0 && Number(grace) <= 30)} loading={isAction} onClick={save}>
                {t('Save policy')}
              </Button>
            </Box>
          </Section>

          <Section title={`${t('Users')} (${data.users.length})`}>
            <TableContainer sx={{ maxHeight: 480 }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>{t('User')}</TableCell>
                    <TableCell>{t('Role')}</TableCell>
                    <TableCell>2FA</TableCell>
                    <TableCell>{t('Deadline')}</TableCell>
                    <TableCell>{t('Last login')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <Box className="font-semibold">{u.name}</Box>
                        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                          {u.username ?? u.email}
                        </Box>
                      </TableCell>
                      <TableCell>{u.admin ? <Chip size="small" variant="outlined" label="Admin" /> : t('User')}</TableCell>
                      <TableCell>
                        {u.enabledAt ? (
                          <Chip size="small" color="success" variant="outlined" label={`${t('On')} · ${fmt(u.enabledAt)}`} />
                        ) : (
                          <Chip size="small" color={u.overdue ? 'error' : u.required ? 'warning' : 'default'} variant="outlined" label={u.required ? t('Required, not set up') : t('Off')} />
                        )}
                      </TableCell>
                      <TableCell>{u.deadline ? fmt(u.deadline) : '-'}</TableCell>
                      <TableCell>{fmt(u.lastLoginAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {t('To reset a user who lost their phone, use Reset 2FA in Admin > User & Permission.')}
            </Box>
          </Section>

          <Section title={`${t('Locked logins')} (${data.lockouts.length})`}>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {t('5 wrong passwords for one username, or 20 from one IP address, lock it for 15 minutes. 5 wrong 2FA codes lock the 2FA step for 15 minutes.')}
            </Box>
            {data.lockouts.length ? (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t('Locked')}</TableCell>
                    <TableCell>{t('Until')}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.lockouts.map((l) => (
                    <TableRow key={l.key}>
                      <TableCell className="font-mono text-xs">{l.key.replace(/^login:/, 'user: ').replace(/^ip:/, 'IP: ')}</TableCell>
                      <TableCell>{fmt(l.lockedUntil)}</TableCell>
                      <TableCell align="right">
                        <Button size="small" startIcon={<UnlockIcon />} disabled={isAction} onClick={(): void => void unlock(l.key)}>
                          {t('Unlock')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {t('No login is locked now.')}
              </Box>
            )}
          </Section>
        </>
      )}
    </Box>
  );
}
