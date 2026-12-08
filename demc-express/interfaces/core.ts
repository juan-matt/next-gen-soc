// ====
// SOAR
export interface ISOARInstance {
  name: string;
  url: string;
  key: string;
}

export interface ISOARIntegration {
  displayName: string;
  identifier: string;
  versionForDisplay: string;
  installedVersionForDisplay: string;
  version: number;
  installedVersion: number;
  sourceUrl: string;
  sourceName: string;
  releaseNotes: string[];
}

export interface ISOARCase {
  soarCaseId: string;
  soarCaseName: string;
  soarTags: string[];
  soarEnvironment: string;
  soarAssignee: string;
  soarCreatedAt: Date;
}

// =========
// Chronicle
export interface IChronicle {
  name: string;
  gCustomerId: string;
  gcpProjectNumber: string;
  region: string;
  serviceAccount: string | null;
}

export type IUDMQueryResult =
  | { status: 'success'; events: Record<string, any>[] }
  | { status: 'error'; error: string; statusCode?: number };

// ====
// JIRA
export interface ITicket {
  jiraSummary: string;
  jiraCaseId: string | null;
  jiraStatus: string;
  jiraAssignee: string;
  jiraTTD: string | null;
  jiraTTR: string | null;
  jiraFirstEvent: Date | null;
  jiraFirstAlert: Date | null;
  jiraCreatedAt: Date;
}

// ====
// Mail
export interface ILogAbsenceMail {
  alertId: string;
  assetId: string;
  ticketKey?: string | null;
  customerName: string;
  hostname: string | null;
  ipAddress: string | null;
  logType?: string;
  fullQuery: string;
  threshold?: number;
  status: 'open' | 'closed';
  startTime: Date;
  endTime: Date;
  to: string[];
  cc: string[];
}

export interface ILogAbsenceUnmonitoredMail {
  customerName: string;
  logType: string;
  fullQuery: string;
  startTime: Date;
  endTime: Date;
  to: string[];
  cc: string[];
}
