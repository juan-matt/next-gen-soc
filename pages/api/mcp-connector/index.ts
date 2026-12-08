import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { keyHint } from '@/utils/ai';
import { parseMcpConnector } from '@/utils/ai-validate';
import { getSession } from '@/utils/auth';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

// Fields safe to return to the browser (never the encrypted token itself).
const MCP_CONNECTOR_SELECT = {
  id: true,
  name: true,
  description: true,
  url: true,
  transport: true,
  authType: true,
  authHeaderName: true,
  authTokenHint: true,
  isActive: true,
  lastTestedAt: true,
  lastTestSuccess: true,
  lastTestMessage: true,
  toolCount: true,
  tools: true,
  createdAt: true,
  updatedAt: true
} as const;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const rows = await prisma.mcpConnectors.findMany({
        select: MCP_CONNECTOR_SELECT,
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' }
      });
      const data = rows.map((row) => {
        let tools: string[] = [];
        try {
          tools = row.tools ? JSON.parse(row.tools) : [];
        } catch {}
        return { ...row, tools };
      });
      return res.status(200).json({
        isSuccess: true,
        message: `Found ${data.length} connector(s).`,
        data
      });
    }

    const session: ISession = getSession(req);
    const input = parseMcpConnector(req.body ?? {}, false);
    if (typeof input === 'string') {
      return res.status(400).json({ isSuccess: false, message: input });
    }

    await prisma.mcpConnectors.create({
      data: {
        name: input.name,
        description: input.description,
        url: input.url,
        transport: input.transport,
        authType: input.authType,
        authHeaderName: input.authHeaderName,
        authToken: input.authToken ? encrypt(input.authToken) : null,
        authTokenHint: input.authToken ? keyHint(input.authToken) : null,
        isActive: input.isActive,
        createdById: session.id,
        lastUpdatedById: session.id
      }
    });

    return res
      .status(201)
      .json({ isSuccess: true, message: `Connector ${input.name} has been added.` });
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
