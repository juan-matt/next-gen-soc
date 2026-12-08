import { ETemplateError } from '@/enums/template-error-enum';
import { IRuleBacktestStats } from '@/interfaces/core';
import { IDetailRuleJiraBacktestAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import {
  attachFileToTicket,
  getTicketCustomerCode,
  updateTicketFields
} from '@/utils/jira';
import type { NextApiRequest, NextApiResponse } from 'next';

const JIRA_FIELD_DEPLOYED_DETECTION = 'customfield_14180';
const JIRA_FIELD_CUSTOMER_CODE = 'customfield_14182';
const JIRA_FIELD_DETECTION_BACKTEST = 'customfield_14183';

export const config = {
  api: { bodyParser: { sizeLimit: '8mb' } }
};

const isValidStats = (stats: unknown): stats is IRuleBacktestStats => {
  if (typeof stats !== 'object' || stats === null) return false;
  const candidate = stats as Record<string, unknown>;
  return (
    typeof candidate.totalDetection === 'number' &&
    typeof candidate.averagePerDay === 'number' &&
    typeof candidate.peakPerDay === 'number'
  );
};

const dataUrlToBuffer = (dataUrl: string): Buffer | null => {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  if (!base64 || base64 === dataUrl) return null;
  try {
    return Buffer.from(base64, 'base64');
  } catch {
    return null;
  }
};

const attachChartImage = async (
  ticketKey: string,
  filename: string,
  chartImage?: string | null
): Promise<string | null> => {
  if (!chartImage) return null;
  const buffer = dataUrlToBuffer(chartImage);
  if (!buffer) return null;
  const isAttached = await attachFileToTicket(ticketKey, filename, buffer);
  return isAttached ? filename : null;
};

const formatStats = (stats: IRuleBacktestStats): string =>
  [
    `*Total Detection :* ${stats.totalDetection}`,
    `*Average Detection per-Day :* ${stats.averagePerDay}`,
    `*Peak Detection in a Day :* ${stats.peakPerDay}`
  ].join('\n');

const formatImage = (filename: string | null): string =>
  filename ? `\n\n!${filename}|width=600!` : '';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IDetailRuleJiraBacktestAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    getSession(req);

    const {
      jiraTicketKey,
      customerCode,
      detection,
      timeRange,
      proposed,
      existing
    } = req.body;
    if (
      typeof jiraTicketKey !== 'string' ||
      !jiraTicketKey.trim() ||
      typeof customerCode !== 'string' ||
      !customerCode.trim() ||
      typeof detection !== 'string' ||
      !detection.trim() ||
      typeof timeRange !== 'string' ||
      !isValidStats(proposed) ||
      (existing != null && !isValidStats(existing))
    ) {
      return res.status(400).json({
        isSuccess: false,
        message:
          'Parameters "jiraTicketKey", "customerCode", "detection", "timeRange", and "proposed" are required.'
      });
    }

    const ticketKey = jiraTicketKey.trim();

    const ticketCustomerCode = await getTicketCustomerCode(
      ticketKey,
      JIRA_FIELD_CUSTOMER_CODE
    );
    if (
      ticketCustomerCode === null ||
      ticketCustomerCode.toUpperCase() !== customerCode.trim().toUpperCase()
    ) {
      return res.status(400).json({
        isSuccess: false,
        message: `Customer code mismatch: Jira ticket '${ticketKey}' has customer code '${
          ticketCustomerCode ?? '-'
        }', expected '${customerCode.trim()}'.`
      });
    }

    const timestamp = Date.now();
    const isUpdate = existing != null;

    let backtest: string;
    if (isUpdate) {
      const beforeFilename = await attachChartImage(
        ticketKey,
        `backtest-before-${timestamp}.png`,
        (existing as IRuleBacktestStats).chartImage
      );
      const afterFilename = await attachChartImage(
        ticketKey,
        `backtest-after-${timestamp}.png`,
        (proposed as IRuleBacktestStats).chartImage
      );
      backtest =
        `*Time Range:* ${timeRange}\n\n` +
        `*BEFORE:*\n${formatStats(existing as IRuleBacktestStats)}` +
        `${formatImage(beforeFilename)}\n\n` +
        `*AFTER:*\n${formatStats(proposed as IRuleBacktestStats)}` +
        `${formatImage(afterFilename)}`;
    } else {
      const filename = await attachChartImage(
        ticketKey,
        `backtest-${timestamp}.png`,
        (proposed as IRuleBacktestStats).chartImage
      );
      backtest =
        `*Time Range:* ${timeRange}\n` +
        `${formatStats(proposed as IRuleBacktestStats)}` +
        `${formatImage(filename)}`;
    }

    const { isSuccess, message } = await updateTicketFields(ticketKey, {
      [JIRA_FIELD_DEPLOYED_DETECTION]: `{code}\n${detection.trim()}\n{code}`,
      [JIRA_FIELD_DETECTION_BACKTEST]: backtest
    });

    return res.status(200).json({
      isSuccess,
      message: isSuccess
        ? `Jira ticket '${ticketKey}' backtest fields have been updated.`
        : message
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
