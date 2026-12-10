'use client';

// [SSO Microsoft Entra] disabled — uncomment to restore the Microsoft button
// import CustomButtonLogin from '@/components/custom/CustomButtonLogin';
import BrandLogo from '@/components/shell/BrandLogo';
import useSession from '@/contexts/ContextSession';
import { EAuthenticationError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { Box, Button, TextField } from '@mui/material';
import { useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Suspense, useEffect, useState } from 'react';

const LoginPageContent = () => {
  const { onError } = useLoading();
  const { isLoading, handleLogin, handleVerifyMfa } = useSession();
  const searchParams = useSearchParams();

  useEffect(() => {
    const rawError = searchParams?.get('error');
    const error =
      rawError && rawError in EAuthenticationError
        ? (rawError as keyof typeof EAuthenticationError)
        : null;
    if (error) onError(EAuthenticationError[error], false);
  }, [searchParams, onError]);

  const continueParam = searchParams?.get('continue') ?? undefined;
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');

  // Second step when the account has 2FA on.
  const [step, setStep] = useState<'password' | 'mfa'>('password');
  const [code, setCode] = useState<string>('');
  const [useRecovery, setUseRecovery] = useState<boolean>(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === 'mfa') {
      if (!code.trim()) return;
      const expired = await handleVerifyMfa(code, continueParam);
      if (expired) backToPassword();
      else setCode('');
      return;
    }
    if (!username.trim() || !password) return;
    if ((await handleLogin(username, password, continueParam)) === 'mfa') {
      setStep('mfa');
      setCode('');
      setUseRecovery(false);
    }
  };

  const backToPassword = () => {
    setStep('password');
    setCode('');
    setPassword('');
  };

  return (
    <Box className="flex min-h-screen select-none" sx={{ backgroundColor: 'background.default' }}>
      {/* Brand panel (large screens) */}
      <Box
        className="relative hidden flex-1 flex-col justify-between overflow-hidden p-14 lg:flex"
        sx={{
          backgroundColor: '#0B121B',
          color: '#E6EDF3',
          backgroundImage:
            'linear-gradient(#142030 1px, transparent 1px), linear-gradient(90deg, #142030 1px, transparent 1px)',
          backgroundSize: '40px 40px'
        }}
      >
        <Box className="dark flex items-center gap-3" sx={{ '--mui-palette-text-primary': '#E6EDF3', '--mui-palette-primary-main': '#2DD4BF' }}>
          <BrandLogo size={40} />
        </Box>
        <Box className="max-w-xl">
          <Box className="font-mono text-xs tracking-[0.12em]" sx={{ color: '#2DD4BF' }}>
            DETECT · TRIAGE · RESPOND
          </Box>
          <Box component="h1" className="mt-4 mb-4 text-5xl leading-[1.08] font-semibold">
            One console for every client&apos;s security operations.
          </Box>
          <Box className="text-base leading-relaxed" sx={{ color: '#9AA8B9' }}>
            Use cases, threat intel, hunts, ingestion SLA and AI triage, in one place.
          </Box>
          <Box component="svg" viewBox="0 0 520 120" aria-hidden="true" className="mt-12 w-full max-w-[520px]">
            <polyline
              points="0,90 40,88 80,92 120,80 160,84 200,60 230,70 260,30 290,75 330,68 370,72 410,50 450,58 490,40 520,44"
              fill="none"
              stroke="#2DD4BF"
              strokeWidth="2"
            />
            <circle cx="260" cy="30" r="5" fill="#0B121B" stroke="#FDBA74" strokeWidth="2" />
          </Box>
        </Box>
        <Box className="text-xs font-semibold" sx={{ color: '#8494A7' }}>
          © {new Date().getFullYear()} SOC Engineering Platform
        </Box>
      </Box>

      {/* Sign-in form */}
      <Box className="flex w-full flex-col items-center justify-center px-6 py-12 lg:w-[560px] lg:shrink-0">
        <Box className="w-full max-w-[380px]">
          <Box className="mb-8 lg:hidden">
            <BrandLogo size={36} />
          </Box>
          <Box component="h2" className="m-0 text-[28px] font-semibold">
            {step === 'password' ? 'Sign in' : 'Verify it\'s you'}
          </Box>
          <Box className="mt-1.5 text-sm" sx={{ color: 'text.secondary' }}>
            {step === 'password' ? 'Use your AgenticSOC account.' : 'One more step: two-factor authentication.'}
          </Box>
          <Box
            component="form"
            onSubmit={onSubmit}
            className="mt-7 flex w-full flex-col gap-4"
          >
            {step === 'password' ? (
              <>
            <TextField
              label="Username or email"
              autoComplete="username"
              autoFocus
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <TextField
              type="password"
              label="Password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
              </>
            ) : (
              <>
                <Box className="text-sm font-semibold">Two-factor authentication</Box>
                <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                  {useRecovery
                    ? 'Enter one of your recovery codes (each works once).'
                    : 'Enter the 6-digit code from your authenticator app.'}
                </Box>
                <TextField
                  label={useRecovery ? 'Recovery code' : 'Code'}
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  value={code}
                  onChange={(e) =>
                    setCode(useRecovery ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  slotProps={{
                    htmlInput: useRecovery
                      ? { maxLength: 20, autoCapitalize: 'none', spellCheck: false }
                      : { inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }
                  }}
                />
              </>
            )}
            <Button
              fullWidth
              type="submit"
              variant="contained"
              loading={isLoading}
              size="large"
              sx={{ minHeight: 46 }}
            >
              {step === 'password' ? 'Sign in' : 'Verify'}
            </Button>
            {step === 'mfa' ? (
              <Box className="flex justify-between text-xs">
                <Button size="small" variant="text" onClick={() => { setUseRecovery(!useRecovery); setCode(''); }}>
                  {useRecovery ? 'Use the app code' : 'Use a recovery code'}
                </Button>
                <Button size="small" variant="text" onClick={backToPassword}>
                  Back
                </Button>
              </Box>
            ) : null}
          </Box>
          {/* [SSO Microsoft Entra] disabled — uncomment to restore the button
          <Box className="mt-6 w-full">
            <CustomButtonLogin
              isLoading={isLoading}
              handleLogin={() => handleLogin(continueParam)}
            />
          </Box>
          */}
        </Box>
        <Box className="mt-10 text-center text-xs lg:hidden" sx={{ color: 'text.secondary' }}>
          © {new Date().getFullYear()} SOC Engineering Platform
        </Box>
      </Box>
    </Box>
  );
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  );
}
