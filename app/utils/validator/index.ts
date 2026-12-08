import { findActiveBypassPassword } from '@/utils/bypass';
import {
  MAX_BROADCAST_RECIPIENTS,
  findInvalidEmail,
  parseEmailList
} from '@/utils/mail/recipients';
import prisma from '@/utils/prisma';
import Joi from 'joi';

const JIRA_TICKET_KEY_PATTERN = /^[A-Z0-9]*-\d+$/;

export const schemaUser = Joi.object({
  isActive: Joi.boolean().required().messages({
    'any.required': 'User status is required.',
    'boolean.base': 'User status must be a "true" or "false" value.'
  })
}).external(async (_value, helpers): Promise<void> => {
  const id: string | undefined = helpers?.prefs?.context?.id;
  const currentId: string[] | undefined = helpers?.prefs?.context?.currentId;

  if (id) {
    const currentUser = await prisma.users.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentUser) {
      throw new Error(`User not found.`);
    }
  }

  if (id === currentId) {
    throw new Error(`User is not allowed to change their own access status.`);
  }
});

export const schemaPermission = Joi.object().external(
  async (_value, helpers): Promise<void> => {
    const userId: string | undefined = helpers?.prefs?.context?.userId;
    const permissionIds: string[] | undefined =
      helpers?.prefs?.context?.permissionIds;

    if (userId) {
      const currentUser = await prisma.users.findFirst({
        select: { id: true },
        where: { id: userId, deletedAt: null }
      });
      if (!currentUser) {
        throw new Error(`User not found.`);
      }
    }

    if (!Array.isArray(permissionIds)) {
      throw new Error(`Permissions must be an array.`);
    }
  }
);

export const schemaMenu = Joi.object({
  name: Joi.string().max(50).required().messages({
    'any.required': 'Menu name is required.',
    'string.empty': 'Menu name cannot be empty.',
    'string.max': 'Menu name must be at most 50 characters long.'
  }),
  path: Joi.string().max(80).messages({
    'string.max': 'Menu path must be at most 80 characters long.'
  }),
  sortOrder: Joi.number().min(1).max(99).messages({
    'number.base': 'Menu sort order must be a number.',
    'number.min': 'Menu sort order must be at least 1.',
    'number.max': 'Menu sort order must be at most 99.'
  })
}).external(async (value, helpers) => {
  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentMenu = await prisma.menus.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentMenu) {
      throw new Error(`Menu not found.`);
    }
  }

  const menu = await prisma.menus.findFirst({
    select: { name: true },
    where: {
      name: value.name,
      ...(id && { id: { not: id } })
    }
  });
  if (menu?.name === value.name) {
    throw new Error(`Menu name '${menu?.name}' already exists.`);
  }
});

export const schemaUseCaseCategory = Joi.object({
  identifier: Joi.string()
    .length(2)
    .pattern(/^[A-Z]{2}$/)
    .required()
    .messages({
      'any.required': 'Use case category identifier is required.',
      'string.empty': 'Use case category identifier cannot be empty.',
      'string.length':
        'Use case category identifier must be exactly 2 uppercase characters.',
      'string.pattern.base':
        'Use case category identifier can only contain letters (no numbers or special characters).'
    }),
  name: Joi.string().max(50).required().messages({
    'any.required': 'Use case category name is required.',
    'string.empty': 'Use case category name cannot be empty.',
    'string.max': 'Use case category name must be at most 50 characters long.'
  }),
  description: Joi.string().max(255).required().messages({
    'any.required': 'Use case category description is required.',
    'string.empty': 'Use case category description cannot be empty.',
    'string.max':
      'Use case category description must be at most 255 characters long.'
  }),
  sortOrder: Joi.number().min(1).max(99).messages({
    'number.base': 'Use case category sort order must be a number.',
    'number.min': 'Use case category sort order must be at least 1.',
    'number.max': 'Use case category sort order must be at most 99.'
  })
}).external(async (value, helpers) => {
  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentUseCaseCategory = await prisma.useCaseCategories.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentUseCaseCategory) {
      throw new Error(`Use case category not found.`);
    }
  }

  const useCaseCategory = await prisma.useCaseCategories.findFirst({
    select: { identifier: true, name: true },
    where: {
      OR: [{ identifier: value.identifier }, { name: value.name }],
      ...(id && { id: { not: id } })
    }
  });
  if (useCaseCategory?.identifier === value.identifier?.toUpperCase()) {
    throw new Error(
      `Use case category identifier '${useCaseCategory?.identifier}' already exists.`
    );
  }
  if (useCaseCategory?.name === value.name) {
    throw new Error(
      `Use case category name '${useCaseCategory?.name}' already exists.`
    );
  }
});

export const schemaTool = Joi.object({
  code: Joi.string().max(10).required().messages({
    'any.required': 'Tool code is required.',
    'string.empty': 'Tool code cannot be empty.',
    'string.max': 'Tool code must be at most 10 characters long.'
  }),
  name: Joi.string().max(50).required().messages({
    'any.required': 'Tool name is required.',
    'string.empty': 'Tool name cannot be empty.',
    'string.max': 'Tool name must be at most 50 characters long.'
  })
}).external(async (value, helpers) => {
  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentTool = await prisma.tools.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentTool) {
      throw new Error(`Tool not found.`);
    }
  }

  const tool = await prisma.tools.findFirst({
    select: { code: true, name: true },
    where: {
      OR: [{ code: value.code }, { name: value.name }],
      ...(id && { id: { not: id } })
    }
  });
  if (tool?.code === value.code?.toUpperCase()) {
    throw new Error(`Tool code '${tool?.code}' already exists.`);
  }
  if (tool?.name === value.name) {
    throw new Error(`Tool name '${tool?.name}' already exists.`);
  }
});

export const schemaCustomer = Joi.object({
  code: Joi.string().max(10).required().messages({
    'any.required': 'Customer code is required.',
    'string.empty': 'Customer code cannot be empty.',
    'string.max': 'Customer code must be at most 10 characters long.'
  }),
  name: Joi.string().max(50).required().messages({
    'any.required': 'Customer name is required.',
    'string.empty': 'Customer name cannot be empty.',
    'string.max': 'Customer name must be at most 50 characters long.'
  }),
  emails: Joi.string().max(500).allow('', null).messages({
    'string.max': 'Customer emails must be at most 500 characters long.'
  }),
  jiraProject: Joi.string().max(10).required().messages({
    'any.required': 'Customer project is required.',
    'string.empty': 'Customer project cannot be empty.',
    'string.max': 'Customer project must be at most 10 characters long.'
  }),
  jiraOrganizationId: Joi.number().min(1).max(9999999999).messages({
    'number.base': 'Customer organization ID must be a number.',
    'number.min': 'Customer organization ID must be at least 1.',
    'number.max': 'Customer organization ID must be at most 9999999999.'
  }),
  jiraPlatformIssueId: Joi.number().min(1).max(9999999999).messages({
    'number.base': 'Customer platform issue ID must be a number.',
    'number.min': 'Customer platform issue ID must be at least 1.',
    'number.max': 'Customer platform issue ID must be at most 9999999999.'
  }),
  jiraSecurityIncidentId: Joi.number().min(1).max(9999999999).messages({
    'number.base': 'Customer security incident ID must be a number.',
    'number.min': 'Customer security incident ID must be at least 1.',
    'number.max': 'Customer security incident ID must be at most 9999999999.'
  })
}).external(async (value, helpers) => {
  if (value.emails) {
    const emails: string[] = value.emails
      .split(/[, ]+/)
      .map((email: string): string => email.trim())
      .filter((email: string): boolean => email.length > 0);
    if (emails.length === 0) {
      throw new Error(`Customer emails cannot contain only commas or spaces.`);
    }

    const regexEmail: RegExp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmail: string | undefined = emails.find(
      (email: string): boolean => !regexEmail.test(email)
    );
    if (invalidEmail) {
      throw new Error(
        `Customer emails contains an invalid email '${invalidEmail}'.`
      );
    }
  }

  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentCustomer = await prisma.customers.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentCustomer) {
      throw new Error(`Customer not found.`);
    }
  }

  const customer = await prisma.customers.findFirst({
    select: { code: true, name: true, jiraProject: true },
    where: {
      OR: [
        { code: value.code },
        { name: value.name },
        { jiraProject: value.jiraProject }
      ],
      ...(id && { id: { not: id } })
    }
  });
  if (customer?.code === value.code?.toUpperCase()) {
    throw new Error(`Customer code '${customer?.code}' already exists.`);
  }
  if (customer?.name === value.name) {
    throw new Error(`Customer name '${customer?.name}' already exists.`);
  }
  if (customer?.jiraProject === value.jiraProject) {
    throw new Error(
      `Customer project '${customer?.jiraProject}' already exists.`
    );
  }
});

export const schemaChronicle = Joi.object({
  name: Joi.string().max(100).required().messages({
    'any.required': 'Chronicle name is required.',
    'string.empty': 'Chronicle name cannot be empty.',
    'string.max': 'Chronicle name must be at most 100 characters long.'
  }),
  gCustomerId: Joi.string().max(100).required().messages({
    'any.required': 'Chronicle customer ID is required.',
    'string.empty': 'Chronicle customer ID cannot be empty.',
    'string.max': 'Chronicle customer ID must be at most 100 characters long.'
  }),
  gcpProjectNumber: Joi.string().max(50).required().messages({
    'any.required': 'GCP project number is required.',
    'string.empty': 'GCP project number cannot be empty.',
    'string.max': 'GCP project number must be at most 50 characters long.'
  }),
  region: Joi.string().max(50).required().messages({
    'any.required': 'Chronicle region is required.',
    'string.empty': 'Chronicle region cannot be empty.',
    'string.max': 'Chronicle region must be at most 50 characters long.'
  }),
  // A Google service account JSON key, not only its private key.
  serviceAccount: Joi.string()
    .allow('', null)
    .custom((value: string, helpers) => {
      if (!value?.trim()) return value;
      try {
        const key = JSON.parse(value) as Record<string, unknown>;
        if (typeof key.client_email === 'string' && typeof key.private_key === 'string') return value;
      } catch {
        // fall through to the message below
      }
      return helpers.message({
        custom:
          'Service Account JSON must be the whole JSON key file from Google Cloud (it starts with { and contains client_email and private_key), not only the private key.'
      });
    })
});

export const schemaAsset = Joi.object({
  dataSource: Joi.string().max(100).required().messages({
    'any.required': 'Asset data source is required.',
    'string.empty': 'Asset data source cannot be empty.',
    'string.max': 'Asset data source must be at most 100 characters long.'
  }),
  vendor: Joi.string().max(100).required().messages({
    'any.required': 'Asset vendor is required.',
    'string.empty': 'Asset vendor cannot be empty.',
    'string.max': 'Asset vendor must be at most 100 characters long.'
  }),
  product: Joi.string().max(100).required().messages({
    'any.required': 'Asset product is required.',
    'string.empty': 'Asset product cannot be empty.',
    'string.max': 'Asset product must be at most 100 characters long.'
  }),
  version: Joi.string().max(30).messages({
    'string.max': 'Asset version must be at most 30 characters long.'
  }),
  hostname: Joi.string().max(150).messages({
    'string.max': 'Asset hostname must be at most 150 characters long.'
  }),
  ipAddress: Joi.string().max(50).messages({
    'string.max': 'Asset IP address must be at most 50 characters long.'
  }),
  location: Joi.string().max(30).messages({
    'string.max': 'Asset location must be at most 30 characters long.'
  }),
  logType: Joi.string().max(100).required().messages({
    'any.required': 'Asset log type is required.',
    'string.empty': 'Asset log type cannot be empty.',
    'string.max': 'Asset log type must be at most 100 characters long.'
  }),
  ingestionMethod: Joi.string().max(50).required().messages({
    'any.required': 'Asset ingestion method is required.',
    'string.empty': 'Asset ingestion method cannot be empty.',
    'string.max': 'Asset ingestion method must be at most 50 characters long.'
  }),
  query: Joi.string().allow('', null),
  threshold: Joi.number().min(1).max(1000).messages({
    'number.base': 'Asset threshold must be a number.',
    'number.min': 'Asset threshold must be at least 1.',
    'number.max': 'Asset threshold must be at most 1000.'
  }),
  sensitiveData: Joi.string().allow('', null)
}).external(async (_value, helpers) => {
  const customerId: string | undefined = helpers?.prefs?.context?.customerId;
  if (customerId) {
    const currentCustomer = await prisma.customers.findFirst({
      select: { id: true },
      where: { id: customerId, deletedAt: null }
    });
    if (!currentCustomer) {
      throw new Error(`Customer not found.`);
    }
  }

  const id: string | undefined = helpers?.prefs?.context?.id;
  if (id) {
    const currentAsset = await prisma.assets.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentAsset) {
      throw new Error(`Asset not found.`);
    }
  }
});

export const schemaUseCase = Joi.object({
  name: Joi.string().max(150).required().messages({
    'any.required': 'Use case name is required.',
    'string.empty': 'Use case name cannot be empty.',
    'string.max': 'Use case name must be at most 150 characters long.'
  }),
  description: Joi.string().max(2048).required().messages({
    'any.required': 'Use case description is required.',
    'string.empty': 'Use case description cannot be empty.',
    'string.max': 'Use case description must be at most 2048 characters long.'
  }),
  classification: Joi.string().max(100).required().messages({
    'any.required': 'Use case classification is required.',
    'string.empty': 'Use case classification cannot be empty.',
    'string.max': 'Use case classification must be at most 100 characters long.'
  }),
  severity: Joi.string()
    .valid('low', 'medium', 'high', 'critical')
    .required()
    .messages({
      'any.required': 'Use case severity is required.',
      'string.empty': 'Use case severity cannot be empty.',
      'any.only':
        'Use case severity must be either "low", "medium", "high", or "critical".'
    }),
  riskScore: Joi.number().min(1).max(100).messages({
    'number.base': 'Use case risk score must be a number.',
    'number.min': 'Use case risk score must be at least 1.',
    'number.max': 'Use case risk score must be at most 100.'
  })
}).external(async (value, helpers) => {
  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentUseCase = await prisma.useCases.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentUseCase) {
      throw new Error(`Use case not found.`);
    }
  }

  const useCase = await prisma.useCases.findFirst({
    select: { name: true },
    where: {
      name: value.name,
      ...(id && { id: { not: id } })
    }
  });
  if (useCase?.name === value.name) {
    throw new Error(`Use case name '${useCase?.name}' already exists.`);
  }
});

export const schemaRule = Joi.object({
  detection: Joi.string().required().messages({
    'any.required': 'Use case default rule is required.',
    'string.empty': 'Use case default rule cannot be empty.'
  })
}).external(async (_value, helpers) => {
  const useCaseId: string | undefined = helpers?.prefs?.context?.useCaseId;
  if (useCaseId) {
    const currentUseCase = await prisma.useCases.findFirst({
      select: { id: true },
      where: { id: useCaseId, deletedAt: null }
    });
    if (!currentUseCase) {
      throw new Error(`Use case not found.`);
    }
  }

  const toolId: string | undefined = helpers?.prefs?.context?.toolId;
  if (toolId) {
    const currentTool = await prisma.tools.findFirst({
      select: { id: true },
      where: { id: toolId, deletedAt: null }
    });
    if (!currentTool) {
      throw new Error(`Tool not found.`);
    }
  }

  const id: string | undefined = helpers?.prefs?.context?.id;
  if (id) {
    const currentRule = await prisma.rules.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentRule) {
      throw new Error(`Use case default rule not found.`);
    }
  }
});

export const schemaDetailRule = Joi.object({
  detection: Joi.string().required().messages({
    'any.required': 'Use case customer rule is required.',
    'string.empty': 'Use case customer rule cannot be empty.'
  }),
  jiraTicketKey: Joi.string().max(50).required().messages({
    'any.required': 'Jira ticket key is required.',
    'string.empty': 'Jira ticket key cannot be empty.',
    'string.max': 'Jira ticket key must be at most 50 characters long.'
  })
}).external(async (value, helpers) => {
  const jiraTicketKey: string | undefined = value?.jiraTicketKey;
  if (jiraTicketKey) {
    const userId: string | undefined = helpers?.prefs?.context?.userId;
    const bypass = userId
      ? await findActiveBypassPassword(jiraTicketKey, userId)
      : null;

    if (!bypass) {
      if (!JIRA_TICKET_KEY_PATTERN.test(jiraTicketKey)) {
        throw new Error(
          'Jira ticket key must be in the format uppercase letters or numbers, followed by a hyphen, then digits, or a valid bypass passphrase.'
        );
      }

      const id: string | undefined = helpers?.prefs?.context?.id;
      const duplicateDetailRule = await prisma.detailRules.findFirst({
        select: { id: true },
        where: {
          jiraTicketKey: jiraTicketKey,
          ...(id && { id: { not: id } })
        }
      });
      if (duplicateDetailRule) {
        throw new Error(
          `Jira ticket key '${jiraTicketKey}' is already used by another use case customer rule.`
        );
      }
    }
  }

  const customerId: string | undefined = helpers?.prefs?.context?.customerId;
  if (customerId) {
    const currentCustomer = await prisma.customers.findFirst({
      select: { id: true },
      where: { id: customerId, deletedAt: null }
    });
    if (!currentCustomer) {
      throw new Error(`Customer not found.`);
    }
  }

  const ruleId: string | undefined = helpers?.prefs?.context?.ruleId;
  if (ruleId) {
    const currentRule = await prisma.rules.findFirst({
      select: { id: true },
      where: { id: ruleId, deletedAt: null }
    });
    if (!currentRule) {
      throw new Error(`Use case default rule not found.`);
    }
  } else {
    const useCaseId: string | undefined = helpers?.prefs?.context?.useCaseId;
    if (useCaseId) {
      const currentUseCase = await prisma.useCases.findFirst({
        select: { id: true },
        where: { id: useCaseId, deletedAt: null }
      });
      if (!currentUseCase) {
        throw new Error(`Use case not found.`);
      }
    }

    const toolId: string | undefined = helpers?.prefs?.context?.toolId;
    if (toolId) {
      const currentTool = await prisma.tools.findFirst({
        select: { id: true },
        where: { id: toolId, deletedAt: null }
      });
      if (!currentTool) {
        throw new Error(`Tool not found.`);
      }
    }
  }

  const id: string | undefined = helpers?.prefs?.context?.id;
  if (id) {
    const currentDetailRule = await prisma.detailRules.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentDetailRule) {
      throw new Error(`Use case customer rule not found.`);
    }
  }
});

export const schemaBroadcast = Joi.object({
  to: Joi.string().max(5000).required().messages({
    'any.required': 'Broadcast recipient is required.',
    'string.empty': 'Broadcast recipient cannot be empty.',
    'string.max': 'Broadcast recipient must be at most 5000 characters long.'
  }),
  cc: Joi.string().max(5000).allow('', null).messages({
    'string.max': 'Broadcast carbon copy must be at most 5000 characters long.'
  }),
  bcc: Joi.string().max(5000).allow('', null).messages({
    'string.max':
      'Broadcast blind carbon copy must be at most 5000 characters long.'
  }),
  title: Joi.string().max(200).required().messages({
    'any.required': 'Broadcast title is required.',
    'string.empty': 'Broadcast title cannot be empty.',
    'string.max': 'Broadcast title must be at most 200 characters long.'
  }),
  body: Joi.string().max(100000).required().messages({
    'any.required': 'Broadcast email is required.',
    'string.empty': 'Broadcast email cannot be empty.',
    'string.max': 'Broadcast email must be at most 100000 characters long.'
  })
}).external(async (value): Promise<void> => {
  const recipients: string[] = parseEmailList(value.to);
  if (recipients.length === 0) {
    throw new Error(`Broadcast requires at least one recipient.`);
  }

  if (recipients.length > MAX_BROADCAST_RECIPIENTS) {
    throw new Error(
      `Broadcast recipient must be at most ${MAX_BROADCAST_RECIPIENTS} email(s).`
    );
  }

  const invalidRecipient: string | undefined = findInvalidEmail(recipients);
  if (invalidRecipient) {
    throw new Error(
      `Broadcast recipient contains an invalid email '${invalidRecipient}'.`
    );
  }

  const carbonCopies: string[] = parseEmailList(value.cc);
  if (carbonCopies.length > MAX_BROADCAST_RECIPIENTS) {
    throw new Error(
      `Broadcast carbon copy must be at most ${MAX_BROADCAST_RECIPIENTS} email(s).`
    );
  }

  const invalidCarbonCopy: string | undefined = findInvalidEmail(carbonCopies);
  if (invalidCarbonCopy) {
    throw new Error(
      `Broadcast carbon copy contains an invalid email '${invalidCarbonCopy}'.`
    );
  }

  const blindCarbonCopies: string[] = parseEmailList(value.bcc);
  if (blindCarbonCopies.length > MAX_BROADCAST_RECIPIENTS) {
    throw new Error(
      `Broadcast blind carbon copy must be at most ${MAX_BROADCAST_RECIPIENTS} email(s).`
    );
  }

  const invalidBlindCarbonCopy: string | undefined =
    findInvalidEmail(blindCarbonCopies);
  if (invalidBlindCarbonCopy) {
    throw new Error(
      `Broadcast blind carbon copy contains an invalid email '${invalidBlindCarbonCopy}'.`
    );
  }
});

export const schemaSecretKey = Joi.object({
  toolName: Joi.string().max(100).required().messages({
    'any.required': 'Secret key tool name is required.',
    'string.empty': 'Secret key tool name cannot be empty.',
    'string.max': 'Secret key tool name must be at most 100 characters long.'
  }),
  tag: Joi.string().max(50).allow('', null).messages({
    'string.max': 'Secret key tag must be at most 50 characters long.'
  }),
  startedAt: Joi.date().required().messages({
    'any.required': 'Secret key started date is required.',
    'date.base': 'Secret key started date must be a valid date.'
  }),
  expiredAt: Joi.date().required().greater(Joi.ref('startedAt')).messages({
    'any.required': 'Secret key expired date is required.',
    'date.base': 'Secret key expired date must be a valid date.',
    'date.greater': 'Secret key expired date must be after started date.'
  }),
  participants: Joi.string().max(500).allow('', null).messages({
    'string.max': 'Secret key participants must be at most 500 characters long.'
  })
}).external(async (value, helpers) => {
  if (value.participants) {
    const participants: string[] = value.participants
      .split(/[, ]+/)
      .map((email: string): string => email.trim())
      .filter((email: string): boolean => email.length > 0);
    if (participants.length === 0) {
      throw new Error(
        `Secret key participants cannot contain only commas or spaces.`
      );
    }

    const regexEmail: RegExp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidParticipant: string | undefined = participants.find(
      (email: string): boolean => !regexEmail.test(email)
    );
    if (invalidParticipant) {
      throw new Error(
        `Secret key participants contains an invalid participant '${invalidParticipant}'.`
      );
    }
  }

  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentSecretKey = await prisma.secretKeys.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentSecretKey) {
      throw new Error('Secret key not found.');
    }
  }
});
