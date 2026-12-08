'use client';

import { EAuthenticationError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import type { IContextSession, ISession } from '@/interfaces/core';
import { ISessionAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState
} from 'react';

// [SSO Microsoft Entra] disabled — Express login endpoint, used by the
// commented-out SSO handleLogin below.
// const AUTH_SSO_LOGIN_URL = 'api/auth/login';
const AUTH_LOGIN_URL = '/api/auth/login';
const AUTH_VERIFY_URL = '/api/auth/verify';
const AUTH_LOGOUT_URL = '/api/auth/logout';
const AUTH_MFA_URL = '/api/auth/2fa';

const ContextSession = createContext<IContextSession>({
  session: null,
  permissions: [],
  isLoading: false,
  hasPermission: (_permission: string) => false,
  getSession: async () => Promise.resolve(null),
  handleLogin: async () => {},
  handleVerifyMfa: async () => false,
  handleLogout: async () => {}
});

const redirectWithParams = (extraParams: Record<string, string> = {}) => {
  const params = { ...extraParams };

  const path = window.location.pathname + window.location.search;
  if (
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !path.startsWith('/auth')
  ) {
    params.continue = path;
  }

  const query = new URLSearchParams(params).toString();
  redirect(query ? `/auth?${query}` : '/auth');
};

const sanitizeContinue = (raw?: string): string =>
  raw &&
  raw.startsWith('/') &&
  !raw.startsWith('//') &&
  !raw.startsWith('/auth') &&
  !raw.startsWith('/api')
    ? raw
    : '/demc';

const SessionProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<ISession | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const { isLoading, onStart, onFinish } = useLoading();

  const getSession = useCallback(async () => {
    if (session !== null) {
      return session;
    } else if (window.location.pathname.startsWith('/auth')) {
      return null;
    }

    try {
      const { isSuccess, message, data, permissions }: ISessionAPI = (
        await axiosMain.get(AUTH_VERIFY_URL)
      ).data;

      if (isSuccess && data) {
        setSession(data);
        setPermissions(permissions ?? []);
        return data;
      } else {
        setSession(null);
        redirectWithParams(
          message === 'account_inactive' ? { error: 'account_inactive' } : {}
        );
      }
    } catch {
      setSession(null);
      redirectWithParams();
    }
    return null;
  }, [session]);
  useEffect(() => {
    void getSession();
  }, [getSession]);

  const hasPermission = (permission: string) =>
    permissions.includes(permission);

  const handleLogin = async (
    username: string,
    password: string,
    continueParam?: string
  ) => {
    onStart('Logging in. This will only take a moment...');
    try {
      const { isSuccess, message, data } = (
        await axiosMain.post(AUTH_LOGIN_URL, { username, password }, { validateStatus: () => true })
      ).data as { isSuccess: boolean; message: string; data?: { mfaRequired?: boolean } };
      if (isSuccess && data?.mfaRequired) {
        onFinish('Enter the code from your authenticator app.', true);
        return 'mfa';
      }
      if (!isSuccess) {
        onFinish(
          message === 'account_inactive'
            ? EAuthenticationError.account_inactive
            : message?.startsWith('too_many_attempts')
              ? `Too many failed logins. Try again in ${message.split(':')[1] ?? '15'} minutes.`
              : EAuthenticationError.invalid_credentials,
          false
        );
        return;
      }
      onFinish('Logged in successfully. Redirecting...', true);
      window.location.href = sanitizeContinue(continueParam);
    } catch {
      onFinish(EAuthenticationError.authentication_failed, false);
    }
  };

  const handleVerifyMfa = async (code: string, continueParam?: string): Promise<boolean> => {
    onStart('Checking the code...');
    try {
      const response = await axiosMain.post(AUTH_MFA_URL, { code }, { validateStatus: () => true });
      const { isSuccess, message, data } = response.data as {
        isSuccess: boolean;
        message: string;
        data?: { usedRecovery?: boolean; recoveryRemaining?: number };
      };
      if (!isSuccess) {
        const text = message?.startsWith('too_many_attempts')
          ? `Too many wrong codes. Try again in ${message.split(':')[1] ?? '15'} minutes.`
          : message === 'mfa_expired'
            ? 'The login step expired. Enter your username and password again.'
            : message === 'account_inactive'
              ? EAuthenticationError.account_inactive
              : 'The code is not correct.';
        onFinish(text, false);
        return message === 'mfa_expired';
      }
      onFinish(
        data?.usedRecovery
          ? `Logged in with a recovery code. ${data.recoveryRemaining ?? 0} left: make new ones in Account > Security.`
          : 'Logged in successfully. Redirecting...',
        true
      );
      window.location.href = sanitizeContinue(continueParam);
      return false;
    } catch {
      onFinish(EAuthenticationError.authentication_failed, false);
      return false;
    }
  };

  // [SSO Microsoft Entra] disabled — uncomment to re-enable SSO login
  // (also restore the routes in demc-express/main.ts and the button in
  // app/auth/page.tsx).
  // const handleLogin = (continueParam?: string) => {
  //   onStart('Logging in. This will only take a moment...');
  //   window.location.href = continueParam
  //     ? `${process.env.NEXT_PUBLIC_EXPRESS_API_URL}${AUTH_SSO_LOGIN_URL}?continue=${encodeURIComponent(continueParam)}`
  //     : `${process.env.NEXT_PUBLIC_EXPRESS_API_URL}${AUTH_SSO_LOGIN_URL}`;
  // };

  const handleLogout = async () => {
    onStart('Logging out. This will only take a moment...');
    try {
      await axiosMain.post(AUTH_LOGOUT_URL);
    } finally {
      setSession(null);
      setPermissions([]);
      onFinish(
        'Logged out successfully. You will be redirected shortly.',
        true
      );
      redirect('/auth');
    }
  };

  return (
    <ContextSession.Provider
      value={{
        session,
        permissions,
        isLoading,
        hasPermission,
        getSession,
        handleLogin,
        handleVerifyMfa,
        handleLogout
      }}
    >
      {children}
    </ContextSession.Provider>
  );
};

const useSession = () => useContext(ContextSession);

export default useSession;
export { SessionProvider };
