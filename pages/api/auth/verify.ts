import { ETemplateError } from '@/enums/template-error-enum';
import { ISession, IUserPermission } from '@/interfaces/core';
import { ISessionAPI } from '@/interfaces/core/api';
import { getSessionFromCookie } from '@/utils/auth';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ISessionAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const data: ISession | null = getSessionFromCookie(req);
    if (!data) {
      return res.status(401).json({
        isSuccess: false,
        message: 'Token is missing.'
      });
    }

    if (req.method === 'GET') {
      const user = await prisma.users.findUnique({
        select: {
          image: true,
          isActive: true,
          userPermissions: {
            select: {
              permission: {
                select: {
                  name: true
                }
              }
            },
            where: { deletedAt: null }
          }
        },
        where: { id: data.id }
      });

      if (!user || !user.isActive) {
        return res.status(401).json({
          isSuccess: false,
          message: 'account_inactive'
        });
      }

      const permissions: string[] = user.userPermissions.flatMap(
        (userPermission: IUserPermission): string[] =>
          userPermission.permission?.name ? [userPermission.permission.name] : []
      );

      return res.status(200).json({
        isSuccess: true,
        message: 'Session verified.',
        data: { ...data, image: user.image ?? null },
        permissions: permissions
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
