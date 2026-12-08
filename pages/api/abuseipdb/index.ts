import { ETemplateError } from '@/enums/template-error-enum';
import { IIP } from '@/interfaces/core';
import { IIPAPI } from '@/interfaces/core/api';
import { axiosAbuseIPDB } from '@/utils/axios/client';
import { validateIPs } from '@/utils/ip';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

interface IIPAccumulator {
  ipErrors: string[];
  ipPrivates: IIP[];
  ipPublics: IIP[];
}

type IIPPayload = {
  score: number;
  report: number;
  isp: string;
  countryCode: string;
  countryName: string;
  isTor: boolean;
  usageType: string;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IIPAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const ips: IIP[] = req.body.ips ?? validateIPs(req.body.rawIp);

      const { ipErrors, ipPrivates, ipPublics } = ips.reduce<IIPAccumulator>(
        (accumulator, ip, index) => {
          if (!ip.ipAddress) return accumulator;
          if (!ip.isValid) {
            accumulator.ipErrors.push(ip.ipAddress);
          } else if (ip.isPrivate) {
            accumulator.ipPrivates.push({
              id: index.toString(),
              ipAddress: ip.ipAddress,
              ipVersion: ip.ipVersion,
              score: 0,
              report: 0,
              countryName: 'Local Network',
              isTor: false,
              usageType: 'Reserved'
            });
          } else {
            accumulator.ipPublics.push(ip);
          }
          return accumulator;
        },
        { ipErrors: [], ipPrivates: [], ipPublics: [] }
      );

      const ipLocals = await prisma.ips.findMany({
        select: {
          id: true,
          ipAddress: true,
          ipVersion: true,
          score: true,
          report: true,
          isp: true,
          countryCode: true,
          countryName: true,
          isTor: true,
          usageType: true,
          updatedAt: true
        },
        where: {
          ipAddress: { in: ipPublics.map((ip): string => ip.ipAddress!) },
          deletedAt: null
        }
      });
      const ipLocalsMap = new Map(
        ipLocals.map((ip): [string, IIP] => [ip.ipAddress!, ip])
      );

      const ipPublicResults = await Promise.all(
        ipPublics.map(async (ip): Promise<IIP | null> => {
          const ipLocal = ipLocalsMap.get(ip.ipAddress!);
          const isStale =
            !!ipLocal?.updatedAt &&
            Date.now() - ipLocal.updatedAt.getTime() > 7 * 86_400_000;
          if (ipLocal && !isStale) {
            return ipLocal;
          }

          try {
            const ipFetch: any = (
              await axiosAbuseIPDB.get('api/v2/check', {
                params: { ipAddress: ip.ipAddress, verbose: true }
              })
            ).data.data;

            const payload: IIPPayload = {
              score: parseInt(ipFetch.abuseConfidenceScore, 10) || 0,
              report: parseInt(ipFetch.totalReports, 10) || 0,
              isp: ipFetch.isp ?? '',
              countryCode: ipFetch.countryCode ?? '',
              countryName: ipFetch.countryName ?? '',
              isTor: ipFetch.isTor ?? false,
              usageType: ipFetch.usageType ?? ''
            };

            if (isStale) {
              return await prisma.ips.update({
                data: payload,
                where: { id: ipLocal!.id! }
              });
            } else {
              return await prisma.ips.create({
                data: {
                  ipAddress: ipFetch.ipAddress,
                  ipVersion: parseInt(ipFetch.ipVersion, 10),
                  ...payload
                }
              });
            }
          } catch {
            return null;
          }
        })
      );

      const ipFetchErrors = ipPublics
        .filter((_, i): boolean => ipPublicResults[i] === null)
        .map((ip): string => ip.ipAddress!);

      const ipPublicsEnriched = ipPublicResults.filter(
        (ip): ip is IIP => ip !== null
      );

      const enrichedCount = ipPrivates.length + ipPublicsEnriched.length;
      return res.status(200).json({
        isSuccess: true,
        message: `${enrichedCount} IP address${enrichedCount === 1 ? '' : 'es'} ${enrichedCount === 1 ? 'has' : 'have'} been enriched.`,
        data: [...ipPrivates, ...ipPublicsEnriched],
        error: [...ipErrors, ...ipFetchErrors].join(',')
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
