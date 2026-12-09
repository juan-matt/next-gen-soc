import {
  IAsset,
  IAuditLog,
  IChronicleConfiguration,
  IChronicleRuleStatus,
  ICustomer,
  IDataSource,
  IDataSourceLogType,
  IDetailRule,
  IIP,
  IMenu,
  IPermission,
  IRule,
  IRuleTestDetection,
  ISecretKey,
  ISession,
  ISyncChangelogEntry,
  ISyncChronicleConflict,
  ISyncGitHub,
  ISyncLogItem,
  ITactic,
  ITechnique,
  ITechniqueDataQuality,
  ITechniqueSyncChangelogEntry,
  ITicketRecord,
  ITool,
  IUseCase,
  IUseCaseCategory,
  IUseCaseCoverage,
  IUser
} from '@/interfaces/core';

interface IResponseAPI<T> {
  isSuccess: boolean;
  message?: string;
  data?: T;
}

// =======
// General
export type IServerTimeAPI = IResponseAPI<Date>;

// ==============
// Authentication
export type IUserAPI = IResponseAPI<IUser[]>;
export type ISessionAPI = IResponseAPI<ISession> & {
  permissions?: string[];
};

// =============
// Authorization
export type IMenuAPI = IResponseAPI<IMenu[]>;
export type IPermissionAPI = IResponseAPI<IPermission[]>;
export type ICheckPermissionAPI = IResponseAPI<null>;

// =========
// Audit Log
export type IAuditLogAPI = IResponseAPI<IAuditLog[]>;

// ======
// Master
export type IUseCaseCategoryAPI = IResponseAPI<IUseCaseCategory[]>;
export type IToolAPI = IResponseAPI<ITool[]>;
export type ICustomerAPI = IResponseAPI<ICustomer[]>;
export type IAssetAPI = IResponseAPI<IAsset[]> & {
  dataSources?: string[];
  vendors?: string[];
  products?: string[];
  logTypes?: string[];
  ingestionMethods?: string[];
  udmEventCount?: number;
};

// ============
// MITRE ATT&CK
export interface IMITREATTACKSyncAPI {
  isSuccess: boolean;
  message?: string;
  data?: ISyncLogItem[];
}
export type ITacticAPI = IResponseAPI<ITactic[]>;
export type ITechniqueAPI = IResponseAPI<ITechnique[]>;

// ========
// Use Case
export type IUseCaseAPI = IResponseAPI<IUseCase[]> & {
  classifications?: string[];
  chronicleSyncItems?: ISyncChronicleConflict[];
};
export type IRuleAPI = IResponseAPI<IRule[]>;
export type IDetailRuleAPI = IResponseAPI<IDetailRule[]> & {
  chronicleResourceName?: string;
  ruleText?: string;
  isValid?: boolean;
  diagnostics?: Record<string, any>[];
};
export type IDetailRuleTestAPI = IResponseAPI<IDetailRule[]> & {
  detections?: IRuleTestDetection[];
  endTime?: string;
};
export type IDetailRuleJiraBacktestAPI = IResponseAPI<null>;
export type IDetailRuleJiraValidateAPI = IResponseAPI<{
  status: 'match' | 'mismatch' | 'not_found' | 'bypass';
}>;
export type IUseCaseCoverageAPI = IResponseAPI<IUseCaseCoverage>;
export type ICuratedCoverageAPI = IResponseAPI<{
  all: Record<string, number>;
  alerting: Record<string, number>;
  live: Record<string, number>;
  totalRules: number;
}>;
export type IChronicleRuleStatusAPI = IResponseAPI<IChronicleRuleStatus>;
export type IChronicleConfigurationAPI = IResponseAPI<IChronicleConfiguration>;
export type ISyncGitHubAPI = IResponseAPI<ISyncGitHub>;
export type ITechniqueDataQualityAPI = IResponseAPI<{
  techniques: ITechniqueDataQuality[];
  customerLogTypeCount: number;
  logTypes: string[];
}>;

// ==========
// Enrichment
export type IIPAPI = IResponseAPI<IIP[]> & {
  error?: string;
};

// ==========
// Secret Key
export type ISecretKeyAPI = IResponseAPI<ISecretKey[]> & {
  tags?: string[];
};

// =============
// Ticket Record
export type ITicketRecordAPI = IResponseAPI<ITicketRecord[]> & { jiraUrl?: string | null };

// =========
// Broadcast
export type IBroadcastAPI = IResponseAPI<null>;
export type IBroadcastPreviewAPI = IResponseAPI<{
  html: string;
  isEmpty: boolean;
}>;

// ========
// Log Type
export type ILogTypeAPI = IResponseAPI<{
  dataSources: IDataSource[];
}>;
export type ILogTypeUnmappedAPI = IResponseAPI<{
  unmappedLogTypes: string[];
}>;
export type ILogTypeMappingAPI = IResponseAPI<IDataSourceLogType>;
export type ILogTypeTechniqueAPI = IResponseAPI<null>;
export type IDataQualitySyncAPI = IResponseAPI<{
  dataSourcesUpserted: number;
  logTypes: {
    added: ISyncChangelogEntry[];
    removed: ISyncChangelogEntry[];
    preserved: number;
    manualPreserved: ISyncChangelogEntry[];
  };
  techniques: {
    added: ITechniqueSyncChangelogEntry[];
    removed: ITechniqueSyncChangelogEntry[];
    preserved: number;
    manualPreserved: ITechniqueSyncChangelogEntry[];
  };
}>;
