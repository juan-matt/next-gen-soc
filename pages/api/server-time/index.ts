import { ETemplateError } from '@/enums/template-error-enum';
import type { IServerTimeAPI } from '@/interfaces/core/api';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IServerTimeAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const currentTime = new Date();
      return res.status(200).json({
        isSuccess: true,
        message: 'Server time retrieved.',
        data: currentTime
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
