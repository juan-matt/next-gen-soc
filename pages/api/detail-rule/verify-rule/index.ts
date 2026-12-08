import { ETemplateError } from '@/enums/template-error-enum';
import { IDetailRuleAPI } from '@/interfaces/core/api';
import { axiosExpress } from '@/utils/axios/client';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IDetailRuleAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const { customerId, detection } = req.body;

      const { isSuccess, message, isValid, diagnostics }: IDetailRuleAPI = (
        await axiosExpress.post('api/detection-engineering/verify-rule', {
          customerId: customerId,
          detection: detection
        })
      ).data;

      return res.status(200).json({
        isSuccess: isSuccess,
        message: message,
        isValid: isValid,
        diagnostics: diagnostics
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
