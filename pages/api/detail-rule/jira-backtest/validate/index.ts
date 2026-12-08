import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { IDetailRuleJiraValidateAPI } from '@/interfaces/core/api';
import { getSession } from '@/utils/auth';
import { findActiveBypassPassword } from '@/utils/bypass';
import { getTicketInfo } from '@/utils/jira';
import type { NextApiRequest, NextApiResponse } from 'next';

const JIRA_FIELD_CUSTOMER_CODE = 'customfield_14182';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IDetailRuleJiraValidateAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const session: ISession = getSession(req);

    const { jiraTicketKey, customerCode } = req.body;
    if (
      typeof jiraTicketKey !== 'string' ||
      !jiraTicketKey.trim() ||
      typeof customerCode !== 'string' ||
      !customerCode.trim()
    ) {
      return res.status(400).json({
        isSuccess: false,
        message: 'Parameters "jiraTicketKey" and "customerCode" are required.'
      });
    }

    const ticketKey = jiraTicketKey.trim();

    const bypass = await findActiveBypassPassword(ticketKey, session.id);
    if (bypass) {
      return res.status(200).json({
        isSuccess: true,
        message: `Bypass passphrase accepted for '${ticketKey}'.`,
        data: { status: 'bypass' }
      });
    }

    const { exists, customerCode: ticketCustomerCode } = await getTicketInfo(
      ticketKey,
      JIRA_FIELD_CUSTOMER_CODE
    );

    const status = !exists
      ? 'not_found'
      : (ticketCustomerCode ?? '').toUpperCase() !==
          customerCode.trim().toUpperCase()
        ? 'mismatch'
        : 'match';

    return res.status(200).json({
      isSuccess: true,
      message: `Jira ticket '${ticketKey}' validation: ${status}.`,
      data: { status }
    });
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error ? error.message : ETemplateError.err500other
    });
  }
}
