import { ETemplateError } from '@/enums/template-error-enum';
import { IAsset } from '@/interfaces/core';
import { IAssetAPI } from '@/interfaces/core/api';
import prisma from '@/utils/prisma';
import { schemaAsset } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IAssetAPI>
): Promise<void> {
  if (
    req.method !== 'GET' &&
    req.method !== 'PUT' &&
    req.method !== 'PATCH' &&
    req.method !== 'POST'
  ) {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'GET') {
      const [asset, aggregateAssets] = await Promise.all([
        prisma.assets.findFirst({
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
            customer: {
              select: {
                id: true,
                code: true,
                name: true
              }
            }
          },
          where: { id: id, deletedAt: null }
        }),
        prisma.assets.findMany({
          select: {
            dataSource: true,
            vendor: true,
            product: true,
            logType: true,
            ingestionMethod: true
          },
          where: { deletedAt: null }
        })
      ]);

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
            aggregateAssets
              .map((asset: IAsset): string | null | undefined => asset[key])
              .filter(
                (value: string | null | undefined): value is string =>
                  value != null
              )
          )
        ]
      );

      if (!asset) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Asset not found.'
        });
      }
      return res.status(200).json({
        isSuccess: true,
        message: 'Asset found.',
        data: [asset],
        dataSources: uniqueDataSources,
        vendors: uniqueVendors,
        products: uniqueProducts,
        logTypes: uniqueLogTypes,
        ingestionMethods: uniqueIngestionMethods
      });
    } else if (req.method === 'PUT') {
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
        sensitiveData,
        isMonitored,
        isSnoozed
      } = req.body;

      if (isSnoozed !== undefined) {
        const asset = await prisma.assets.findFirst({
          select: {
            id: true,
            isSnoozed: true,
            logAbsenceAlerts: {
              select: {
                id: true
              },
              where: { status: 'open' },
              take: 1
            }
          },
          where: { id: id }
        });
        if (!asset) {
          return res.status(404).json({
            isSuccess: false,
            message: 'Asset not found.'
          });
        }
        if (asset.logAbsenceAlerts.length === 0) {
          return res.status(422).json({
            isSuccess: false,
            message:
              'Asset snooze/unsnooze is only allowed when there is an active alert.'
          });
        }

        await prisma.assets.update({
          data: {
            isSnoozed: isSnoozed
          },
          where: { id: asset.id }
        });
        return res.status(200).json({
          isSuccess: true,
          message: isSnoozed
            ? 'Asset has been snoozed.'
            : 'Asset has been unsnoozed.'
        });
      }

      if (isMonitored !== undefined) {
        const asset = await prisma.assets.findFirst({
          select: {
            id: true,
            isMonitored: true
          },
          where: { id: id }
        });
        if (!asset) {
          return res.status(404).json({
            isSuccess: false,
            message: 'Asset not found.'
          });
        }

        await prisma.assets.update({
          data: {
            isMonitored: !asset.isMonitored
          },
          where: { id: asset.id }
        });
        return res.status(200).json({
          isSuccess: true,
          message: 'Asset monitored status has been updated.'
        });
      }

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
          {
            context: {
              customerId: customerId ?? '',
              id: id
            }
          }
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

      await prisma.assets.update({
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
        },
        where: { id: id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Asset has been updated.'
      });
    } else if (req.method === 'PATCH') {
      const asset = await prisma.assets.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!asset) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Asset not found.'
        });
      }

      await prisma.assets.update({
        data: { deletedAt: asset.deletedAt ? null : new Date() },
        where: { id: asset.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Asset status has been updated.'
      });
    } else if (req.method === 'POST') {
      const asset = await prisma.assets.findFirst({
        select: {
          dataSource: true,
          vendor: true,
          product: true,
          version: true,
          location: true,
          logType: true,
          ingestionMethod: true,
          query: true,
          threshold: true,
          isMonitored: true,
          customerId: true
        },
        where: { id: id }
      });
      if (!asset) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Asset not found.'
        });
      }

      await prisma.assets.create({
        data: asset
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Asset has been duplicated.'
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
