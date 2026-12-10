import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import {
  clientNameMap,
  failStaleJobs,
  IStoredFile,
  parseJsonArray,
  parseJsonObject
} from '@/utils/threat-intel';
import { listVersions } from '@/utils/threat-model-versions';

export default apiHandler({
  GET: async (req, res) => {
    await failStaleJobs();
    const row = await prisma.tiThreatModels.findFirst({
      where: { id: queryId(req), deletedAt: null }
    });
    if (!row) throw new ApiError(404, 'Threat model not found.');
    const names = await clientNameMap();
    const { files, result, ...rest } = row;
    const versions = await listVersions(row.rootId ?? row.id);
    res.status(200).json({
      isSuccess: true,
      message: 'Threat model found.',
      data: {
        ...rest,
        customerName: row.customerId ? names.get(row.customerId) ?? null : null,
        // file bodies stay on the server
        files: parseJsonArray<IStoredFile>(files).map(({ name, type, size }) => ({ name, type, size })),
        result: parseJsonObject<Record<string, unknown>>(result),
        newFiles: parseJsonArray<string>(row.newFiles),
        versions
      }
    });
  },
  DELETE: async (req, res) => {
    const row = await prisma.tiThreatModels.update({
      where: { id: queryId(req) },
      data: { deletedAt: new Date(), files: null }
    });
    res.status(200).json({ isSuccess: true, message: `Threat model "${row.company}" has been deleted.` });
  }
});
