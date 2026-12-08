import { ETemplateError } from '@/enums/template-error-enum';
import { IAsset } from '@/interfaces/core';
import { IAssetAPI } from '@/interfaces/core/api';
import { assetSla } from '@/utils/ingestion-sla';
import prisma from '@/utils/prisma';
import { schemaAsset } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IAssetAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { customerId, fetchAll } = req.query;
      const assets = await prisma.assets.findMany({
        select: {
          id: true,
          dataSource: true,
          vendor: true,
          product: true,
          version: true,
          hostname: true,
          ipAddress: true,
          location: true,
          logType: true,
          ingestionMethod: true,
          query: true,
          threshold: true,
          sensitiveData: true,
          isMonitored: true,
          isSnoozed: true,
          logAbsenceAlerts: {
            select: {
              id: true
            },
            where: { status: 'open' },
            take: 1
          },
          customer: {
            select: {
              id: true,
              code: true,
              name: true,
              isMonitored: true
            }
          },
          ...(fetchAll && {
            createdAt: true,
            updatedAt: true,
            deletedAt: true
          })
        },
        where: {
          ...(!fetchAll && { deletedAt: null }),
          ...(customerId && { customerId: customerId as string })
        },
        orderBy: { createdAt: 'asc' }
      });

      // Ingestion SLA over the last 7 days, for the SLA column.
      const sla = await assetSla({
        days: 7,
        ...(customerId && { customerId: customerId as string })
      });
      const withSla = assets.map((asset) => {
        const row = sla.get(asset.id);
        return {
          ...asset,
          ingestion: row
            ? {
                status: row.status,
                sla: row.sla,
                downMinutes: row.downMinutes,
                openSince: row.openSince,
                lastCheckedAt: row.lastCheckedAt
              }
            : null
        };
      });

      const [
        uniqueDataSources,
        uniqueVendors,
        uniqueProducts,
        uniqueLogTypes,
        uniqueIngestionMethods
      ] = (
        [
          'dataSource',
          'vendor',
          'product',
          'logType',
          'ingestionMethod'
        ] as const
      ).map(
        (
          key:
            'dataSource' | 'vendor' | 'product' | 'logType' | 'ingestionMethod'
        ): string[] => [
          ...new Set(
            assets
              .map((asset: IAsset): string | null | undefined => asset[key])
              .filter(
                (value: string | null | undefined): value is string =>
                  value != null
              )
          )
        ]
      );

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${assets.length} asset(s).`,
        data: withSla,
        dataSources: uniqueDataSources,
        vendors: uniqueVendors,
        products: uniqueProducts,
        logTypes: uniqueLogTypes,
        ingestionMethods: uniqueIngestionMethods
      });
    } else if (req.method === 'POST') {
      const {
        customerId,
        dataSource,
        vendor,
        product,
        version,
        hostname,
        ipAddress,
        location,
        logType,
        ingestionMethod,
        query,
        threshold,
        sensitiveData
      } = req.body;

      try {
        await schemaAsset.validateAsync(
          {
            dataSource: dataSource,
            vendor: vendor,
            product: product,
            version: version,
            hostname: hostname,
            ipAddress: ipAddress,
            location: location,
            logType: logType,
            ingestionMethod: ingestionMethod,
            query: query,
            threshold: threshold,
            sensitiveData: sensitiveData
          },
          { context: { customerId: customerId ?? '' } }
        );
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      await prisma.assets.create({
        data: {
          customerId: customerId,
          dataSource: dataSource,
          vendor: vendor,
          product: product,
          version: version,
          hostname: hostname,
          ipAddress: ipAddress,
          location: location,
          logType: logType,
          ingestionMethod: ingestionMethod,
          query: query,
          threshold: threshold,
          sensitiveData: sensitiveData
        }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Asset has been added.'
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
