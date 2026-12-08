import { ETemplateError } from '@/enums/template-error-enum';
import { ICustomerSite, IVersion } from '@/interfaces/mdr';
import { ICustomerAPI } from '@/interfaces/mdr/api';
import prismaMdr from '@/utils/prisma/mdr';
import { schemaCustomer, schemaCustomerSite } from '@/utils/validator/mdr';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ICustomerAPI>
): Promise<void> {
  if (
    req.method !== 'GET' &&
    req.method !== 'PUT' &&
    req.method !== 'PATCH' &&
    req.method !== 'DELETE'
  ) {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'GET') {
      const customer = await prismaMdr.customers.findFirst({
        select: {
          id: true,
          code: true,
          name: true,
          region: true,
          accountId: true,
          customerSites: {
            select: {
              id: true,
              code: true,
              name: true,
              siteId: true
            },
            orderBy: { createdAt: 'asc' }
          }
        },
        where: { id: id, deletedAt: null }
      });
      if (!customer) {
        return res
          .status(404)
          .json({ isSuccess: false, message: 'Customer not found.' });
      }
      return res.status(200).json({
        isSuccess: true,
        message: 'Customer found.',
        data: [customer]
      });
    } else if (req.method === 'PUT') {
      const { code, name, region, accountId, customerSites } = req.body;

      try {
        await schemaCustomer.validateAsync(
          {
            code: code,
            name: name,
            region: region,
            accountId: accountId,
            customerSites: customerSites
          },
          { context: { id: id } }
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
      try {
        for (const customerSite of customerSites as ICustomerSite[]) {
          await schemaCustomerSite.validateAsync({
            code: customerSite.code,
            name: customerSite.name,
            siteId: customerSite.siteId
          });
        }
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      await prismaMdr.$transaction(async (transaction): Promise<void> => {
        await transaction.customers.update({
          data: {
            code: code.toUpperCase(),
            name: name,
            region: region,
            accountId: accountId
          },
          where: { id: id }
        });
        if (customerSites.length > 0) {
          await transaction.customerSites.deleteMany({
            where: { customerId: id }
          });
          await transaction.customerSites.createMany({
            data: customerSites.map((customerSite: ICustomerSite) => ({
              customerId: id,
              code: customerSite.code!,
              name: customerSite.name!,
              siteId: customerSite.siteId!
            })),
            skipDuplicates: true
          });
        }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Customer has been updated.'
      });
    } else if (req.method === 'PATCH') {
      const customer = await prismaMdr.customers.findFirst({
        select: {
          id: true,
          deletedAt: true
        },
        where: { id: id }
      });
      if (!customer) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Customer not found.'
        });
      }

      await prismaMdr.customers.update({
        data: { deletedAt: customer.deletedAt ? null : new Date() },
        where: { id: customer.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Customer status has been updated.'
      });
    } else if (req.method === 'DELETE') {
      const customer = await prismaMdr.customers.findFirst({
        select: {
          id: true
        },
        where: { id: id }
      });
      if (!customer) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Customer not found.'
        });
      }

      const versions = await prismaMdr.versions.findMany({
        select: {
          id: true
        },
        where: { customerId: id }
      });
      const versionIds: (string | null | undefined)[] = versions.map(
        (version: IVersion): string | null | undefined => version.id
      );

      await prismaMdr.$transaction(async (transaction): Promise<void> => {
        if (versionIds && versionIds.length > 0) {
          await transaction.flaggedEndpoints.deleteMany({
            where: { versionId: { in: versionIds as string[] } }
          });
          await transaction.endpoints.deleteMany({
            where: { versionId: { in: versionIds as string[] } }
          });
          await transaction.versions.deleteMany({
            where: { id: { in: versionIds as string[] } }
          });
        }
        await transaction.customerSites.deleteMany({
          where: { customerId: id }
        });
        await transaction.customers.delete({
          where: { id: id }
        });
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Customer and all related data have been deleted.'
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