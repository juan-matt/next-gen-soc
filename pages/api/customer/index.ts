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
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'GET') {
      const { fetchAll } = req.query;
      const customers = await prisma.customers.findMany({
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
      const {
        code,
        name,
        emails,
        jiraProject,
        jiraOrganizationId,
        jiraPlatformIssueId,
        jiraSecurityIncidentId,
        isMonitored,
        isDataRBAC,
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
        await schemaCustomer.validateAsync({
          code: code,
          name: name,
          emails: emails,
          jiraProject: jiraProject,
          jiraOrganizationId: jiraOrganizationId,
          jiraPlatformIssueId: jiraPlatformIssueId,
          jiraSecurityIncidentId: jiraSecurityIncidentId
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

      if (chronicle) {
        try {
          await schemaChronicle.validateAsync({
            name: chronicleName,
            gCustomerId: gCustomerId,
            gcpProjectNumber: gcpProjectNumber,
            region: region,
            serviceAccount: serviceAccount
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
      }

      const normalizedEmails: string | null = emails
        ? emails
            .split(/[, ]+/)
            .map((email: string): string => email.trim())
            .filter((email: string): boolean => email.length > 0)
            .join(', ')
        : emails;
      const customer = await prisma.customers.create({
        data: {
          code: code.toUpperCase(),
          name: name,
          emails: normalizedEmails,
          isMonitored: isMonitored ?? true,
          isDataRBAC: isDataRBAC ?? false,
          jiraProject: jiraProject,
          jiraOrganizationId: jiraOrganizationId,
          jiraPlatformIssueId: jiraPlatformIssueId,
          jiraSecurityIncidentId: jiraSecurityIncidentId
        }
      });

      if (chronicle) {
        const encryptedServiceAccount: string | null = serviceAccount?.trim()
          ? encrypt(
              typeof serviceAccount === 'string'
                ? serviceAccount
                : JSON.stringify(serviceAccount)
            )
          : null;

        await prisma.chronicles.create({
          data: {
            name: chronicleName,
            gCustomerId: gCustomerId,
            gcpProjectNumber: gcpProjectNumber,
            region: region,
            serviceAccount: encryptedServiceAccount,
            customerId: customer.id
          }
        });
      }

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
