import {
  ISyncTicketTarget,
  syncTicketRecordsBatch
} from '%/scheduler/ticket-checking';
import {
  Request as ExpressRequest,
  Response as ExpressResponse
} from 'express';

const parseSyncTicketTarget = (payload: unknown): ISyncTicketTarget | null => {
  if (typeof payload !== 'object' || payload === null) return null;

  const { soarCaseId, soarEnvironment, soarCreatedAt } = payload as Record<
    string,
    unknown
  >;
  if (typeof soarCaseId !== 'string' || soarCaseId === '') return null;
  if (typeof soarEnvironment !== 'string' || soarEnvironment === '')
    return null;
  if (typeof soarCreatedAt !== 'string') return null;

  const parsedDate = new Date(soarCreatedAt);
  if (isNaN(parsedDate.getTime())) return null;

  return {
    soarCaseId: soarCaseId,
    soarEnvironment: soarEnvironment,
    soarCreatedAt: parsedDate
  };
};

export const handleSyncTicketRecords = async (
  req: ExpressRequest,
  res: ExpressResponse
): Promise<void> => {
  try {
    const { targets } = req.body as { targets?: unknown };
    if (!Array.isArray(targets) || targets.length === 0) {
      res.status(400).json({
        isSuccess: false,
        message: 'Parameter "targets" must be a non-empty array.'
      });
      return;
    }

    const parsedTargets: (ISyncTicketTarget | null)[] = targets.map(
      parseSyncTicketTarget
    );
    if (parsedTargets.some((target): boolean => target === null)) {
      res.status(400).json({
        isSuccess: false,
        message:
          'Every target requires a valid "soarCaseId", "soarEnvironment", and "soarCreatedAt".'
      });
      return;
    }

    const result = await syncTicketRecordsBatch(
      parsedTargets as ISyncTicketTarget[]
    );
    res.status(200).json({
      isSuccess: true,
      message: `Synced '${result.syncedCount}' of '${targets.length}' target(s).`,
      data: result
    });
  } catch (error) {
    console.error('[TICKET] Unexpected error - Batch sync failed.', error);
    res.status(500).json({
      isSuccess: false,
      message: 'An unexpected error occurred.'
    });
  }
};
