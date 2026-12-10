import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { keyHint } from '@/utils/ai';
import { parseMcpConnector } from '@/utils/ai-validate';
import { getSession } from '@/utils/auth';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'PUT' && req.method !== 'DELETE') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    const session: ISession = getSession(req);
    const existing = await prisma.mcpConnectors.findFirst({
      select: { id: true, name: true, authToken: true, url: true },
      where: { id, deletedAt: null }
    });
    if (!existing) {
      return res
        .status(404)
        .json({ isSuccess: false, message: 'Connector not found.' });
    }

    if (req.method === 'DELETE') {
      await prisma.mcpConnectors.update({
        where: { id },
        data: { deletedAt: new Date(), authToken: null, lastUpdatedById: session.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Connector ${existing.name} has been deleted.`
      });
    }

    const input = parseMcpConnector(req.body ?? {}, !!existing.authToken);
    if (typeof input === 'string') {
      return res.status(400).json({ isSuccess: false, message: input });
    }
    // A stored token stays with the server it was given for: a new URL needs it again.
    if (existing.authToken && !input.authToken && !input.clearAuthToken && input.url !== existing.url) {
      return res.status(400).json({ isSuccess: false, message: 'The URL changed: enter the token again.' });
    }

    await prisma.mcpConnectors.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        url: input.url,
        transport: input.transport,
        authType: input.authType,
        authHeaderName: input.authHeaderName,
        ...(input.authToken
          ? {
              authToken: encrypt(input.authToken),
              authTokenHint: keyHint(input.authToken)
            }
          : input.clearAuthToken
            ? { authToken: null, authTokenHint: null }
            : {}),
        isActive: input.isActive,
        lastUpdatedById: session.id
      }
    });

    return res
      .status(200)
      .json({ isSuccess: true, message: `Connector ${input.name} has been updated.` });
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
