// Multipart upload of a threat model (new run or refinement): form fields and
// files, read into memory and checked. Bodies are stored base64 in the row.
import { ApiError } from '@/utils/api-handler';
import { IStoredFile } from '@/utils/threat-intel';
import formidable from 'formidable';
import fs from 'fs';
import type { NextApiRequest } from 'next';
import 'server-only';

export const MAX_FILES = 10;
export const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const ALLOWED_EXT = /\.(pdf|png|jpe?g|gif|webp|txt|md|csv|json|xml|ya?ml|log|drawio|svg|html?)$/i;

export const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value ?? '').trim();

export const parseThreatModelUpload = async (req: NextApiRequest): Promise<{ fields: formidable.Fields; files: IStoredFile[] }> => {
  const form = formidable({ maxFiles: MAX_FILES, maxFileSize: MAX_TOTAL_BYTES, maxTotalFileSize: MAX_TOTAL_BYTES, allowEmptyFiles: false });
  let fields: formidable.Fields;
  let files: formidable.Files;
  try {
    [fields, files] = await form.parse(req);
  } catch (error) {
    throw new ApiError(400, `Upload rejected: ${error instanceof Error ? error.message : 'invalid form'} (max ${MAX_FILES} files, 8 MB in total).`);
  }
  const stored: IStoredFile[] = [];
  for (const file of Object.values(files).flat()) {
    if (!file) continue;
    const name = (file.originalFilename ?? 'file').replace(/[^\w.\- ()]/g, '_').slice(0, 150);
    try {
      if (!ALLOWED_EXT.test(name)) throw new ApiError(400, `File type not supported: ${name}. Use PDF, images or text files.`);
      stored.push({ name, type: file.mimetype ?? 'application/octet-stream', size: file.size, data: (await fs.promises.readFile(file.filepath)).toString('base64') });
    } finally {
      await fs.promises.unlink(file.filepath).catch(() => undefined);
    }
  }
  return { fields, files: stored };
};
