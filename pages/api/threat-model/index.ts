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
import formidable from 'formidable';
import fs from 'fs';

export const config = { api: { bodyParser: false } };

const MAX_FILES = 10;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const ALLOWED_EXT = /\.(pdf|png|jpe?g|gif|webp|txt|md|csv|json|xml|ya?ml|log|drawio|svg|html?)$/i;

const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value ?? '').trim();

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
          createdAt: true
        },
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' }
      }),
      clientNameMap()
    ]);
    const data = rows.map(({ files, result, ...row }) => {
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
    await requireLlm();
    const form = formidable({
      maxFiles: MAX_FILES,
      maxFileSize: MAX_TOTAL_BYTES,
      maxTotalFileSize: MAX_TOTAL_BYTES,
      allowEmptyFiles: false
    });
    let fields: formidable.Fields;
    let files: formidable.Files;
    try {
      [fields, files] = await form.parse(req);
    } catch (error) {
      throw new ApiError(
        400,
        `Upload rejected: ${error instanceof Error ? error.message : 'invalid form'} (max ${MAX_FILES} files, 8 MB in total).`
      );
    }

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

    const stored: IStoredFile[] = [];
    for (const file of Object.values(files).flat()) {
      if (!file) continue;
      const name = (file.originalFilename ?? 'file').replace(/[^\w.\- ()]/g, '_').slice(0, 150);
      try {
        if (!ALLOWED_EXT.test(name)) {
          throw new ApiError(400, `File type not supported: ${name}. Use PDF, images or text files.`);
        }
        stored.push({
          name,
          type: file.mimetype ?? 'application/octet-stream',
          size: file.size,
          data: (await fs.promises.readFile(file.filepath)).toString('base64')
        });
      } finally {
        await fs.promises.unlink(file.filepath).catch(() => undefined);
      }
    }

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
