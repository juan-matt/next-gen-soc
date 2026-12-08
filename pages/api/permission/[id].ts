import { ETemplateError } from '@/enums/template-error-enum';
import { IPermissionAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaPermission } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IPermissionAPI>
): Promise<void> {
  if (req.method !== 'PUT') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'PUT') {
      const { permissionIds } = req.body;

      try {
        await schemaPermission.validateAsync(
          {},
          {
            context: {
              userId: id,
              permissionIds: permissionIds
            }
          }
        );
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      await prisma.$transaction(async (transaction): Promise<void> => {
        await transaction.userPermissions.updateMany({
          data: {
            deletedAt: new Date()
          },
          where: {
            userId: id,
            deletedAt: null
          }
        });
        await Promise.all(
          permissionIds.map((permissionId: string) =>
            transaction.userPermissions.upsert({
              where: { userId_permissionId: { userId: id, permissionId } },
              update: {
                deletedAt: null
              },
              create: {
                userId: id,
                permissionId: permissionId
              }
            })
          )
        );
      });

      return res.status(200).json({
        isSuccess: true,
        message: 'User permissions have been updated.'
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
