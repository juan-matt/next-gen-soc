import { ETemplateError } from '@/enums/template-error-enum';
import { IBroadcastPreviewAPI } from '@/interfaces/core/api';
import {
  isBroadcastBodyEmpty,
  sanitizeBroadcastBody
} from '@/utils/mail/sanitize';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IBroadcastPreviewAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const { body } = req.body;
    if (typeof body !== 'string') {
      return res
        .status(400)
        .json({ isSuccess: false, message: 'Broadcast email is required.' });
    }

    const html: string = sanitizeBroadcastBody(body);

    return res.status(200).json({
      isSuccess: true,
      message: 'Broadcast preview has been generated.',
      data: { html: html, isEmpty: isBroadcastBodyEmpty(html) }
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
