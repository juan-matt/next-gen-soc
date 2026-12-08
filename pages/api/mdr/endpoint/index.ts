import { ETemplateError } from '@/enums/template-error-enum';
import { IEndpoint } from '@/interfaces/mdr';
import { IEndpointAPI } from '@/interfaces/mdr/api';
import prismaMdr from '@/utils/prisma/mdr';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IEndpointAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { mode, versionId, customerId } = req.query;

      let selectedVersionId: string | undefined;
      if (typeof versionId === 'string' && versionId) {
        selectedVersionId = versionId;
      } else if (typeof customerId === 'string' && customerId) {
        const latestVersion = await prismaMdr.versions.findFirst({
          where: { customerId: customerId },
          orderBy: { createdAt: 'desc' }
        });
        if (latestVersion) {
          selectedVersionId = latestVersion.id;
        }
      }
      if (!selectedVersionId) {
        return res.status(200).json({
          isSuccess: true,
          message: 'No version found for this customer.',
          data: []
        });
      }

      const endpointModeMap = {
        flagged: () =>
          prismaMdr.flaggedEndpoints.findMany({
            where: { versionId: selectedVersionId },
            orderBy: { createdAt: 'desc' }
          }),
        all: () =>
          prismaMdr.endpoints.findMany({
            where: { versionId: selectedVersionId },
            orderBy: { createdAt: 'desc' }
          })
      };
      type Mode = keyof typeof endpointModeMap;
      const isEndpointMode: (mode: string) => mode is 'flagged' | 'all' = (
        mode: string
      ): mode is Mode => mode in endpointModeMap;
      if (!isEndpointMode((mode as string) ?? '')) {
        return res.status(400).json({
          isSuccess: false,
          message: 'Mode is required and the value must be "flagged" or "all".'
        });
      }

      const endpoints = await endpointModeMap[mode as Mode]();
      return res.status(200).json({
        isSuccess: true,
        message: `Found ${(endpoints as IEndpoint[]).length} endpoint(s).`,
        data: endpoints as IEndpoint[]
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
