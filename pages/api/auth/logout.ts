import { ETemplateError } from '@/enums/template-error-enum';
import { SESSION_STORAGE_KEY } from '@/utils/auth';
import { serialize } from 'cookie';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      res.setHeader(
        'Set-Cookie',
        serialize(SESSION_STORAGE_KEY, '', {
          httpOnly: true,
          secure: process.env.NODE_ENV !== 'development',
          sameSite: 'lax',
          maxAge: 0,
          path: '/'
        })
      );

      return res.status(200).json({
        isSuccess: true,
        message: 'Logged out successfully.'
      });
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
