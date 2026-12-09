import { ETemplateError } from '@/enums/template-error-enum';
import { ITicketRecordAPI } from '@/interfaces/core/api';
import { getJiraConfig } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ITicketRecordAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const ticketRecords = await prisma.ticketRecords.findMany({
        select: {
          id: true,

          soarCaseId: true,
          soarCaseName: true,
          soarTags: true,
          soarEnvironment: true,
          soarAssignee: true,
          soarCreatedAt: true,

          jiraTicketKey: true,
          jiraSummary: true,
          jiraCaseId: true,
          jiraStatus: true,
          jiraAssignee: true,
          jiraTTD: true,
          jiraTTR: true,
          jiraFirstEvent: true,
          jiraFirstAlert: true,
          jiraCreatedAt: true,

          isSync: true,
          isSyncCompletely: true,

          emailSent: true,
          emailSentAt: true,

          isClosed: true,

          createdAt: true,
          updatedAt: true
        },
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' }
      });
      // Site of the Jira connection (Admin > Integrations or JIRA_URL), for ticket links.
      const jira = await getJiraConfig().catch(() => null);
      return res.status(200).json({
        isSuccess: true,
        message: `Found ${ticketRecords.length} ticket record(s).`,
        data: ticketRecords,
        jiraUrl: jira?.url ?? null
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
