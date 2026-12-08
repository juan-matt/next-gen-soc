import { ETemplateError } from '@/enums/template-error-enum';
import { ISession, ISyncChronicleConflict } from '@/interfaces/core';
import { IUseCaseAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import { getChronicleRules } from '@/utils/chronicle';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IUseCaseAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const session: ISession = getSession(req);

    if (req.method === 'POST') {
      const { customerId, dryRun = true, overrideIds = [] } = req.body;

      const normalize: (text: string) => string = (text: string): string =>
        text
          .replace(/\r/g, '')
          .split('\n')
          .map((value: string): string => value.trimEnd())
          .join('\n')
          .trim();

      const customer = await prisma.customers.findFirst({
        select: {
          id: true,
          code: true,
          name: true,
          chronicle: {
            select: {
              gCustomerId: true,
              gcpProjectNumber: true,
              region: true,
              serviceAccount: true
            }
          }
        },
        where: {
          deletedAt: null,
          ...(customerId && { id: customerId })
        }
      });
      if (!customer) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Customer not found.'
        });
      }

      if (dryRun) {
        const items: ISyncChronicleConflict[] = [];
        if (!customer.chronicle) {
          return res.status(200).json({
            isSuccess: true,
            message: 'Chronicle configuration not found for this customer.',
            chronicleSyncItems: items
          });
        }

        const localRules = await prisma.detailRules.findMany({
          select: {
            id: true,
            detection: true,
            detectionDraft: true,
            chronicleResourceName: true,
            rule: {
              select: {
                useCase: {
                  select: { name: true }
                }
              }
            }
          },
          where: {
            deletedAt: null,
            customerId: customer.id
          }
        });
        const matchedLocalIds: Set<string> = new Set();

        const localRulesByDetectionText = new Map(
          localRules
            .filter((rule): boolean => !!rule.detection)
            .map((rule) => [normalize(rule.detection ?? ''), rule])
        );
        const localRulesByDetectionDraftText = new Map(
          localRules
            .filter((rule): boolean => !!rule.detectionDraft)
            .map((rule) => [normalize(rule.detectionDraft ?? ''), rule])
        );

        const remoteRules = await getChronicleRules(customer.chronicle);
        for (const remote of remoteRules) {
          if (!remote.name) continue;
          const normalizedRemote: string = normalize(remote.text ?? '');

          const matchedByDetection =
            localRulesByDetectionText.get(normalizedRemote);
          const matchedByDetectionDraft =
            localRulesByDetectionDraftText.get(normalizedRemote);
          if (matchedByDetection) {
            matchedLocalIds.add(matchedByDetection.id);
          } else if (matchedByDetectionDraft) {
            matchedLocalIds.add(matchedByDetectionDraft.id);
            items.push({
              type: 'pending',
              chronicleResourceName: remote.name,
              ruleName: remote.displayName,
              detailRuleId: matchedByDetectionDraft.id,
              customerId: customer.id,
              customerCode: customer.code,
              customerName: customer.name,
              localRule: matchedByDetectionDraft,
              remoteRule: remote
            });
          } else {
            const linkedByResourceName = localRules.find(
              (rule): boolean => rule.chronicleResourceName === remote.name
            );
            if (linkedByResourceName)
              matchedLocalIds.add(linkedByResourceName.id);
            items.push({
              type: linkedByResourceName ? 'conflict' : 'missing',
              chronicleResourceName: remote.name,
              ruleName: remote.displayName,
              ...(linkedByResourceName && {
                detailRuleId: linkedByResourceName.id
              }),
              customerId: customer.id,
              customerCode: customer.code,
              customerName: customer.name,
              ...(linkedByResourceName && {
                localRule: linkedByResourceName
              }),
              remoteRule: remote
            });
          }
        }

        for (const local of localRules) {
          if (matchedLocalIds.has(local.id)) continue;
          if (!local.detection && !local.detectionDraft) continue;

          const ruleName: string =
            local.rule?.useCase?.name ??
            local.chronicleResourceName ??
            local.id;

          items.push({
            type: 'over',
            chronicleResourceName: local.chronicleResourceName ?? '',
            ruleName: ruleName,
            detailRuleId: local.id,
            customerId: customer.id,
            customerCode: customer.code,
            customerName: customer.name,
            localRule: local
          });
        }
        return res.status(200).json({
          isSuccess: true,
          message: `${items.length} rule(s) found from Google SecOps.`,
          chronicleSyncItems: items
        });
      }

      let skippedCount: number = 0;
      let missedCount: number = 0;
      for (const overrideId of overrideIds) {
        const detailRule = await prisma.detailRules.findFirst({
          select: {
            chronicleResourceName: true,
            customer: {
              select: {
                id: true,
                code: true,
                name: true,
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
          where: { id: overrideId, deletedAt: null }
        });
        if (
          !detailRule?.chronicleResourceName ||
          !detailRule.customer?.chronicle
        ) {
          skippedCount += 1;
          continue;
        }

        const remoteRules = await getChronicleRules(
          detailRule.customer.chronicle
        );
        const remoteRule = remoteRules.find(
          (rule): boolean => rule.name === detailRule.chronicleResourceName
        );
        if (!remoteRule?.text) {
          missedCount += 1;
          continue;
        }

        await prisma.detailRules.update({
          data: {
            detection: remoteRule.text,
            lastUpdatedById: session.id!
          },
          where: { id: overrideId }
        });
      }
      return res.status(200).json({
        isSuccess: true,
        message: `${overrideIds.length} rule(s) synced from Google SecOps, ${skippedCount} skipped, ${missedCount} missed.`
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
