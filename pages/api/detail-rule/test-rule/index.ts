import { ETemplateError } from '@/enums/template-error-enum';
import { IDetailRuleTestAPI } from '@/interfaces/core/api';
import { testRule } from '@/utils/chronicle';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IDetailRuleTestAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const { customerId, detection, startTime, endTime } = req.body;
    if (
      typeof customerId !== 'string' ||
      typeof detection !== 'string' ||
      typeof startTime !== 'string' ||
      typeof endTime !== 'string'
    ) {
      return res.status(200).json({
        isSuccess: false,
        message:
          'Parameters "customerId", "detection", "startTime", and "endTime" are required.'
      });
    }

    const parsedStartTime: Date = new Date(startTime);
    const parsedEndTime: Date = new Date(endTime);
    if (
      isNaN(parsedStartTime.getTime()) ||
      isNaN(parsedEndTime.getTime()) ||
      parsedStartTime >= parsedEndTime
    ) {
      return res.status(200).json({
        isSuccess: false,
        message: 'Parameter "startTime" must be a date before "endTime".'
      });
    }

    const customer = await prisma.customers.findFirst({
      select: {
        chronicle: {
          select: {
            gCustomerId: true,
            gcpProjectNumber: true,
            region: true,
            serviceAccount: true
          }
        }
      },
      where: { id: customerId, deletedAt: null }
    });
    if (!customer?.chronicle) {
      return res.status(200).json({
        isSuccess: false,
        message: 'Chronicle configuration not found for this customer.'
      });
    }

    const result = await testRule(
      customer.chronicle,
      detection,
      parsedStartTime,
      parsedEndTime
    );

    if (result.status === 'error') {
      return res.status(200).json({
        isSuccess: false,
        message: `Rule test failed: ${result.error}`
      });
    }

    return res.status(200).json({
      isSuccess: true,
      message: 'Rule was tested successfully.',
      endTime: result.endTime,
      detections: result.detections
    });
  } catch (error) {
    return res.status(200).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
