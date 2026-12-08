import { ETemplateError } from '@/enums/template-error-enum';
import { McpAuthType, McpTransport, testMcpConnector } from '@/utils/ai';
import { decrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    const connector = await prisma.mcpConnectors.findFirst({
      select: {
        url: true,
        transport: true,
        authType: true,
        authHeaderName: true,
        authToken: true
      },
      where: { id, deletedAt: null }
    });
    if (!connector) {
      return res
        .status(404)
        .json({ isSuccess: false, message: 'Connector not found.' });
    }

    const result = await testMcpConnector({
      url: connector.url,
      transport: connector.transport as McpTransport,
      authType: connector.authType as McpAuthType,
      authHeaderName: connector.authHeaderName,
      authToken: connector.authToken ? decrypt(connector.authToken) : null
    });

    await prisma.mcpConnectors.update({
      where: { id },
      data: {
        lastTestedAt: new Date(),
        lastTestSuccess: result.isSuccess,
        lastTestMessage: result.message.slice(0, 1000),
        ...(result.tools && {
          toolCount: result.tools.length,
          tools: JSON.stringify(result.tools.slice(0, 500))
        })
      }
    });

    return res.status(200).json({
      isSuccess: result.isSuccess,
      message: result.message,
      data: { tools: result.tools ?? [] }
    });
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
