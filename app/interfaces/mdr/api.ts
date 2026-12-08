import {
  IAgentVersion,
  ICustomer,
  IEndpoint,
  IVersion
} from '@/interfaces/mdr';

interface IResponseAPI<T> {
  isSuccess: boolean;
  message?: string;
  data?: T;
}

// ===
// Customer
export type ICustomerAPI = IResponseAPI<ICustomer[]>;

// ========
// Endpoint
export type IVersionAPI = IResponseAPI<IVersion[]>;
export type IEndpointAPI = IResponseAPI<IEndpoint[]>;
export type IEndpointSyncAPI = IResponseAPI<{
  totalFlagged: number;
  totalFetched: number;
  version: string;
}>;
export type IEndpointPurgeAPI = IResponseAPI<{
  deletedVersions: number;
  deletedEndpoints: number;
}>;
export type IEndpointUploadAPI = IResponseAPI<{
  updatedCount: number;
  completedCount: number;
}>;

// =============
// Agent Version
export type IAgentVersionAPI = IResponseAPI<IAgentVersion[]>;
