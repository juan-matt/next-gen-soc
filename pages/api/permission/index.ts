import { ETemplateError } from '@/enums/template-error-enum';
import { IPermissionAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IPermissionAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const permissions = await prisma.permissions.findMany({
        select: {
          id: true,
          name: true,
          menuId: true,
          menu: {
            select: {
              id: true,
              name: true,
              path: true
            }
          }
        },
        where: { deletedAt: null },
        orderBy: { name: 'asc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${permissions.length} permission(s).`,
        data: permissions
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
