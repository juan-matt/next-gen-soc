import { ETemplateError } from '@/enums/template-error-enum';
import { IAgentVersion } from '@/interfaces/mdr';
import { IAgentVersionAPI } from '@/interfaces/mdr/api';
import prismaMdr from '@/utils/prisma/mdr';
import { schemaAgentVersion } from '@/utils/validator/mdr';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IAgentVersionAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const agentVersions = await prismaMdr.agentVersion.findMany({
        select: {
          id: true,
          osType: true,
          minVersion: true
        },
        orderBy: { createdAt: 'desc' }
      });

      const latestAgentVersions: IAgentVersion[] = Object.values(
        agentVersions.reduce(
          (
            reducedAgentVersion: Record<string, IAgentVersion>,
            agentVersion: IAgentVersion
          ): Record<string, IAgentVersion> => {
            if (!reducedAgentVersion[agentVersion.osType!]) {
              reducedAgentVersion[agentVersion.osType!] = agentVersion;
            }
            return reducedAgentVersion;
          },
          {} as Record<string, IAgentVersion>
        )
      );

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${latestAgentVersions.length} agent version(s).`,
        data: latestAgentVersions
      });
    } else if (req.method === 'POST') {
      const { newAgentVersions } = req.body;

      const createdAgentVersions: IAgentVersion[] = [];
      for (const newAgentVersion of newAgentVersions ?? []) {
        if (newAgentVersion.minVersion.trim() === '') continue;

        try {
          await schemaAgentVersion.validateAsync({
            osType: newAgentVersion.osType,
            minVersion: newAgentVersion.minVersion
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

        const existingAgentVersion = await prismaMdr.agentVersion.findFirst({
          select: {
            id: true
          },
          where: {
            osType: newAgentVersion.osType,
            minVersion: newAgentVersion.minVersion.trim()
          }
        });
        if (existingAgentVersion) continue;

        const createdAgentVersion = await prismaMdr.agentVersion.create({
          data: {
            osType: newAgentVersion.osType,
            minVersion: newAgentVersion.minVersion.trim()
          }
        });
        createdAgentVersions.push(createdAgentVersion);
      }

      return res.status(200).json({
        isSuccess: true,
        message:
          createdAgentVersions.length > 0
            ? `Saved ${createdAgentVersions.length} new agent version(s).`
            : 'No new agent versions were found to save.',
        data: createdAgentVersions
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
