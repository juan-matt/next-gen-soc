import { ETemplateError } from '@/enums/template-error-enum';
import { ICustomerSite } from '@/interfaces/mdr';
import { ICustomerAPI } from '@/interfaces/mdr/api';
import prismaMdr from '@/utils/prisma/mdr';
import { schemaCustomer, schemaCustomerSite } from '@/utils/validator/mdr';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ICustomerAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { fetchAll } = req.query;

      const customers = await prismaMdr.customers.findMany({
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
              siteId: true,
              ...(fetchAll && {
                createdAt: true,
                updatedAt: true,
                deletedAt: true
              })
            },
            orderBy: { createdAt: 'asc' }
          },
          ...(fetchAll && {
            createdAt: true,
            updatedAt: true,
            deletedAt: true
          })
        },
        ...(!fetchAll && { where: { deletedAt: null } }),
        orderBy: { createdAt: 'asc' }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Found ${customers.length} customer(s).`,
        data: customers
      });
    } else if (req.method === 'POST') {
      const { code, name, region, accountId, customerSites } = req.body;

      try {
        await schemaCustomer.validateAsync({
          code: code,
          name: name,
          region: region,
          accountId: accountId,
          customerSites: customerSites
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
        const customer = await transaction.customers.create({
          data: {
            code: code.toUpperCase(),
            name: name,
            region: region,
            accountId: accountId
          }
        });
        if (customerSites.length > 0) {
          await transaction.customerSites.createMany({
            data: customerSites.map((customerSite: ICustomerSite) => ({
              customerId: customer.id,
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
        message: 'Customer has been added.'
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
