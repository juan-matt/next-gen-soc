import { ETemplateError } from '@/enums/template-error-enum';
import { IVersionAPI } from '@/interfaces/mdr/api';
import prismaMdr from '@/utils/prisma/mdr';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IVersionAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { customerId } = req.query;

      const versions = await prismaMdr.versions.findMany({
        select: {
          id: true,
          versionName: true,
          periodDate: true,
          totalFetched: true,
          totalFlagged: true
        },
        ...(customerId && { where: { customerId: customerId as string } }),
        orderBy: { createdAt: 'desc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${versions.length} version(s).`,
        data: versions
      });
    }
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
