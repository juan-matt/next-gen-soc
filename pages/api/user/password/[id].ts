import { ETemplateError } from '@/enums/template-error-enum';
import { IUserAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import bcrypt from 'bcrypt';
import type { NextApiRequest, NextApiResponse } from 'next';

// Reset a user's password (and optionally set their username).
// Guarded by PUT /api/user* -> user-permission.manage in permission-list-api.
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
    const { password, username } = (req.body ?? {}) as {
      password?: unknown;
      username?: unknown;
    };
    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      password.length > 72
    ) {
      return res.status(400).json({
        isSuccess: false,
        message: 'Password must be 8-72 characters.'
      });
    }

    const user = await prisma.users.findFirst({
      select: { id: true, username: true },
      where: { id: id, deletedAt: null }
    });
    if (!user) {
      return res
        .status(404)
        .json({ isSuccess: false, message: 'User not found.' });
    }

    let newUsername: string | undefined;
    if (typeof username === 'string' && username.trim()) {
      newUsername = username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,50}$/.test(newUsername)) {
        return res.status(400).json({
          isSuccess: false,
          message:
            'Username must be 3-50 characters: lowercase letters, numbers, dot, dash or underscore.'
        });
      }
      const taken = await prisma.users.findFirst({
        select: { id: true },
        where: { username: newUsername, NOT: { id: id } }
      });
      if (taken) {
        return res
          .status(409)
          .json({ isSuccess: false, message: 'Username is already taken.' });
      }
    }

    await prisma.users.update({
      where: { id: id },
      data: {
        password: await bcrypt.hash(password, 10),
        ...(newUsername && { username: newUsername })
      }
    });

    return res
      .status(200)
      .json({ isSuccess: true, message: 'Password has been updated.' });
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
