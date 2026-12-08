import { IChronicle } from '%/interfaces/core';
import { deployPendingRules } from '%/scheduler/detection-engineering';
import { verifyDetection } from '%/utils/chronicle';
import prisma from '%/utils/prisma';
import {
  Request as ExpressRequest,
  Response as ExpressResponse
} from 'express';

export const handleDeployPendingRule = async (
  req: ExpressRequest,
  res: ExpressResponse
): Promise<void> => {
  try {
    const { id, userId } = req.query;
    if (typeof id !== 'string' || typeof userId !== 'string') {
      res.status(400).json({
        isSuccess: false,
        message: 'Parameters "id" and "userId" are required.'
      });
      return;
    }

    const isSuccess = await deployPendingRules(id, userId);
    res.status(200).json({
      isSuccess: isSuccess,
      message: isSuccess
        ? 'Rule deployed successfully.'
        : 'Rule deployment failed.'
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      isSuccess: false,
      message: 'An unexpected error occurred.'
    });
  }
};

export const handleVerifyRule = async (
  req: ExpressRequest,
  res: ExpressResponse
): Promise<void> => {
  try {
    const { customerId, detection } = req.body;
    if (typeof customerId !== 'string' || typeof detection !== 'string') {
      res.status(400).json({
        isSuccess: false,
        message: 'Parameters "customerId" and "detection" are required.'
      });
      return;
    }

    const customer = await prisma.customers.findFirst({
      select: {
        chronicle: {
          select: {
            name: true,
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
      res.status(404).json({
        isSuccess: false,
        message: 'Chronicle configuration not found for this customer.'
      });
      return;
    }

    const result = await verifyDetection(
      customer.chronicle as IChronicle,
      detection
    );

    res.status(200).json({
      isSuccess: true,
      message: result.isValid
        ? 'Detection verified successfully.'
        : result.error
          ? `The rule could not be checked: ${result.error}`
          : 'Detection verification failed.',
      isValid: result.isValid,
      diagnostics: result.diagnostics
    });
  } catch (error) {
    res.status(500).json({
      isSuccess: false,
      message: 'An unexpected error occurred.'
    });
  }
};
