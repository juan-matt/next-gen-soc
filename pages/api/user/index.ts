import { ETemplateError } from '@/enums/template-error-enum';
import { IUserAPI } from '@/interfaces/core/api';
import { mfaEnabledUserIds } from '@/utils/mfa';
import prisma from '@/utils/prisma';
import bcrypt from 'bcrypt';
import type { NextApiRequest, NextApiResponse } from 'next';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,50}$/;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IUserAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const username =
        typeof body.username === 'string'
          ? body.username.trim().toLowerCase()
          : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const isActive = body.isActive !== false;

      if (!name || name.length > 100) {
        return res.status(400).json({
          isSuccess: false,
          message: 'Name is required (max 100 characters).'
        });
      }
      if (!EMAIL_REGEX.test(email) || email.length > 100) {
        return res
          .status(400)
          .json({ isSuccess: false, message: 'Email is not valid.' });
      }
      if (!USERNAME_REGEX.test(username)) {
        return res.status(400).json({
          isSuccess: false,
          message:
            'Username must be 3-50 characters: lowercase letters, numbers, dot, dash or underscore.'
        });
      }
      if (password.length < 8 || password.length > 72) {
        return res.status(400).json({
          isSuccess: false,
          message: 'Password must be 8-72 characters.'
        });
      }

      const existing = await prisma.users.findFirst({
        select: { email: true, username: true },
        where: { OR: [{ email: email }, { username: username }] }
      });
      if (existing) {
        return res.status(409).json({
          isSuccess: false,
          message:
            existing.email === email
              ? 'Email is already registered.'
              : 'Username is already taken.'
        });
      }

      await prisma.users.create({
        data: {
          name: name,
          email: email,
          username: username,
          password: await bcrypt.hash(password, 10),
          isActive: isActive
        }
      });

      return res.status(201).json({
        isSuccess: true,
        message: `User ${username} has been created.`
      });
    }

    if (req.method === 'GET') {
      const users = await prisma.users.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          image: true,
          isActive: true,
          userPermissions: {
            select: {
              id: true,
              permission: {
                select: {
                  id: true,
                  name: true
                }
              }
            },
            where: {
              deletedAt: null
            }
          },
          createdAt: true,
          updatedAt: true,
          lastLoginAt: true
        },
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' }
      });

      const mfa = await mfaEnabledUserIds();
      return res.status(200).json({
        isSuccess: true,
        message: `Found ${users.length} user(s).`,
        data: users.map((user) => ({
          ...user,
          mfaEnabledAt: mfa.get(user.id) ?? null
        }))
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
