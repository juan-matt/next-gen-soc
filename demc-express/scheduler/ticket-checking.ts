import { ISOARCase } from '%/interfaces/core';
import { getTicketDetail } from '%/utils/jira';
import {
  fetchSentEmails,
  getTicketEmailStatus,
  ISentTicketEmail
} from '%/utils/mail/ticket-search';
import prisma from '%/utils/prisma';
import { getSOARCasesWithTags } from '%/utils/soar';
import cron from 'node-cron';

const SYNC_WINDOW_MS = 60 * 60 * 1000;
const RETENTION_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

const COMPLETED_TICKET_FILTER = {
  isSync: true,
  isSyncCompletely: true,
  emailSent: true,
  isClosed: true
};

const isValidDate = (value: Date | null | undefined): value is Date =>
  value instanceof Date && !isNaN(value.getTime());

const isTicketRecordComplete = (record: {
  isSync: boolean;
  isSyncCompletely: boolean;
  emailSent: boolean;
  isClosed: boolean;
}): boolean =>
  record.isSync &&
  record.isSyncCompletely &&
  record.emailSent &&
  record.isClosed;

export interface ISyncTicketResult {
  isFound: boolean;
  isEmailLookupFailed: boolean;
}

export const syncTicketRecords = async (
  soarCreatedAt?: Date,
  soarCaseId?: string,
  soarEnvironment?: string
): Promise<ISyncTicketResult> => {
  const startTime = soarCreatedAt ?? new Date(Date.now() - SYNC_WINDOW_MS);
  const endTime = new Date();

  const cases = await getSOARCasesWithTags(
    startTime,
    endTime,
    soarCaseId,
    soarEnvironment
  );
  if (cases.length === 0) {
    console.log('[TICKET] Success - No SOAR cases found.');
    return { isFound: false, isEmailLookupFailed: false };
  }
  console.log(`[TICKET] Info - Fetched '${cases.length}' SOAR case(s).`);

  const jiraTicketKeys = cases.flatMap(
    (soarCase: ISOARCase): string[] => soarCase.soarTags ?? []
  );
  const existingTicketRecords = await prisma.ticketRecords.findMany({
    select: {
      id: true,
      jiraTicketKey: true,
      jiraStatus: true,
      isSync: true,
      isSyncCompletely: true,
      isClosed: true,
      emailSent: true,
      emailSentAt: true
    },
    where: {
      jiraTicketKey: { in: jiraTicketKeys },
      deletedAt: null
    }
  });
  const existingTicketMap = new Map(
    existingTicketRecords.map((record) => [record.jiraTicketKey, record])
  );

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let isEmailLookupFailed = false;

  for (const soarCase of cases) {
    const jiraTicketKey = (soarCase?.soarTags ?? [])[0] ?? '';
    if (!jiraTicketKey) {
      console.log(
        `[TICKET] Info - Skipped SOAR '${soarCase.soarCaseId}' ('${soarCase.soarEnvironment}') - No JIRA ticket key.`
      );
      continue;
    }
    const existingTicket = existingTicketMap.get(jiraTicketKey) ?? null;
    if (existingTicket && isTicketRecordComplete(existingTicket)) continue;

    if (existingTicket) {
      console.log(`[TICKET] Info - Re-checking ticket '${jiraTicketKey}'.`);
    }

    const ticketDetail = await getTicketDetail(jiraTicketKey);
    const isSync =
      ticketDetail.jiraCaseId != null &&
      ticketDetail.jiraCaseId === soarCase.soarCaseId;
    const isSyncCompletely =
      isSync &&
      ticketDetail.jiraSummary != null &&
      ticketDetail.jiraSummary.includes(soarCase.soarCaseId ?? '') &&
      ticketDetail.jiraSummary
        .toLowerCase()
        .includes((soarCase.soarCaseName ?? '').toLowerCase()) &&
      ticketDetail.jiraAssignee != null &&
      ticketDetail.jiraAssignee === soarCase.soarAssignee;

    const updatedTicketDetail = {
      soarCaseId: soarCase.soarCaseId ?? '',
      soarCaseName: soarCase.soarCaseName ?? '',
      soarTags: jiraTicketKey,
      soarEnvironment: soarCase.soarEnvironment ?? '',
      soarAssignee: soarCase.soarAssignee ?? '',
      soarCreatedAt: soarCase.soarCreatedAt ?? null,

      jiraTicketKey: jiraTicketKey,
      jiraSummary: ticketDetail.jiraSummary ?? '',
      jiraCaseId: ticketDetail.jiraCaseId ?? '',
      jiraStatus: ticketDetail.jiraStatus ?? '',
      jiraAssignee: ticketDetail.jiraAssignee ?? '',
      jiraTTD: ticketDetail.jiraTTD ?? '',
      jiraTTR: ticketDetail.jiraTTR ?? '',
      jiraFirstEvent: ticketDetail.jiraFirstEvent ?? null,
      jiraFirstAlert: ticketDetail.jiraFirstAlert ?? null,
      jiraCreatedAt: ticketDetail.jiraCreatedAt ?? null,

      isSync: isSync,
      isSyncCompletely: isSyncCompletely
    };

    const isClosedStatus =
      ticketDetail.jiraStatus != null &&
      ['FALSE POSITIVE', 'DUPLICATE', 'CANCELLED', 'MAINTANANCE'].includes(
        ticketDetail.jiraStatus.toUpperCase()
      );
    if (isClosedStatus) {
      const closedEmailSentAt = existingTicket?.emailSentAt ?? new Date();
      await prisma.ticketRecords.upsert({
        where: {
          id: existingTicket?.id ?? ''
        },
        update: {
          ...updatedTicketDetail,

          emailSent: true,
          emailSentAt: closedEmailSentAt,

          isClosed: true
        },
        create: {
          ...updatedTicketDetail,

          emailSent: true,
          emailSentAt: closedEmailSentAt,

          isClosed: true
        }
      });
      skippedCount++;
      console.log(
        `[TICKET] Info - Skipped SOAR '${soarCase.soarCaseId}' ('${soarCase.soarEnvironment}') → JIRA '${jiraTicketKey}' (status: '${ticketDetail.jiraStatus}').`
      );
      continue;
    }

    const sentAfter = isValidDate(ticketDetail.jiraCreatedAt)
      ? ticketDetail.jiraCreatedAt
      : startTime;

    let sentEmails: ISentTicketEmail[] = [];
    try {
      sentEmails = await fetchSentEmails(sentAfter, jiraTicketKey);
    } catch (error) {
      isEmailLookupFailed = true;
      console.error(
        `[TICKET] Unexpected error - Failed to fetch sent emails for '${jiraTicketKey}'.`,
        error
      );
    }
    console.log(
      `[TICKET] Info - Fetched '${sentEmails.length}' sent email(s) for '${jiraTicketKey}'.`
    );

    const ticketEmailStatus = getTicketEmailStatus(sentEmails, jiraTicketKey);

    const emailSent =
      (existingTicket?.emailSent ?? false) || ticketEmailStatus.emailSent;
    const emailSentAt =
      existingTicket?.emailSentAt ?? ticketEmailStatus.emailSentAt;
    const isClosed =
      (existingTicket?.isClosed ?? false) || ticketEmailStatus.isClosed;

    await prisma.ticketRecords.upsert({
      where: {
        id: existingTicket?.id ?? ''
      },
      update: {
        ...updatedTicketDetail,

        emailSent: emailSent,
        emailSentAt: emailSentAt,

        isClosed: isClosed
      },
      create: {
        ...updatedTicketDetail,

        emailSent: emailSent,
        emailSentAt: emailSentAt,

        isClosed: isClosed
      }
    });

    if (existingTicket) {
      updatedCount++;
      console.log(
        `[TICKET] Info - Updated SOAR '${soarCase.soarCaseId}' ('${soarCase.soarEnvironment}') → JIRA '${jiraTicketKey}' (status: '${ticketDetail.jiraStatus}', sync: '${isSync}', syncCompletely: '${isSyncCompletely}', emailSent: '${emailSent}').`
      );
    } else {
      createdCount++;
      console.log(
        `[TICKET] Info - Created SOAR '${soarCase.soarCaseId}' ('${soarCase.soarEnvironment}') → JIRA '${jiraTicketKey}' (status: '${ticketDetail.jiraStatus}', sync: '${isSync}', syncCompletely: '${isSyncCompletely}', emailSent: '${emailSent}').`
      );
    }
  }

  console.log(
    `[TICKET] Success - '${createdCount}' created, '${updatedCount}' updated, '${skippedCount}' skipped.`
  );
  return { isFound: true, isEmailLookupFailed: isEmailLookupFailed };
};

export const runSyncTicketRecords = (): void => {
  cron.schedule(
    '*/10 * * * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting sync ticket records...');
      try {
        await syncTicketRecords();
      } catch (error) {
        console.error('[TICKET] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log('[CRON] Sync ticket records scheduled - runs every 10 minutes.');
};

export interface ISyncTicketTarget {
  soarCaseId: string;
  soarEnvironment: string;
  soarCreatedAt: Date | null;
}

export interface ISyncTicketBatchResult {
  syncedCount: number;
  notFoundCount: number;
  isEmailLookupFailed: boolean;
}

export const syncTicketRecordsBatch = async (
  targets: ISyncTicketTarget[]
): Promise<ISyncTicketBatchResult> => {
  if (targets.length === 0) {
    return { syncedCount: 0, notFoundCount: 0, isEmailLookupFailed: false };
  }

  let syncedCount = 0;
  let notFoundCount = 0;
  let isEmailLookupFailed = false;
  for (const target of targets) {
    const result = await syncTicketRecords(
      target.soarCreatedAt ?? undefined,
      target.soarCaseId,
      target.soarEnvironment
    );
    if (result.isFound) syncedCount++;
    else notFoundCount++;
    if (result.isEmailLookupFailed) isEmailLookupFailed = true;
  }

  return {
    syncedCount: syncedCount,
    notFoundCount: notFoundCount,
    isEmailLookupFailed: isEmailLookupFailed
  };
};

const syncOpenTicketRecords = async (): Promise<void> => {
  const incompleteRecords = await prisma.ticketRecords.findMany({
    select: {
      soarCaseId: true,
      soarEnvironment: true,
      soarCreatedAt: true
    },
    where: {
      deletedAt: null,
      NOT: COMPLETED_TICKET_FILTER
    }
  });
  console.log(
    `[TICKET] Info - Found '${incompleteRecords.length}' incomplete ticket(s) to re-sync.`
  );
  if (incompleteRecords.length === 0) return;

  const { syncedCount, notFoundCount, isEmailLookupFailed } =
    await syncTicketRecordsBatch(incompleteRecords);
  if (isEmailLookupFailed) {
    console.warn(
      '[TICKET] Warning - Re-sync ran without Mailtrap data, email flags may be stale.'
    );
  }
  console.log(
    `[TICKET] Success - Re-synced '${syncedCount}' incomplete ticket(s), '${notFoundCount}' not found in SOAR.`
  );
};

export const runSyncOpenTicketRecords = (): void => {
  cron.schedule(
    '0 0 * * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting re-sync open ticket records...');
      try {
        await syncOpenTicketRecords();
      } catch (error) {
        console.error('[TICKET] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log(
    '[CRON] Re-sync open ticket records scheduled - runs daily at 00:00 WIB.'
  );
};

const deleteCompletedTicketRecords = async (): Promise<void> => {
  const retentionCutoff = new Date(Date.now() - RETENTION_WINDOW_MS);
  const result = await prisma.ticketRecords.deleteMany({
    where: {
      ...COMPLETED_TICKET_FILTER,
      createdAt: { lte: retentionCutoff }
    }
  });
  console.log(
    `[TICKET] Success - Deleted '${result.count}' completed ticket record(s) created on or before '${retentionCutoff.toISOString()}'.`
  );
};

export const runDeleteCompletedTicketRecords = (): void => {
  cron.schedule(
    '0 0 1,15 * *',
    async (): Promise<void> => {
      console.log('[CRON] Starting delete completed ticket records...');
      try {
        await deleteCompletedTicketRecords();
      } catch (error) {
        console.error('[TICKET] Unexpected error -', error);
      }
    },
    { timezone: 'Asia/Jakarta' }
  );
  console.log(
    '[CRON] Delete completed ticket records scheduled - runs on the 1st and 15th at 00:00 WIB, keeps records younger than 14 days.'
  );
};
