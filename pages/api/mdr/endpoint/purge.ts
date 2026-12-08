import { ETemplateError } from '@/enums/template-error-enum';
import { IEndpointPurgeAPI } from '@/interfaces/mdr/api';
import prismaMdr from '@/utils/prisma/mdr';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IEndpointPurgeAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const oneYearAgo = new Date();
      oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

      const oldVersions = await prismaMdr.versions.findMany({
        select: {
          id: true
        },
        where: { periodDate: { lt: oneYearAgo } }
      });

      if (oldVersions.length === 0) {
        return res.status(200).json({
          isSuccess: true,
          message: 'Versions older than 1 year were not found.',
          data: { deletedVersions: 0, deletedEndpoints: 0 }
        });
      }

      const oldVersionIds: string[] = oldVersions.map(
        (version): string => version.id
      );
      const [deletedFlaggedEndpoint, deletedEndpoint] =
        await prismaMdr.$transaction(async (transaction) => {
          const deletedFlaggedEndpointResult =
            await transaction.flaggedEndpoints.deleteMany({
              where: { versionId: { in: oldVersionIds } }
            });
          const deletedEndpointResult = await transaction.endpoints.deleteMany(
            {
              where: { versionId: { in: oldVersionIds } }
            }
          );
          await transaction.versions.deleteMany({
            where: { id: { in: oldVersionIds } }
          });
          return [deletedFlaggedEndpointResult, deletedEndpointResult];
        });

      const totalDeletedEndpoint: number =
        deletedFlaggedEndpoint.count + deletedEndpoint.count;

      return res.status(200).json({
        isSuccess: true,
        message: `Versions and endpoints have been successfully purged. Deleted version(s): ${oldVersions.length}. Deleted endpoint(s): ${totalDeletedEndpoint}.`,
        data: {
          deletedVersions: oldVersions.length,
          deletedEndpoints: totalDeletedEndpoint
        }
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
