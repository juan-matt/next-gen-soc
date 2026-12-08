import { ETemplateError } from '@/enums/template-error-enum';
import { IDetailRuleAPI } from '@/interfaces/core/api';
import { getChronicleRule } from '@/utils/chronicle';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IDetailRuleAPI>
): Promise<void> {
  if (req.method !== 'PUT') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'PUT') {
      const resourceName: string = Array.isArray(req.query.resourceName)
        ? req.query.resourceName[0]
        : (req.query.resourceName ?? '');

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
        where: { id: id, deletedAt: null }
      });
      if (!customer) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Customer not found.'
        });
      } else if (!customer.chronicle) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Chronicle configuration not found for this customer.'
        });
      }

      const ruleText: string | null = await getChronicleRule(
        customer.chronicle,
        resourceName
      );
      if (!ruleText) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case customer rule was not found in Google SecOps.'
        });
      }

      return res.status(200).json({
        isSuccess: true,
        message: 'Use case customer rule was found in Google SecOps.',
        ruleText: ruleText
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
