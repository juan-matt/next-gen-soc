'use client';

import { useIsDemo } from '@/components/demo/DemoBanner';
import { copyText } from '@/components/threat-intel/TiShared';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import {
  ContentCopy as CopyIcon,
  Download as DownloadIcon,
  LockReset as RecoveryIcon,
  NavigateNext as NavigateNextIcon,
  NoEncryption as OffIcon,
  VerifiedUser as OnIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  TextField
} from '@mui/material';
import { ReactElement, useState } from 'react';
import { mutate as globalMutate } from 'swr';

interface IMfaStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryRemaining: number;
  recoveryTotal: number;
  resetAt: string | null;
  requirement?: { required: boolean; deadline: string | null; overdue: boolean };
}

const fmt = (value: string | null): string =>
  value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

const codeInput = (value: string, set: (v: string) => void, label: string, autoFocus = false): ReactElement => (
  <TextField
    size="small"
    fullWidth
    label={label}
    autoFocus={autoFocus}
    autoComplete="one-time-code"
    value={value}
    onChange={(e) => set(e.target.value.trim().slice(0, 20))}
  />
);

function RecoveryCodes(props: { codes: string[] }): ReactElement {
  const { t } = useI18n();
  const text = props.codes.join('\n');
  const download = (): void => {
    const blob = new Blob([`AgenticSOC recovery codes (each works once)\n\n${text}\n`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'demc-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Box className="space-y-2">
      <Alert severity="warning">
        {t('Save these recovery codes somewhere safe (a password manager). Each one logs you in once if you lose your phone. They are shown only now.')}
      </Alert>
      <Box
        className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-md border p-3 font-mono text-sm"
        sx={{ borderColor: 'divider', backgroundColor: 'action.hover' }}
      >
        {props.codes.map((code) => (
          <Box key={code}>{code}</Box>
        ))}
      </Box>
      <Box className="flex gap-2">
        <Button size="small" variant="outlined" startIcon={<CopyIcon />} onClick={(): void => void copyText(text)}>
          {t('Copy')}
        </Button>
        <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={download}>
          {t('Download')}
        </Button>
      </Box>
    </Box>
  );
}

export default function AccountSecurityPage(): ReactElement {
  const { t } = useI18n();
  const demo = useIsDemo();
  const { data: status, mutate, isLoading } = useTiData<IMfaStatus>('/api/account/2fa');
  const { run, isAction } = useTiAction();

  // Setup dialog
  const [setup, setSetup] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  // Turn off / new codes dialog
  const [confirm, setConfirm] = useState<'disable' | 'recovery' | null>(null);
  const [password, setPassword] = useState('');

  const startSetup = async (): Promise<void> => {
    const r = await run<{ secret: string; qrSvg: string }>('post', '/api/account/2fa', { action: 'setup' }, 'Preparing 2FA...', { silent: false });
    if (r.isSuccess && r.data) {
      setCode('');
      setCodes(null);
      setSetup(r.data);
    }
  };
  const finishSetup = async (): Promise<void> => {
    const r = await run<{ recoveryCodes: string[] }>('post', '/api/account/2fa', { action: 'confirm', code }, 'Checking the code...');
    if (r.isSuccess && r.data) {
      setCodes(r.data.recoveryCodes);
      void mutate();
      void globalMutate('/api/account/2fa');
    }
  };
  const closeSetup = (): void => {
    setSetup(null);
    setCode('');
    setCodes(null);
  };
  const submitConfirm = async (): Promise<void> => {
    if (!confirm) return;
    const r = await run<{ recoveryCodes?: string[] }>('post', '/api/account/2fa', { action: confirm, password, code }, 'Checking...');
    if (!r.isSuccess) return;
    void mutate();
    setPassword('');
    setCode('');
    if (confirm === 'recovery' && r.data?.recoveryCodes) {
      setConfirm(null);
      setSetup(null);
      setCodes(r.data.recoveryCodes);
    } else setConfirm(null);
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Account</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>Security</T>
        </Box>
      </Breadcrumbs>

      <Paper variant="outlined" className="space-y-3 p-4">
        <Box className="flex flex-wrap items-center gap-2">
          <Box className="text-lg font-semibold">{t('Two-factor authentication (2FA)')}</Box>
          {status ? (
            <Chip
              size="small"
              color={status.enabled ? 'success' : 'default'}
              icon={status.enabled ? <OnIcon /> : <OffIcon />}
              label={status.enabled ? t('On') : t('Off')}
            />
          ) : null}
        </Box>
        <Box className="text-sm">
          {t('After your password, AgenticSOC asks for a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password, Authy...). Someone who learns your password still cannot log in.')}
        </Box>
        {demo ? <Alert severity="info">{t('Manage 2FA in the main AgenticSOC, not in the demo environment.')}</Alert> : null}
        {status?.resetAt && !status.enabled ? (
          <Alert severity="info">{`${t('An admin reset your 2FA on')} ${fmt(status.resetAt)}. ${t('Set it up again below.')}`}</Alert>
        ) : null}

        {status?.requirement?.required ? (
          <Alert severity={status.enabled ? 'success' : status.requirement.overdue ? 'error' : 'warning'}>
            {status.enabled
              ? t('Your organisation requires 2FA. You are set up.')
              : status.requirement.overdue
                ? t('Your organisation requires 2FA. Set it up now to keep using AgenticSOC.')
                : `${t('Your organisation requires 2FA. Set it up before')} ${fmt(status.requirement.deadline)}.`}
          </Alert>
        ) : null}
        {status?.enabled ? (
          <>
            <Box className="text-sm">
              {t('On since')} <b>{fmt(status.enabledAt)}</b> · {t('Recovery codes left')}:{' '}
              <b>
                {status.recoveryRemaining} / {status.recoveryTotal}
              </b>
            </Box>
            {status.recoveryRemaining <= 3 ? (
              <Alert severity="warning">{t('Only a few recovery codes are left. Make new ones.')}</Alert>
            ) : null}
            <Box className="flex flex-wrap gap-2">
              <Button variant="outlined" startIcon={<RecoveryIcon />} disabled={demo} onClick={(): void => setConfirm('recovery')}>
                {t('New recovery codes')}
              </Button>
              <Button
                variant="outlined"
                color="error"
                startIcon={<OffIcon />}
                disabled={demo || !!status.requirement?.required}
                title={status.requirement?.required ? t('Required by your organisation') : undefined}
                onClick={(): void => setConfirm('disable')}
              >
                {t('Turn off 2FA')}
              </Button>
            </Box>
          </>
        ) : (
          <Button variant="contained" startIcon={<OnIcon />} disabled={demo || isLoading} loading={isAction && !setup} onClick={startSetup}>
            {t('Set up 2FA')}
          </Button>
        )}
        {codes && !setup ? <RecoveryCodes codes={codes} /> : null}
      </Paper>

      {/* Setup: scan, confirm, then recovery codes */}
      <Dialog open={!!setup} onClose={codes ? closeSetup : undefined} maxWidth="sm" fullWidth>
        <DialogTitle>{t('Set up two-factor authentication')}</DialogTitle>
        <DialogContent className="space-y-3">
          {setup && !codes ? (
            <>
              <Box className="text-sm">1. {t('Scan this QR code with your authenticator app.')}</Box>
              <Box className="flex justify-center">
                <Box
                  className="h-52 w-52 rounded-md bg-white p-2"
                  // Generated on the AgenticSOC server from the otpauth link (qrcode library): an SVG string.
                  dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
                />
              </Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {t("Can't scan? Enter this key in the app instead")}:{' '}
                <Box component="span" className="font-mono break-all" sx={{ color: 'text.primary' }}>
                  {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                </Box>
              </Box>
              <Box className="text-sm">2. {t('Enter the 6-digit code the app shows.')}</Box>
              {codeInput(code, setCode, t('Code'), true)}
            </>
          ) : null}
          {codes ? <RecoveryCodes codes={codes} /> : null}
        </DialogContent>
        <DialogActions>
          {codes ? (
            <Button variant="contained" onClick={closeSetup}>
              {t('I saved the codes')}
            </Button>
          ) : (
            <>
              <Button onClick={closeSetup}>{t('Cancel')}</Button>
              <Button variant="contained" disabled={code.length < 6} loading={isAction} onClick={finishSetup}>
                {t('Turn on')}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>

      {/* Turn off / new recovery codes: password + current code */}
      <Dialog open={!!confirm} onClose={(): void => setConfirm(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{confirm === 'disable' ? t('Turn off 2FA') : t('New recovery codes')}</DialogTitle>
        <DialogContent className="space-y-3 pt-2">
          <Box className="text-sm">
            {confirm === 'disable'
              ? t('Your account will be protected by the password only.')
              : t('The old recovery codes stop working.')}
          </Box>
          <TextField
            size="small"
            fullWidth
            type="password"
            label={t('Password')}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {codeInput(code, setCode, t('Code from the app (or a recovery code)'))}
        </DialogContent>
        <DialogActions>
          <Button onClick={(): void => setConfirm(null)}>{t('Cancel')}</Button>
          <Button
            variant="contained"
            color={confirm === 'disable' ? 'error' : 'primary'}
            disabled={!password || !code}
            loading={isAction}
            onClick={submitConfirm}
          >
            {confirm === 'disable' ? t('Turn off') : t('Make new codes')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
