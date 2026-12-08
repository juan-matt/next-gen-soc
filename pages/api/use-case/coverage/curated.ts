import { ETemplateError } from '@/enums/template-error-enum';
import { ICuratedCoverageAPI } from '@/interfaces/core/api';
import { createAxiosChronicle } from '@/utils/axios/server';
import prisma from '@/utils/prisma';
import { AxiosResponse } from 'axios';
import type { NextApiRequest, NextApiResponse } from 'next';

interface IChronicleRuleConfig {
  name?: string;
  displayName?: string;
  ruleOwner?: string;
  tags?: string[];
  alertingEnabled?: boolean;
  liveModeEnabled?: boolean;
}

const CURATED_RULE_PAGE_SIZE = 1000;
const GOOGLE_RULE_OWNER = 'GOOGLE';

const TECHNIQUE_TAG_PATTERN = /technique\.(t\d{4}(?:\.\d{3})?)/;

const extractTechniqueCodesFromTags = (tags: string[]): string[] => {
  const codes = new Set<string>();
  for (const tag of tags) {
    const segment = (tag.split('/').pop() ?? tag).toLowerCase();
    const match = segment.match(TECHNIQUE_TAG_PATTERN);
    if (match) codes.add(match[1].toUpperCase());
  }
  return [...codes];
};

const extractTechniqueCodesFromDisplayName = (
  displayName: string
): string[] => {
  const codes = new Set<string>();
  for (const match of displayName.matchAll(/t(\d{4})(?:_(\d{3}))?/gi)) {
    codes.add(match[2] ? `T${match[1]}.${match[2]}` : `T${match[1]}`);
  }
  return [...codes];
};

const isRuleAlerting = (rule: IChronicleRuleConfig): boolean =>
  rule.alertingEnabled === true;
const isRuleLive = (rule: IChronicleRuleConfig): boolean =>
  rule.liveModeEnabled === true;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ICuratedCoverageAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    let { customerId } = req.query;
    if (Array.isArray(customerId)) customerId = customerId[0];
    if (!customerId) {
      return res
        .status(400)
        .json({ isSuccess: false, message: 'Customer ID is required.' });
    }

    const customer = await prisma.customers.findFirst({
      select: {
        name: true,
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
    if (!customer) {
      return res
        .status(404)
        .json({ isSuccess: false, message: 'Customer not found.' });
    }
    if (!customer.chronicle) {
      return res.status(200).json({
        isSuccess: false,
        message: 'Chronicle configuration not found for this customer.'
      });
    }

    const axiosChronicle = await createAxiosChronicle(customer.chronicle);
    const basePath = `/v1alpha/projects/${customer.chronicle.gcpProjectNumber}/locations/${customer.chronicle.region}/instances/${customer.chronicle.gCustomerId}`;

    const allCounts: Record<string, number> = {};
    const alertingCounts: Record<string, number> = {};
    const liveCounts: Record<string, number> = {};
    let totalRules = 0;

    let pageToken: string | undefined = undefined;
    do {
      const {
        data
      }: AxiosResponse<{
        rules?: IChronicleRuleConfig[];
        nextPageToken?: string;
      }> = await axiosChronicle.get(`${basePath}/rules`, {
        params: {
          filter: 'rule_owner:"*"',
          pageSize: CURATED_RULE_PAGE_SIZE,
          view: 'CONFIG_ONLY',
          ...(pageToken ? { pageToken } : {})
        }
      });

      for (const rule of data?.rules ?? []) {
        if ((rule.ruleOwner ?? '').toUpperCase() !== GOOGLE_RULE_OWNER) {
          continue;
        }
        totalRules += 1;

        const tagCodes = extractTechniqueCodesFromTags(rule.tags ?? []);
        const codes =
          tagCodes.length > 0
            ? tagCodes
            : extractTechniqueCodesFromDisplayName(rule.displayName ?? '');
        if (codes.length === 0) continue;

        const alerting = isRuleAlerting(rule);
        const live = isRuleLive(rule);
        let bucket: Record<string, number> | null = null;
        if (alerting && live) bucket = allCounts;
        else if (alerting) bucket = alertingCounts;
        else if (live) bucket = liveCounts;
        if (!bucket) continue;

        for (const code of codes) {
          bucket[code] = (bucket[code] ?? 0) + 1;
        }
      }
      pageToken = data?.nextPageToken ?? undefined;
    } while (pageToken);

    return res.status(200).json({
      isSuccess: true,
      message: `Found ${totalRules} curated rule(s) for ${customer.name}.`,
      data: {
        all: allCounts,
        alerting: alertingCounts,
        live: liveCounts,
        totalRules
      }
    });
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
