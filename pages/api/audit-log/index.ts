import { ETemplateError } from '@/enums/template-error-enum';
import { IAuditLogAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IAuditLogAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { userEmail, method, path, action } = req.query;

      const auditLogs = await prisma.auditLogs.findMany({
        select: {
          id: true,
          method: true,
          path: true,
          statusCode: true,
          ipAddress: true,
          userAgent: true,
          action: true,
          detail: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              email: true
            }
          }
        },
        where: {
          ...(method && { method: String(method) }),
          ...(path && { path: { contains: String(path) } }),
          ...(action && { action: { startsWith: String(action) } }),
          ...(userEmail && { user: { email: String(userEmail) } })
        },
        orderBy: { createdAt: 'desc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${auditLogs.length} audit log(s).`,
        data: auditLogs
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
