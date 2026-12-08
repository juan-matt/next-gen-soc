import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import {
  IChronicleConfigurationAPI,
  IChronicleRuleStatusAPI,
  IDetailRuleAPI
} from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import {
  getChronicleConfiguration,
  getChronicleRuleStatus
} from '@/utils/chronicle';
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
      const chronicleConfiguration: IChronicleConfigurationAPI =
        await getChronicleConfiguration(id);
      if (!chronicleConfiguration.isSuccess) {
        return res.status(422).json({
          isSuccess: false,
          message: chronicleConfiguration.message
        });
      }

      const chronicleRuleStatus: IChronicleRuleStatusAPI =
        await getChronicleRuleStatus(
          chronicleConfiguration.data!.chronicle!,
          chronicleConfiguration.data!.chronicleResourceName!
        );
      if (!chronicleRuleStatus.isSuccess) {
        return res.status(500).json({
          isSuccess: false,
          message: 'Failed to fetch rule status.'
        });
      }

      await prisma.detailRules.update({
        data: {
          chronicleLiveStatus: chronicleRuleStatus.data!.liveStatus ?? null,
          chronicleAlerting: chronicleRuleStatus.data!.alerting ?? null,
          chronicleArchive: chronicleRuleStatus.data!.archive ?? null,
          lastUpdatedById: session.id!
        },
        where: { id: chronicleConfiguration.data!.id! }
      });

      return res.status(200).json({
        isSuccess: true,
        message:
          'Use case customer rule status has been refreshed from Google SecOps.'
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
