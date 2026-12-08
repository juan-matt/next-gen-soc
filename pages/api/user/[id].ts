import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { IUserAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import prisma from '@/utils/prisma';
import { schemaUser } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IUserAPI>
): Promise<void> {
  if (req.method !== 'PUT') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    const session: ISession = getSession(req);

    if (req.method === 'PUT') {
      const { isActive } = req.body;

      try {
        await schemaUser.validateAsync(
          { isActive: isActive },
          { context: { id: id, currentId: session.id } }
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

      await prisma.users.update({
        data: { isActive: isActive },
        where: { id: id }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `User status has been ${isActive ? 'enabled' : 'disabled'}.`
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
