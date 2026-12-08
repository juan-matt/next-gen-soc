'use client';

// [SSO Microsoft Entra] disabled — uncomment to restore the Microsoft button
// import CustomButtonLogin from '@/components/custom/CustomButtonLogin';
import CustomParticle from '@/components/custom/CustomParticle';
import useSession from '@/contexts/ContextSession';
import { EAuthenticationError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { Box, Button, TextField } from '@mui/material';
import Image from 'next/image';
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
    <Box className="absolute top-0 left-0 h-full w-full select-none">
      <Box className="absolute flex h-full w-full items-center justify-center">
        <Box
          className="relative z-10 rounded-md px-8 pt-7 pb-8 shadow-xl"
          sx={{ backgroundColor: 'background.paper' }}
        >
          <Box className="flex items-start justify-center">
            <Box className="flex min-w-28 items-center justify-end pr-4">
              <Image
                src="/aisoc.svg"
                alt="AISOC Next Gen logo"
                width={129}
                height={48}
                priority
                unoptimized
              />
            </Box>
            <Box
              className="flex min-w-28 items-center border-l pl-3"
              sx={{ borderColor: 'divider' }}
            >
              <Image
                src="/demc.png"
                alt="DEMC logo"
                width={52}
                height={64}
                priority
              />
            </Box>
          </Box>
          <Box
            component="form"
            onSubmit={onSubmit}
            className="mt-6 flex w-[300px] flex-col gap-3"
          >
            {step === 'password' ? (
              <>
            <TextField
              size="small"
              label="Username or email"
              autoComplete="username"
              autoFocus
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <TextField
              size="small"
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
                  size="small"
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
              className="from-particle-secondary to-particle-primary bg-gradient-to-tl"
              sx={{
                minHeight: 40,
                color: 'white',
                '&.Mui-disabled': { color: 'white' }
              }}
            >
              {step === 'password' ? 'Login' : 'Verify'}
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
          <Box className="mt-6 w-[300px]">
            <CustomButtonLogin
              isLoading={isLoading}
              handleLogin={() => handleLogin(continueParam)}
            />
          </Box>
          */}
        </Box>
      </Box>
      <Box className="fixed inset-x-0 bottom-3 z-10 mx-auto flex flex-col items-center text-white">
        <Box className="text-sm font-semibold">
          © {new Date().getFullYear()} SOC Engineering Platform
        </Box>
      </Box>
      <Box className="from-particle-secondary to-particle-primary fixed h-full w-full bg-gradient-to-tl">
        <CustomParticle />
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
