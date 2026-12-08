import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { ICheckPermissionAPI } from '@/interfaces/core/api';
import { getSessionFromCookie } from '@/utils/auth';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ICheckPermissionAPI>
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
      const { name } = req.query;

      const user = await prisma.users.findUnique({
        select: {
          userPermissions: {
            select: {
              permission: {
                select: {
                  name: true
                }
              }
            },
            where: {
              permission: { name: typeof name === 'string' ? name : '' },
              deletedAt: null
            }
          }
        },
        where: { id: data.id }
      });

      const hasPermission: boolean =
        (user?.userPermissions ?? []).length === 1;
      return res.status(200).json({
        isSuccess: hasPermission,
        message: hasPermission
          ? 'User has the required permission.'
          : 'User does not have the required permission.'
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
