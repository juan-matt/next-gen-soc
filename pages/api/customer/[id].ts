import { ETemplateError } from '@/enums/template-error-enum';
import { ICustomerAPI } from '@/interfaces/core/api';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { schemaChronicle, schemaCustomer } from '@/utils/validator';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ICustomerAPI>
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'PATCH') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  const id: string = typeof req.query.id === 'string' ? req.query.id : '';
  try {
    if (req.method === 'GET') {
      const customer = await prisma.customers.findFirst({
        select: {
          id: true,
          code: true,
          name: true,
          emails: true,
          isMonitored: true,
          isDataRBAC: true,
          jiraProject: true,
          jiraOrganizationId: true,
          jiraPlatformIssueId: true,
          jiraSecurityIncidentId: true,
          chronicle: {
            select: {
              id: true,
              name: true,
              gCustomerId: true,
              gcpProjectNumber: true,
              region: true
            }
          }
        },
        where: { id: id, deletedAt: null }
      });

      if (!customer) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Customer not found.'
        });
      }
      return res.status(200).json({
        isSuccess: true,
        message: 'Customer found.',
        data: [customer]
      });
    } else if (req.method === 'PUT') {
      const {
        code,
        name,
        emails,
        isMonitored,
        isDataRBAC,
        jiraProject,
        jiraOrganizationId,
        jiraPlatformIssueId,
        jiraSecurityIncidentId,
        chronicle
      } = req.body;
      const {
        name: chronicleName,
        gCustomerId,
        gcpProjectNumber,
        region,
        serviceAccount
      } = chronicle ?? {};

      try {
        await schemaCustomer.validateAsync(
          {
            code: code,
            name: name,
            emails: emails,
            jiraProject: jiraProject,
            jiraOrganizationId: jiraOrganizationId,
            jiraPlatformIssueId: jiraPlatformIssueId,
            jiraSecurityIncidentId: jiraSecurityIncidentId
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

      if (chronicle) {
        try {
          await schemaChronicle.validateAsync(
            {
              name: chronicleName,
              gCustomerId: gCustomerId,
              gcpProjectNumber: gcpProjectNumber,
              region: region,
              serviceAccount: serviceAccount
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
      }

      const normalizedEmails: string | null = emails
        ? emails
            .split(/[, ]+/)
            .map((email: string): string => email.trim())
            .filter((email: string): boolean => email.length > 0)
            .join(', ')
        : emails;
      const [, existingChronicle] = await Promise.all([
        prisma.customers.update({
          data: {
            code: code.toUpperCase(),
            name: name,
            emails: normalizedEmails,
            isMonitored: isMonitored,
            isDataRBAC: isDataRBAC,
            jiraProject: jiraProject,
            jiraOrganizationId: jiraOrganizationId,
            jiraPlatformIssueId: jiraPlatformIssueId,
            jiraSecurityIncidentId: jiraSecurityIncidentId
          },
          where: { id: id }
        }),
        chronicle
          ? prisma.chronicles.findFirst({
              where: { customerId: id, deletedAt: null }
            })
          : Promise.resolve(null)
      ]);

      if (chronicle) {
        const encryptedServiceAccount: string | null = serviceAccount?.trim()
          ? encrypt(
              typeof serviceAccount === 'string'
                ? serviceAccount
                : JSON.stringify(serviceAccount)
            )
          : null;

        if (existingChronicle) {
          await prisma.chronicles.update({
            data: {
              ...(chronicleName && { name: chronicleName }),
              ...(gCustomerId && { gCustomerId: gCustomerId }),
              ...(gcpProjectNumber && { gcpProjectNumber: gcpProjectNumber }),
              ...(region && { region: region }),
              ...(encryptedServiceAccount && {
                serviceAccount: encryptedServiceAccount
              })
            },
            where: { id: existingChronicle.id }
          });
        } else {
          await prisma.chronicles.create({
            data: {
              name: chronicleName,
              gCustomerId: gCustomerId,
              gcpProjectNumber: gcpProjectNumber,
              region: region,
              serviceAccount: encryptedServiceAccount,
              customerId: id
            }
          });
        }
      }

      return res.status(200).json({
        isSuccess: true,
        message: 'Customer has been updated.'
      });
    } else if (req.method === 'PATCH') {
      const field: string =
        typeof req.query.field === 'string' ? req.query.field : 'deletedAt';

      const customer = await prisma.customers.findFirst({
        select: {
          id: true,
          deletedAt: true,
          isMonitored: true,
          isDataRBAC: true
        },
        where: { id: id }
      });
      if (!customer) {
        return res.status(404).json({
          isSuccess: false,
          message: 'Customer not found.'
        });
      }

      if (field === 'isMonitored') {
        await prisma.customers.update({
          data: { isMonitored: !customer.isMonitored },
          where: { id: customer.id }
        });
        return res.status(200).json({
          isSuccess: true,
          message: `Monitoring has been ${!customer.isMonitored ? 'enabled' : 'disabled'}.`
        });
      } else if (field === 'isDataRBAC') {
        await prisma.customers.update({
          data: { isDataRBAC: !customer.isDataRBAC },
          where: { id: customer.id }
        });
        return res.status(200).json({
          isSuccess: true,
          message: `Data RBAC has been ${!customer.isDataRBAC ? 'enabled' : 'disabled'}.`
        });
      }

      await prisma.customers.update({
        data: { deletedAt: customer.deletedAt ? null : new Date() },
        where: { id: customer.id }
      });
      return res.status(200).json({
        isSuccess: true,
        message: 'Customer status has been updated.'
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
