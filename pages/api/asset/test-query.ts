import { ETemplateError } from '@/enums/template-error-enum';
import { IAssetAPI } from '@/interfaces/core/api';
import { axiosExpress } from '@/utils/axios/client';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IAssetAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const { customerId, fullQuery, threshold } = req.body;
      const { isSuccess, message, udmEventCount }: IAssetAPI = (
        await axiosExpress.post('api/asset/test-query', {
          customerId: customerId,
          fullQuery: fullQuery,
          threshold: threshold
        })
      ).data;

      return res.status(200).json({
        isSuccess: isSuccess,
        message: message,
        udmEventCount: udmEventCount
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
