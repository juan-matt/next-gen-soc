import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { parseJsonObject } from '@/utils/threat-intel';
import { buildProfileDocx } from '@/utils/threat-profile';
import { isProfileV2 } from '@/utils/threat-profile-types';

// Download a finished threat profile as a Word document.
export default apiHandler({
  GET: async (req, res) => {
    const row = await prisma.tiThreatModels.findFirst({
      select: { company: true, result: true },
      where: { id: queryId(req), deletedAt: null }
    });
    if (!row) throw new ApiError(404, 'Threat model not found.');
    const profile = parseJsonObject<unknown>(row.result);
    if (!isProfileV2(profile)) {
      throw new ApiError(400, 'This threat model has no finished profile in the current format. Run it again.');
    }
    const buffer = await buildProfileDocx(profile);
    const name = `Cyber Threat Profile - ${row.company}.docx`.replace(/[\\/:*?"<>|]/g, '');
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '-')}"; filename*=UTF-8''${encodeURIComponent(name)}`
    );
    res.setHeader('Content-Length', buffer.length);
    res.status(200).send(buffer);
  }
});
