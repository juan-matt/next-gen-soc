import { ETemplateError } from '@/enums/template-error-enum';
import { SESSION_STORAGE_KEY } from '@/utils/auth';
import { serialize } from 'cookie';
import type { NextApiRequest, NextApiResponse } from 'next';

const sanitizeContinue: (raw: string | undefined) => string = (
  raw: string | undefined
): string => {
  if (!raw) return '/demc';
  try {
    const decoded: string = decodeURIComponent(raw);
    if (
      decoded.startsWith('/') &&
      !decoded.startsWith('//') &&
      !decoded.startsWith('/auth') &&
      !decoded.startsWith('/api')
    ) {
      return decoded;
    }
  } catch {
    return '/demc';
  }
  return '/demc';
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { token, error, continue: continueParam } = req.query;
      if (!token || typeof token !== 'string' || error) {
        res.redirect(
          `/auth?error=${encodeURIComponent(String(error ?? 'authentication_failed'))}`
        );
        return;
      }

      const continuePath: string = sanitizeContinue(
        typeof continueParam === 'string' ? continueParam : undefined
      );

      res.setHeader(
        'Set-Cookie',
        serialize(SESSION_STORAGE_KEY, token, {
          httpOnly: true,
          secure: process.env.NODE_ENV !== 'development',
          sameSite: 'lax',
          maxAge: 60 * 60,
          path: '/'
        })
      );
      res.redirect(continuePath);
    }
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
