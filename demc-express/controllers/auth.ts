import { axiosMicrosoftGraph } from '%/utils/axios';
import { encrypt } from '%/utils/encryption';
import { getMsal } from '%/utils/msal';
import prisma from '%/utils/prisma';
import {
  Request as ExpressRequest,
  Response as ExpressResponse
} from 'express';
import jwt from 'jsonwebtoken';

const allowDomains = ['ag-it.com'];

const encodeState = (continueParam: string): string => {
  if (!continueParam) return '';
  return Buffer.from(JSON.stringify({ continue: continueParam })).toString(
    'base64url'
  );
};

const decodeState = (rawState: string | undefined): string => {
  if (!rawState) return '';
  try {
    const decoded: {
      continue?: unknown;
    } = JSON.parse(Buffer.from(rawState, 'base64url').toString());
    return typeof decoded.continue === 'string' ? decoded.continue : '';
  } catch {
    return '';
  }
};

const getAuthUrl = (error: string, continueParam: string): string => {
  const params = new URLSearchParams({
    error: error,
    ...(continueParam ? { continue: continueParam } : {})
  }).toString();
  return `${process.env.MAIN_URL}auth?${params}`;
};

export const handleLogin = async (
  req: ExpressRequest,
  res: ExpressResponse
): Promise<void> => {
  const continueParam = (req.query.continue as string) ?? '';
  try {
    const authCodeUrl = await getMsal().getAuthCodeUrl({
      scopes: ['user.read', 'openid', 'profile', 'email'],
      redirectUri: `${process.env.EXPRESS_URL}api/auth/redirect`,
      state: encodeState(continueParam)
    });
    res.redirect(authCodeUrl);
  } catch (error) {
    console.error(error);
    res.redirect(getAuthUrl('authentication_failed', continueParam));
  }
};

export const handleRedirect = async (
  req: ExpressRequest,
  res: ExpressResponse
): Promise<void> => {
  const continueParam = decodeState(
    req.query.state as string | undefined
  );
  try {
    const tokenResponse = await getMsal().acquireTokenByCode({
      code: req.query.code as string,
      scopes: ['user.read', 'openid', 'profile', 'email'],
      redirectUri: `${process.env.EXPRESS_URL}api/auth/redirect`
    });

    const userResponse = await axiosMicrosoftGraph.get('v1.0/me', {
      headers: { Authorization: `Bearer ${tokenResponse.accessToken}` }
    });

    const userResponseData: {
      mail?: string;
      userPrincipalName?: string;
      displayName?: string;
    } = userResponse.data;
    const userIdentifier =
      userResponseData.mail || userResponseData.userPrincipalName || '';
    if (!userIdentifier) {
      return res.redirect(getAuthUrl('email_not_found', continueParam));
    }

    const userDomain = userIdentifier.split('@')[1];
    if (!allowDomains.includes(userDomain)) {
      return res.redirect(getAuthUrl('domain_not_authorized', continueParam));
    }

    let imageBase64: string | null = null;
    try {
      const userPhotoResponse = await axiosMicrosoftGraph.get(
        'v1.0/me/photo/$value',
        {
          headers: { Authorization: `Bearer ${tokenResponse.accessToken}` },
          responseType: 'arraybuffer'
        }
      );
      const base64 = Buffer.from(userPhotoResponse.data).toString('base64');
      const mimeType =
        userPhotoResponse.headers['content-type'] ?? 'image/jpeg';
      imageBase64 = `data:${mimeType};base64,${base64}`;
    } catch {}

    const currentTime = new Date();
    const user = await prisma.users.upsert({
      where: { email: userIdentifier },
      update: {
        name: userResponseData.displayName,
        image: imageBase64,
        lastLoginAt: currentTime
      },
      create: {
        email: userIdentifier,
        name: userResponseData.displayName,
        image: imageBase64,
        lastLoginAt: currentTime
      },
      select: {
        id: true,
        email: true,
        isActive: true
      }
    });

    if (!user.isActive) {
      return res.redirect(getAuthUrl('account_inactive', continueParam));
    }

    const token = jwt.sign(
      { id: user.id, name: userResponseData.displayName, email: user.email },
      process.env.AUTH_KEY!,
      { expiresIn: 3600 }
    );
    const encryptedToken = encrypt(token);

    const params = new URLSearchParams({
      token: encryptedToken,
      ...(continueParam ? { continue: continueParam } : {})
    }).toString();
    res.redirect(`${process.env.MAIN_URL}api/auth/callback?${params}`);
  } catch (error) {
    console.error(error);
    res.redirect(getAuthUrl('authentication_failed', continueParam));
  }
};
