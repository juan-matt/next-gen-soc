// ==============
// Authentication
export interface IUser {
  id?: string;
  email?: string;
  username?: string | null;
  name?: string | null;
  image?: string | null;
  isActive?: boolean;

  userPermissions?: IUserPermission[];

  lastLoginAt?: Date | null;
  mfaEnabledAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ISession {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  token?: string;
}

export interface IContextSession {
  session: ISession | null;
  permissions: string[] | null;
  isLoading: boolean;
  hasPermission: (permission: string) => boolean;
  getSession: () => Promise<ISession | null>;
  handleLogin: (
    username: string,
    password: string,
    continueParam: string | undefined
  ) => Promise<'mfa' | void>;
  // Second login step when the user has 2FA on (code or recovery code).
  handleVerifyMfa: (code: string, continueParam: string | undefined) => Promise<boolean>;
  // [SSO Microsoft Entra] disabled — restore this signature to re-enable SSO
  // handleLogin: (continueParam: string | undefined) => void;
  handleLogout: () => void;
}

// =============
// Authorization
export interface IMenu {
  id?: string;
  name?: string;
  path?: string | null;
  sortOrder?: number;
  parentMenuId?: string | null;

  parentMenu?: IMenu | null;
  subMenu?: IMenu[];
  permissions?: IPermission[];

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IPermission {
  id?: string;
  name?: string;

  menuId?: string | null;
  menu?: IMenu | null;
  userPermissions?: IUserPermission[];

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IUserPermission {
  id?: string;

  userId?: string;
  permissionId?: string;
  user?: IUser;
  permission?: IPermission;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IPermissionGroup {
  menuName: string;
  view?: IPermission;
  manage?: IPermission;
}

// =========
// Audit Log
export interface IAuditLog {
  id?: string;
  userId?: string | null;
  method?: string;
  path?: string;
  statusCode?: number | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  action?: string | null;
  detail?: string | null;

  user?: IUser | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

// =======
// Weather
export interface IWeatherHourly {
  time?: string | null;
  temperature?: number | null;
  weatherCode?: number | null;
  precipitationProbability?: number | null;
}

export interface IWeather {
  temperature?: number | null;
  apparentTemperature?: number | null;
  weatherCode?: number | null;
  humidity?: number | null;
  precipitation?: number | null;
  uvIndex?: number | null;
  sunrise?: string | null;
  sunset?: string | null;
  hourly?: IWeatherHourly[] | null;
}

// ======
// Master
export interface IUseCaseCategory {
  id?: string;
  identifier?: string;
  name?: string;
  description?: string;
  sortOrder?: number;

  useCases?: IUseCase[];

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ITool {
  id?: string;
  code?: string;
  name?: string;

  rules?: IRule[];

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ICustomer {
  id?: string;
  code?: string;
  name?: string;
  emails?: string | null;
  isMonitored?: boolean;
  isDataRBAC?: boolean;
  architectureFile?: string | null;
  architectureImage?: string | null;
  jiraProject?: string | null;
  jiraOrganizationId?: number | null;
  jiraPlatformIssueId?: number | null;
  jiraSecurityIncidentId?: number | null;

  detailRules?: IDetailRule[];
  chronicle?: IChronicle | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IChronicle {
  id?: string;
  name?: string;
  gCustomerId?: string;
  gcpProjectNumber?: string;
  region?: string;
  serviceAccount?: string | null;

  customer?: ICustomer;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IAsset {
  id?: string;
  dataSource?: string | null;
  vendor?: string | null;
  product?: string | null;
  version?: string | null;
  hostname?: string | null;
  ipAddress?: string | null;
  location?: string | null;
  logType?: string | null;
  ingestionMethod?: string | null;
  query?: string | null;
  threshold?: number;
  sensitiveData?: string | null;
  isMonitored?: boolean;
  isSnoozed?: boolean;

  customerId?: string;
  customer?: ICustomer;
  logAbsenceExecutions?: ILogAbsenceExecution[];
  logAbsenceAlerts?: ILogAbsenceAlert[];
  ingestion?: {
    status: 'up' | 'down' | 'unmonitored' | 'archived';
    sla: number | null;
    downMinutes: number;
    openSince: string | null;
    lastCheckedAt: string | null;
  } | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ILogAbsenceExecution {
  id?: string;
  query?: string | null;
  startTime?: Date;
  endTime?: Date;
  errorMessage?: string | null;
  eventCount?: number;

  asset?: IAsset;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ILogAbsenceAlert {
  id?: string;
  status?: string;
  startTime?: Date;
  endTime?: Date | null;
  originalThreshold?: number | null;
  jiraTicketKey?: string | null;

  asset?: IAsset;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

// ============
// MITRE ATT&CK
export interface ITactic {
  id?: string;
  code?: string;
  name?: string;
  description?: string;
  version?: string;
  url?: string;
  createdAtMITRE?: Date;
  modifiedAtMITRE?: Date;
  sortOrder?: number;

  techniques?: ITechnique[];

  coverage?: IMITREATTACKCoverage;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ITechnique {
  id?: string;
  code?: string;
  name?: string;
  description?: string;
  version?: string;
  url?: string;
  createdAtMITRE?: Date;
  modifiedAtMITRE?: Date;
  parentTechniqueId?: string | null;

  tactics?: ITactic[];
  parentTechnique?: ITechnique | null;
  subTechniques?: ITechnique[];
  useCases?: IUseCase[];
  hasLogTypes?: boolean | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IMITREATTACKCoverage {
  count: number;
  useCases: IUseCase[];
}

export interface ITechniqueDataQuality {
  code: string;
  score: number;
  color?: string;
  matchedCount?: number;
  neededCount?: number;
}

export interface ISyncLogItem {
  type: 'created' | 'updated' | 'deleted' | 'restored';
  category: 'tactic' | 'technique' | 'sub-technique';
  code: string;
  name: string;
  description?: string;
  version?: string;
  url?: string;
}

// ========
// Use Case
export interface IUseCase {
  id?: string;
  name?: string;
  description?: string;
  classification?: string | null;
  severity?: string;
  riskScore?: number;
  frequency?: number | null;
  period?: number | null;
  threshold?: number | null;

  useCaseCategories?: IUseCaseCategory[];
  techniques?: ITechnique[];
  rules?: IRule[];

  createdById?: string | null;
  lastUpdatedById?: string | null;
  createdBy?: IUser | null;
  lastUpdatedBy?: IUser | null;

  useCaseCategoryIds?: string[] | null;
  techniqueIds?: string[] | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IRule {
  id?: string;
  detection?: string;
  useCaseId?: string;
  toolId?: string;

  useCase?: IUseCase;
  tool?: ITool;
  detailRules?: IDetailRule[];

  createdById?: string | null;
  lastUpdatedById?: string | null;
  createdBy?: IUser | null;
  lastUpdatedBy?: IUser | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IDetailRule {
  id?: string;
  detection?: string | null;
  detectionDraft?: string | null;
  isPendingDeployment?: boolean;
  jiraTicketKey?: string | null;

  chronicleResourceName?: string | null;
  chronicleLiveStatus?: boolean | null;
  chronicleAlerting?: boolean | null;
  chronicleArchive?: boolean | null;

  ruleId?: string;
  customerId?: string;
  rule?: IRule;
  customer?: ICustomer;

  createdById?: string | null;
  lastUpdatedById?: string | null;
  createdBy?: IUser | null;
  lastUpdatedBy?: IUser | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IUseCaseCoverage {
  tactics: ITactic[];
  useCaseCategories: IUseCaseCategory[];
}

export interface IChronicleConfiguration {
  id?: string | null;
  chronicleResourceName?: string | null;
  chronicle?: IChronicle | null;
}

export interface IChronicleRuleStatus {
  liveStatus?: boolean;
  alerting?: boolean;
  archive?: boolean;
}

export interface IKeyValue {
  key?: string;
  value?: string;
}

export interface IRuleTestDetection {
  id?: string | null;
  ruleName?: string | null;
  severity?: string | null;
  riskScore?: number | null;
  eventCount?: number | null;
  startTime?: string | null;
  endTime?: string | null;
  detectionFields?: IKeyValue[] | null;
  outcomes?: IKeyValue[] | null;
}

export type IRuleTestResult =
  | { status: 'success'; endTime: string; detections: IRuleTestDetection[] }
  | { status: 'error'; error: string };

export interface IRuleBacktestStats {
  totalDetection: number;
  averagePerDay: number;
  peakPerDay: number;
  chartImage?: string | null;
}

export interface IRuleBacktest {
  detection: string;
  timeRange: string;
  proposed: IRuleBacktestStats;
  existing?: IRuleBacktestStats | null;
}

export interface ISyncGitHubConflict {
  filePath: string;
  status?: 'synced' | 'conflict' | 'skipped' | null;
  localContent?: string | null;
  gheContent?: string | null;
}

export interface ISyncGitHub {
  synced: number;
  skipped: number;
  filePaths: string[];
  conflicts: ISyncGitHubConflict[];
}

export interface ISyncChronicleConflict {
  type?: 'conflict' | 'missing' | 'pending' | 'over';
  chronicleResourceName?: string;
  ruleName?: string;
  detailRuleId?: string;
  customerId?: string;
  customerCode?: string;
  customerName?: string;
  localRule?: IDetailRule;
  remoteRule?: Record<string, any>;
}

export interface IParsedYaraL {
  name?: string;
  description?: string;
  severity?: string;
  classification?: string;
  cyberKillChainIdentifiers?: string[];
  techniqueCodes?: string[];
  riskScore?: number;
}

// ==========
// Enrichment
export interface IIP {
  id?: string;
  ipAddress?: string;
  ipVersion?: number;
  score?: number;
  report?: number;
  isp?: string;
  countryCode?: string;
  countryName?: string;
  isTor?: boolean;
  usageType?: string;

  isValid?: boolean;
  isPrivate?: boolean;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

// ==========
// Secret Key
export interface ISecretKey {
  id?: string;
  toolName?: string;
  tag?: string | null;
  startedAt?: Date;
  expiredAt?: Date | null;
  participants?: string | null;

  createdById?: string | null;
  lastUpdatedById?: string | null;
  createdBy?: IUser | null;
  lastUpdatedBy?: IUser | null;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

// =============
// Ticket Record
export interface ITicketRecord {
  id?: string;

  soarCaseId?: string;
  soarCaseName?: string;
  soarTags?: string;
  soarEnvironment?: string;
  soarAssignee?: string;
  soarCreatedAt?: Date | null;

  jiraTicketKey?: string;
  jiraSummary?: string;
  jiraCaseId?: string;
  jiraStatus?: string;
  jiraAssignee?: string;
  jiraTTD?: string;
  jiraTTR?: string;
  jiraFirstEvent?: Date | null;
  jiraFirstAlert?: Date | null;
  jiraCreatedAt?: Date;

  isSync?: boolean;
  isSyncCompletely?: boolean;

  emailSent?: boolean;
  emailSentAt?: Date | null;

  isClosed?: boolean;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

// ========
// Log Type
export interface IDataSource {
  id?: string;
  code?: string;
  name?: string;
  url?: string;

  dataSourceTechniques?: IDataSourceTechnique[];
  dataSourceLogTypes?: IDataSourceLogType[];

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IDataSourceTechnique {
  id?: string;
  dataSourceId?: string;
  techniqueId?: string;
  source?: 'sync' | 'manual';
  isEdit?: boolean;

  dataSource?: IDataSource;
  technique?: ITechnique;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface IDataSourceLogType {
  id?: string;
  dataSourceId?: string;
  logType?: string;
  source?: 'sync' | 'manual';
  isEdit?: boolean;

  dataSource?: IDataSource;

  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}

export interface ISyncChangelogEntry {
  logType?: string;
  dsCode?: string;
  dsName?: string;
}

export interface ITechniqueSyncChangelogEntry {
  techniqueCode?: string;
  techniqueName?: string;
  dsCode?: string;
  dsName?: string;
}

export interface IBroadcast {
  to?: string;
  cc?: string;
  bcc?: string;
  title?: string;
  body?: string;
}
