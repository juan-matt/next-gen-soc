import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { previewImport, runImport } from '@/utils/secops-rule-import';

// POST { customerId, dryRun: true } -> rules in the client's Google SecOps that
// are not in AgenticSOC, with what each becomes.
// POST { customerId, resourceNames: [...] } -> imports them. Read-only on SecOps.
export default apiHandler({
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const customerId = bodyString(body, 'customerId', 25);
    if (!customerId) throw new ApiError(400, 'Choose the client.');
    try {
      if (body.dryRun !== false) {
        const { items, remoteCount, linkedCount } = await previewImport(customerId);
        res.status(200).json({
          isSuccess: true,
          message: `${remoteCount} rule(s) in Google SecOps: ${items.length} not in AgenticSOC, ${linkedCount} already linked.`,
          data: { items, remoteCount, linkedCount }
        });
        return;
      }
      const names = (Array.isArray(body.resourceNames) ? body.resourceNames : []).map(String).filter(Boolean).slice(0, 2000);
      if (!names.length) throw new ApiError(400, 'Choose at least one rule.');
      const result = await runImport(customerId, names, session.id!);
      res.status(200).json({
        isSuccess: result.imported + result.addedToExisting > 0 || !result.failed.length,
        message:
          `Imported ${result.imported} new use case(s)` +
          (result.addedToExisting ? `, added ${result.addedToExisting} rule(s) to existing use cases` : '') +
          (result.failed.length ? `. ${result.failed.length} failed: ${result.failed.slice(0, 3).join('; ')}` : '') +
          '. Nothing was changed in Google SecOps.',
        data: result
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(400, error instanceof Error ? error.message : 'Import failed.');
    }
  }
});
