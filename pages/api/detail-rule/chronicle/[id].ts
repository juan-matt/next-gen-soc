import { ETemplateError } from '@/enums/template-error-enum';
import { IChronicleRuleStatus, ISession } from '@/interfaces/core';
import {
  IChronicleConfigurationAPI,
  IChronicleRuleStatusAPI,
  IDetailRuleAPI
} from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import {
  getChronicleConfiguration,
  updateChronicleRuleStatus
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
      const { liveStatus, alerting, archive } = req.body;

      const ruleStatus: IChronicleRuleStatus = {};
      if (typeof liveStatus === 'boolean') ruleStatus.liveStatus = liveStatus;
      if (typeof alerting === 'boolean') ruleStatus.alerting = alerting;
      // The only write AgenticSOC may make to Google SecOps: turning a rule's
      // live / alerting on or off. Archiving stays read-only.
      if (typeof archive === 'boolean' && process.env.CHRONICLE_ALLOW_WRITES !== 'true') {
        return res.status(403).json({
          isSuccess: false,
          message: 'Google SecOps is read-only for AgenticSOC except live / alerting: archive the rule in Google SecOps itself, then sync.'
        });
      }
      if (typeof archive === 'boolean') ruleStatus.archive = archive;

      if (Object.keys(ruleStatus).length === 0) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Use case customer rule status has no changes to update.'
        });
      }

      const chronicleConfiguration: IChronicleConfigurationAPI =
        await getChronicleConfiguration(id);
      if (!chronicleConfiguration.isSuccess) {
        return res.status(422).json({
          isSuccess: false,
          message: chronicleConfiguration.message
        });
      }

      const chronicleRuleStatus: IChronicleRuleStatusAPI =
        await updateChronicleRuleStatus(
          chronicleConfiguration.data!.chronicle!,
          chronicleConfiguration.data!.chronicleResourceName!,
          ruleStatus
        );
      if (!chronicleRuleStatus.isSuccess) {
        return res.status(500).json({
          isSuccess: false,
          message:
            'Failed to update rule status. Please sync the use case customer rule status first.'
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
        message: 'Use case customer rule status has been synced to Google SecOps.'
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
