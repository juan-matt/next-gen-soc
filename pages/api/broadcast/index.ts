import { ETemplateError } from '@/enums/template-error-enum';
import { IBroadcastAPI } from '@/interfaces/core/api';
import { IBroadcastAttachment, sendBroadcastMail } from '@/utils/mail';
import {
  MAX_ATTACHMENT_COUNT,
  MAX_ATTACHMENT_TOTAL_SIZE,
  formatFileSize
} from '@/utils/mail/attachments';
import { parseEmailList } from '@/utils/mail/recipients';
import {
  isBroadcastBodyEmpty,
  sanitizeBroadcastBody
} from '@/utils/mail/sanitize';
import { schemaBroadcast } from '@/utils/validator';
import formidable, { File as FormidableFile } from 'formidable';
import fs from 'fs';
import type { NextApiRequest, NextApiResponse } from 'next';

export const config = { api: { bodyParser: false } };

const getField = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? (value[0] ?? '') : (value ?? '');

const toAttachments = (files: FormidableFile[]): IBroadcastAttachment[] =>
  files.map((file: FormidableFile): IBroadcastAttachment => ({
    filename: file.originalFilename ?? 'attachment',
    path: file.filepath,
    contentType: file.mimetype ?? undefined
  }));

const removeTempFiles = (files: FormidableFile[]): void => {
  for (const file of files) {
    if (file.filepath && fs.existsSync(file.filepath)) {
      fs.unlinkSync(file.filepath);
    }
  }
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IBroadcastAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  let uploaded: FormidableFile[] = [];
  try {
    const form = formidable({
      maxFiles: MAX_ATTACHMENT_COUNT,
      maxFileSize: MAX_ATTACHMENT_TOTAL_SIZE,
      maxTotalFileSize: MAX_ATTACHMENT_TOTAL_SIZE
    });

    let fields: formidable.Fields<string>;
    let files: formidable.Files<string>;
    try {
      [fields, files] = await form.parse(req);
    } catch {
      return res.status(400).json({
        isSuccess: false,
        message: `Attachments must be at most ${MAX_ATTACHMENT_COUNT} file(s) and ${formatFileSize(MAX_ATTACHMENT_TOTAL_SIZE)} in total.`
      });
    }

    uploaded = files.attachments ?? [];

    const to: string = getField(fields.to);
    const cc: string = getField(fields.cc);
    const bcc: string = getField(fields.bcc);
    const title: string = getField(fields.title);
    const body: string = getField(fields.body);

    try {
      await schemaBroadcast.validateAsync({
        to: to,
        cc: cc,
        bcc: bcc,
        title: title,
        body: body
      });
    } catch (validationError) {
      return res.status(400).json({
        isSuccess: false,
        message:
          validationError instanceof Error
            ? validationError.message.replace(/ \(value\)$/, '')
            : 'Validation error.'
      });
    }

    const sanitizedBody: string = sanitizeBroadcastBody(body);
    if (isBroadcastBodyEmpty(sanitizedBody)) {
      return res.status(400).json({
        isSuccess: false,
        message: 'Broadcast email has no content that can be sent.'
      });
    }

    const recipients: string[] = parseEmailList(to);
    const carbonCopies: string[] = parseEmailList(cc);
    const blindCarbonCopies: string[] = parseEmailList(bcc);

    await sendBroadcastMail({
      subject: title,
      html: sanitizedBody,
      to: recipients,
      cc: carbonCopies,
      bcc: blindCarbonCopies,
      attachments: toAttachments(uploaded)
    });

    return res.status(200).json({
      isSuccess: true,
      message: `Broadcast has been sent to ${recipients.length} recipient(s)${
        carbonCopies.length > 0
          ? ` with ${carbonCopies.length} in carbon copy`
          : ''
      }${
        blindCarbonCopies.length > 0
          ? ` and ${blindCarbonCopies.length} in blind carbon copy`
          : ''
      }${uploaded.length > 0 ? ` and ${uploaded.length} attachment(s)` : ''}.`
    });
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  } finally {
    removeTempFiles(uploaded);
  }
}
