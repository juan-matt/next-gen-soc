import { ISession } from '@/interfaces/core';
import { decrypt } from '@/utils/encryption';
import jwt from 'jsonwebtoken';
import type { NextApiRequest } from 'next';
import * as process from 'node:process';

export const SESSION_STORAGE_KEY = 'DEMC_SESSION';

export const jwtVerify = (authorization: string): ISession => {
  const token = authorization.replace(/^Bearer /, '');
  const data = jwt.verify(token, process.env.AUTH_KEY!) as ISession;
  return { ...data, token };
};

export const getSession = (request: NextApiRequest): ISession => ({
  id: request.headers['x-user-id'] as string,
  name: request.headers['x-user-name'] as string,
  email: request.headers['x-user-email'] as string
});

export const getSessionFromCookie = (
  request: NextApiRequest
): ISession | null => {
  const session = request.cookies[SESSION_STORAGE_KEY];
  if (!session) return null;
  return jwtVerify(decrypt(session));
};
