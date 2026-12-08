import { ETemplateError } from '@/enums/template-error-enum';
import { AiProviderType, testAiProvider } from '@/utils/ai';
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
    const provider = await prisma.aiProviders.findFirst({
      select: { provider: true, baseUrl: true, apiKey: true, model: true },
      where: { id, deletedAt: null }
    });
    if (!provider) {
      return res
        .status(404)
        .json({ isSuccess: false, message: 'Provider not found.' });
    }

    const result = await testAiProvider({
      provider: provider.provider as AiProviderType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey ? decrypt(provider.apiKey) : null,
      model: provider.model
    });

    await prisma.aiProviders.update({
      where: { id },
      data: {
        lastTestedAt: new Date(),
        lastTestSuccess: result.isSuccess,
        lastTestMessage: result.message.slice(0, 1000)
      }
    });

    return res.status(200).json({
      isSuccess: result.isSuccess,
      message: result.message,
      data: { models: result.models ?? [] }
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
