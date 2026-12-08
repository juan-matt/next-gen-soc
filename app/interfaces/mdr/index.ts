// ========
// Customer
export interface ICustomer {
  id?: string;
  code?: string;
  name?: string;
  region?: string;
  accountId?: string;

  customerSites?: ICustomerSite[];
  versions?: IVersion[];

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ICustomerSite {
  id?: string;
  code?: string;
  name?: string;
  siteId?: string;

  customerId?: string;
  customer?: ICustomer;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

// ========
// Endpoint
export interface IVersion {
  id?: string;
  versionName?: string;
  periodDate?: Date;
  totalFetched?: number;
  totalFlagged?: number;

  customerId?: string;
  customer?: ICustomer;
  endpoints?: IEndpoint[];
  flaggedEndpoints?: IEndpoint[];

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IEndpoint {
  id?: string;
  uuid?: string;
  agentVersion?: string;
  computerName?: string;
  machineType?: string;
  osType?: string;
  serialNumber?: string;
  lastLoggedInUserName?: string;
  lastActiveDate?: Date;
  operationalState?: string;
  isDecommissioned?: boolean;
  isUninstalled?: boolean;
  accountName?: string;
  siteName?: string;
  userActionsNeeded?: string[];
  missingPermissions?: string[];

  status?: string;
  flagConditions?: string[];
  pendingActionStatus?: string;
  actionToDo?: string;
  progressUpdate?: string;
  furtherChecking?: string;
  resolvedDate?: Date | null;

  versionId?: string;
  version?: IVersion;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

// =============
// Agent Version
export interface IAgentVersion {
  id?: string;
  osType?: string;
  minVersion?: string;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IAgentVersionOsType {
  windows?: string;
  linux?: string;
  macos?: string;
}
