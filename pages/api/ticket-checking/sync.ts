import { ETemplateError } from '@/enums/template-error-enum';
import { ITicketRecordAPI } from '@/interfaces/core/api';
import { axiosExpress } from '@/utils/axios/client';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

interface ISyncTarget {
  soarCaseId: string;
  soarEnvironment: string;
  soarCreatedAt: string;
}

interface ISyncBatchResult {
  syncedCount: number;
  notFoundCount: number;
  isEmailLookupFailed: boolean;
}

const toRequestedIds = (body: { id?: string; ids?: string[] }): string[] => {
  const collected = [
    ...(Array.isArray(body?.ids) ? body.ids : []),
    ...(body?.id ? [body.id] : [])
  ];
  return [
    ...new Set(
      collected.filter(
        (value: unknown): value is string =>
          typeof value === 'string' && value !== ''
      )
    )
  ];
};

const buildSyncMessage = (
  requestedCount: number,
  result: ISyncBatchResult,
  missingCount: number,
  undatedCount: number
): string => {
  const issues: string[] = [];
  if (result.notFoundCount > 0) {
    issues.push(`${result.notFoundCount} not found in SOAR`);
  }
  if (missingCount > 0) {
    issues.push(`${missingCount} no longer exist`);
  }
  if (undatedCount > 0) {
    issues.push(`${undatedCount} missing a SOAR created date`);
  }
  if (result.isEmailLookupFailed) {
    issues.push('email status could not be verified');
  }

  if (issues.length === 0) {
    return requestedCount === 1
      ? 'Ticket record has been successfully synced.'
      : `All ${requestedCount} ticket records have been successfully synced.`;
  }
  return `Synced ${result.syncedCount} of ${requestedCount} ticket record(s) - ${issues.join(', ')}.`;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ITicketRecordAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const requestedIds = toRequestedIds(
      req.body as { id?: string; ids?: string[] }
    );
    if (requestedIds.length === 0) {
      return res.status(400).json({
        isSuccess: false,
        message: 'Parameter "id" or "ids" is required.'
      });
    }

    const ticketRecords = await prisma.ticketRecords.findMany({
      select: {
        soarCaseId: true,
        soarEnvironment: true,
        soarCreatedAt: true
      },
      where: { id: { in: requestedIds }, deletedAt: null }
    });
    if (ticketRecords.length === 0) {
      return res.status(404).json({
        isSuccess: false,
        message:
          requestedIds.length === 1
            ? 'Ticket record not found.'
            : 'No matching ticket records found.'
      });
    }

    const targets: ISyncTarget[] = ticketRecords
      .map((ticketRecord): ISyncTarget | null =>
        ticketRecord.soarCreatedAt
          ? {
              soarCaseId: ticketRecord.soarCaseId,
              soarEnvironment: ticketRecord.soarEnvironment,
              soarCreatedAt: ticketRecord.soarCreatedAt.toISOString()
            }
          : null
      )
      .filter((target: ISyncTarget | null): target is ISyncTarget => !!target);
    if (targets.length === 0) {
      return res.status(422).json({
        isSuccess: false,
        message:
          requestedIds.length === 1
            ? 'Ticket record is missing a SOAR created date and cannot be synced.'
            : 'All selected ticket records are missing a SOAR created date and cannot be synced.'
      });
    }

    const {
      isSuccess,
      message,
      data
    }: { isSuccess: boolean; message?: string; data?: ISyncBatchResult } = (
      await axiosExpress.post('api/ticket-checking/sync', { targets: targets })
    ).data;
    if (!isSuccess || !data) {
      return res.status(200).json({
        isSuccess: false,
        message: message ?? 'Ticket record sync failed.'
      });
    }

    const missingCount = requestedIds.length - ticketRecords.length;
    const undatedCount = ticketRecords.length - targets.length;
    return res.status(200).json({
      isSuccess:
        data.syncedCount === requestedIds.length && !data.isEmailLookupFailed,
      message: buildSyncMessage(
        requestedIds.length,
        data,
        missingCount,
        undatedCount
      )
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
