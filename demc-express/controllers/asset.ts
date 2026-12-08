import { IChronicle } from '%/interfaces/core';
import { executeUDMQuery } from '%/utils/chronicle';
import prisma from '%/utils/prisma';
import {
  Request as ExpressRequest,
  Response as ExpressResponse
} from 'express';

const extractQueryErrorMessage = (detail: string): string => {
  const fallback = 'Please check your query syntax.';
  const jsonStart = detail.indexOf('{');
  if (jsonStart === -1) return fallback;
  try {
    const parsed = JSON.parse(detail.slice(jsonStart));
    const message = parsed?.error?.message;
    return typeof message === 'string' && message.length > 0
      ? message
      : fallback;
  } catch {
    return fallback;
  }
};

export const handleAssetTestQuery = async (
  req: ExpressRequest,
  res: ExpressResponse
): Promise<void> => {
  try {
    const { customerId, fullQuery, threshold } = req.body;
    if (
      typeof customerId !== 'string' ||
      typeof fullQuery !== 'string' ||
      typeof threshold !== 'number'
    ) {
      res.status(400).json({
        isSuccess: false,
        message:
          'Parameters "customerId", "fullQuery", and "threshold" are required.'
      });
      return;
    }

    const chronicle: IChronicle | null = await prisma.chronicles.findFirst({
      select: {
        name: true,
        gCustomerId: true,
        gcpProjectNumber: true,
        region: true,
        serviceAccount: true
      },
      where: { customerId: customerId, deletedAt: null }
    });
    if (!chronicle) {
      res.status(404).json({
        isSuccess: false,
        message: 'Chronicle configuration not found for this customer.'
      });
      return;
    }

    const endTime = new Date();
    const startTime = new Date(
      endTime.getTime() - Number(threshold) * 60 * 60 * 1000
    );
    const udmResult = await executeUDMQuery(
      chronicle,
      fullQuery,
      startTime,
      endTime
    );

    if (udmResult.status === 'error') {
      if (udmResult.statusCode === 400) {
        res.status(200).json({
          isSuccess: false,
          message: `Invalid query. ${extractQueryErrorMessage(udmResult.error)}`
        });
        return;
      }
      res.status(200).json({
        isSuccess: false,
        message: `Asset test execution failed.`
      });
      return;
    }

    res.status(200).json({
      isSuccess: true,
      message: 'Asset test executed successfully.',
      udmEventCount: udmResult.events.length
    });
  } catch (error) {
    res.status(500).json({
      isSuccess: false,
      message: 'An unexpected error occurred.'
    });
  }
};
