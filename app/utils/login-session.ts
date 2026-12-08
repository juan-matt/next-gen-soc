import { SESSION_STORAGE_KEY } from '@/utils/auth';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { serialize } from 'cookie';
import jwt from 'jsonwebtoken';
import type { NextApiResponse } from 'next';

// The AgenticSOC session cookie, set after the password (and the 2FA code, if on).
export const sessionCookie = (user: { id: string; name: string | null; email: string }): string => {
  const token = jwt.sign({ id: user.id, name: user.name ?? user.email, email: user.email }, process.env.AUTH_KEY!, {
    expiresIn: 3600
  });
  return serialize(SESSION_STORAGE_KEY, encrypt(token), {
    httpOnly: true,
    secure: process.env.NODE_ENV !== 'development',
    sameSite: 'lax',
    maxAge: 60 * 60,
    path: '/'
  });
};

export const completeLogin = async (
  res: NextApiResponse,
  user: { id: string; name: string | null; email: string },
  extraCookies: string[] = []
): Promise<void> => {
  await prisma.users.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  res.setHeader('Set-Cookie', [sessionCookie(user), ...extraCookies]);
};
