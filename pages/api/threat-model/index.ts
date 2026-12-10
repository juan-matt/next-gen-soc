import { ApiError, apiHandler } from '@/utils/api-handler';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { validCustomerId } from '@/utils/threat-hunt-api';
import {
  clientNameMap,
  failStaleJobs,
  IStoredFile,
  parseJsonArray,
  parseJsonObject,
  startThreatModel
} from '@/utils/threat-intel';
import { isProfileV2 } from '@/utils/threat-profile-types';
import { isDemoMode } from '@/utils/demo';
import { DEMO_PRESET_KEY } from '@/utils/demo-threat-model';
import { one, parseThreatModelUpload } from '@/utils/threat-model-upload';

export const config = { api: { bodyParser: false } };

export default apiHandler({
  GET: async (_req, res) => {
    await failStaleJobs();
    const [rows, names] = await Promise.all([
      prisma.tiThreatModels.findMany({
        select: {
          id: true,
          company: true,
          website: true,
          sector: true,
          countries: true,
          searchWeb: true,
          compareLogs: true,
          customerId: true,
          files: true,
          status: true,
          result: true,
          error: true,
          startedAt: true,
          finishedAt: true,
          createdAt: true,
          rootId: true,
          version: true
        },
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' }
      }),
      clientNameMap()
    ]);
    // One row per threat model: its latest version.
    const latest = new Map<string, number>();
    for (const r of rows) latest.set(r.rootId ?? r.id, Math.max(latest.get(r.rootId ?? r.id) ?? 0, r.version));
    const data = rows.filter((r) => latest.get(r.rootId ?? r.id) === r.version).map(({ files, result, ...row }) => {
      const parsed = parseJsonObject<unknown>(result);
      const profile = isProfileV2(parsed) ? parsed : null;
      return {
        ...row,
        customerName: row.customerId ? names.get(row.customerId) ?? null : null,
        fileNames: parseJsonArray<IStoredFile>(files).map((file) => file.name),
        riskLevel: profile?.summary.threatLevel ?? null,
        threatCount: profile?.scenarios.items.length ?? 0,
        gapCount: profile ? profile.coverage.notCovered + profile.coverage.partial : 0
      };
    });
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} threat model(s).`, data });
  },
  POST: async (req, res, session) => {
    const { fields, files: stored } = await parseThreatModelUpload(req);

    const company = one(fields.company);
    const website = one(fields.website);
    const sector = one(fields.sector);
    const countries = one(fields.countries);
    const notes = one(fields.notes);
    const searchWeb = one(fields.searchWeb) === 'true';
    const compareLogs = one(fields.compareLogs) === 'true';
    if (company.length < 2 || company.length > 200) throw new ApiError(400, 'Company name is required (max 200 characters).');
    if (website && !/^https:\/\/[^\s/$.?#][^\s]*$/i.test(website)) throw new ApiError(400, 'Website must start with https://');
    if (website.length > 500 || sector.length > 150 || countries.length > 500 || notes.length > 20_000) {
      throw new ApiError(400, 'One of the fields is too long.');
    }
    const customerId = compareLogs ? await validCustomerId(one(fields.customerId)) : null;
    if (compareLogs && !customerId) throw new ApiError(400, 'Choose the client whose logs to compare with.');

    const demoPreset = isDemoMode() && one(fields.demoPreset) === DEMO_PRESET_KEY ? DEMO_PRESET_KEY : null;
    if (!demoPreset) await requireLlm();

    const model = await prisma.tiThreatModels.create({
      data: {
        company,
        website: website || null,
        sector: sector || null,
        countries: countries || null,
        notes: notes || null,
        searchWeb,
        compareLogs,
        customerId,
        files: JSON.stringify(stored),
        demoPreset,
        createdById: session.id
      }
    });
    await startThreatModel(model.id, session.id);
    res.status(201).json({
      isSuccess: true,
      message: 'Threat model created. AI is researching and drafting the profile.',
      data: { id: model.id }
    });
  }
});
