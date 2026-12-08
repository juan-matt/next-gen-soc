import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { IDetailRuleAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import { getChronicleResourceName } from '@/utils/chronicle';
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
    const session: ISession = getSession(req);

    if (req.method === 'PUT') {
      const rule = await prisma.detailRules.findFirst({
        select: {
          id: true,
          detection: true,
          chronicleResourceName: true,
          customer: {
            select: {
              chronicle: {
                select: {
                  gCustomerId: true,
                  gcpProjectNumber: true,
                  region: true,
                  serviceAccount: true
                }
              }
            }
          }
        },
        where: { id: id, deletedAt: null }
      });
      if (!rule) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case customer rule not found.'
        });
      }

      if (rule.chronicleResourceName) {
        await prisma.detailRules.update({
          data: {
            chronicleResourceName: null,
            chronicleLiveStatus: null,
            chronicleAlerting: null,
            chronicleArchive: null,
            lastUpdatedById: session.id!
          },
          where: { id: rule.id }
        });
        return res.status(200).json({
          isSuccess: true,
          message:
            'Use case customer rule has been unlinked from Google SecOps.'
        });
      }

      if (!rule.customer?.chronicle) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Chronicle configuration not found for this customer.'
        });
      }

      const displayName: string | null =
        rule.detection?.match(/^\s*rule\s+([A-Za-z_][A-Za-z0-9_]*)/m)?.[1] ??
        null;
      if (!displayName) {
        return res.status(422).json({
          isSuccess: false,
          message:
            'Failed to extract use case customer rule name from detection.'
        });
      }

      const resourceName: string | null = await getChronicleResourceName(
        rule.customer.chronicle,
        displayName
      );
      if (!resourceName) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Use case customer rule was not found in Google SecOps.'
        });
      }

      await prisma.detailRules.update({
        data: {
          chronicleResourceName: resourceName,
          lastUpdatedById: session.id!
        },
        where: { id: rule.id }
      });

      return res.status(200).json({
        isSuccess: true,
        message: 'Use case customer rule has been linked to Google SecOps.',
        chronicleResourceName: resourceName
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
