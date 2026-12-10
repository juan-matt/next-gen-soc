import prismaMdr from '@/utils/prisma/mdr';
import Joi from 'joi';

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
  region: Joi.string().max(5).pattern(/^[A-Za-z0-9]+$/).required().messages({
    'any.required': 'Customer region is required.',
    'string.empty': 'Customer region cannot be empty.',
    'string.max': 'Customer region must be at most 5 characters long.',
    'string.pattern.base': 'Customer region is the region code of a SentinelOne console (letters and digits).'
  }),
  // Reference only (SentinelOne account of the customer): scoping uses the site IDs.
  accountId: Joi.string().allow('').length(19).pattern(/^\d+$/).optional().messages({
    'string.length': 'Customer account ID must be exactly 19 characters long.',
    'string.pattern.base': 'Customer account ID must contain numbers only.'
  }),
  customerSites: Joi.array().min(1).required().messages({
    'any.required': 'Customer sites are required.',
    'array.base': 'Customer sites must be an array.',
    'array.min': 'Customer sites must have at least one entry.'
  })
}).external(async (value, helpers) => {
  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentCustomer = await prismaMdr.customers.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentCustomer) {
      throw new Error(`Customer not found.`);
    }
  }

  const customer = await prismaMdr.customers.findFirst({
    select: { code: true, name: true },
    where: {
      OR: [{ code: value.code }, { name: value.name }],
      ...(id && { id: { not: id } })
    }
  });
  if (customer?.code === value.code?.toUpperCase()) {
    throw new Error(`Customer code '${customer?.code}' already exists.`);
  }
  if (customer?.name === value.name) {
    throw new Error(`Customer name '${customer?.name}' already exists.`);
  }
});

export const schemaCustomerSite = Joi.object({
  code: Joi.string().max(10).required().messages({
    'any.required': 'Customer site code is required.',
    'string.empty': 'Customer site code cannot be empty.',
    'string.max': 'Customer site code must be at most 10 characters long.'
  }),
  name: Joi.string().max(50).required().messages({
    'any.required': 'Customer site name is required.',
    'string.empty': 'Customer site name cannot be empty.',
    'string.max': 'Customer site name must be at most 50 characters long.'
  }),
  siteId: Joi.string().length(19).pattern(/^\d+$/).required().messages({
    'any.required': 'Customer site ID is required.',
    'string.empty': 'Customer site ID cannot be empty.',
    'string.length': 'Customer site ID must be exactly 19 characters long.',
    'string.pattern.base': 'Customer site ID must contain numbers only.'
  })
}).external(async (_value, helpers) => {
  const id: string | undefined = helpers?.prefs?.context?.id;

  if (id) {
    const currentCustomerSite = await prismaMdr.customerSites.findFirst({
      select: { id: true },
      where: { id: id, deletedAt: null }
    });
    if (!currentCustomerSite) {
      throw new Error(`Customer site not found.`);
    }
  }
});

export const schemaEndpointSync = Joi.object({
  customerId: Joi.string().required().messages({
    'any.required': 'Customer ID is required.',
    'string.empty': 'Customer ID cannot be empty.'
  })
}).external(async (_value, helpers) => {
  const customerId: string | undefined = helpers?.prefs?.context?.customerId;

  if (customerId) {
    const currentCustomer = await prismaMdr.customers.findFirst({
      select: { id: true },
      where: { id: customerId, deletedAt: null }
    });
    if (!currentCustomer) {
      throw new Error(`Customer not found.`);
    }
  }
});

export const schemaEndpointDownload = Joi.object({
  versionId: Joi.string().required().messages({
    'any.required': 'Version ID is required.',
    'string.empty': 'Version ID cannot be empty.'
  })
}).external(async (_value, helpers) => {
  const versionId: string | undefined = helpers?.prefs?.context?.versionId;

  if (versionId) {
    const currentVersion = await prismaMdr.versions.findFirst({
      select: { id: true },
      where: { id: versionId, deletedAt: null }
    });
    if (!currentVersion) {
      throw new Error(`Version not found.`);
    }
  }
});

export const schemaAgentVersion = Joi.object({
  osType: Joi.string().valid('windows', 'linux', 'macos').required().messages({
    'any.required': 'Agent OS type is required.',
    'string.empty': 'Agent OS type cannot be empty.',
    'any.only': 'Agent OS type must be either "windows", "linux", or "macos".'
  }),
  minVersion: Joi.string().max(50).required().messages({
    'any.required': 'Agent minimum version is required.',
    'string.empty': 'Agent minimum version cannot be empty.',
    'string.max': 'Agent minimum version must be at most 50 characters long.'
  })
});
