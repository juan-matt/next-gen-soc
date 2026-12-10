// Types and labels for Use Case > Detection Validation (BAS phase 1).

export type BasResult = 'not_tested' | 'waiting' | 'validated' | 'detected_other' | 'missed' | 'gap';

export const BAS_RESULT_LABEL: Record<BasResult, string> = {
  not_tested: 'Not tested',
  waiting: 'Waiting',
  validated: 'Validated',
  detected_other: 'Detected (other rule)',
  missed: 'Missed',
  gap: 'Gap'
};

export const BAS_RESULT_COLOR: Record<BasResult, 'default' | 'info' | 'success' | 'warning' | 'error' | 'secondary'> = {
  not_tested: 'default',
  waiting: 'info',
  validated: 'success',
  detected_other: 'secondary',
  missed: 'error',
  gap: 'warning'
};

export const BAS_RESULT_HELP: Record<BasResult, string> = {
  not_tested: 'The test has not been run yet.',
  waiting: 'Run, but the alert window is still open. Verify again later.',
  validated: 'A rule expected for this technique raised an alert in SecOps.',
  detected_other: 'An alert mentioning the technique fired, but not from the expected rule.',
  missed: 'Rules exist for this technique but none raised an alert in the window.',
  gap: 'The client has no rule for this technique and no alert fired.'
};

export const BAS_RUN_STATUS_LABEL: Record<string, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  completed: 'Completed'
};

export const BAS_PLATFORM_LABEL: Record<string, string> = {
  windows: 'Windows',
  linux: 'Linux',
  macos: 'macOS',
  iaas: 'Cloud IaaS (AWS, Azure, GCP)',
  'azure-ad': 'Entra ID (Azure AD)',
  'office-365': 'Microsoft 365',
  'google-workspace': 'Google Workspace',
  containers: 'Containers / Kubernetes'
};

// Cloud and SaaS platforms: tests change a tenant, so they need a test tenant.
export const BAS_CLOUD_PLATFORMS = ['iaas', 'azure-ad', 'office-365', 'google-workspace', 'containers'];

// What the "host" field means per platform.
export const basTargetLabel = (platform: string): string =>
  platform === 'iaas'
    ? 'Test cloud account / project'
    : platform === 'containers'
      ? 'Test cluster / node'
      : BAS_CLOUD_PLATFORMS.includes(platform)
        ? 'Test tenant / account'
        : 'Test host name';

export interface IBasSummary {
  total: number;
  executed: number;
  validated: number;
  detectedOther: number;
  missed: number;
  gap: number;
  waiting: number;
  detectionRate: number | null;
}

export interface IBasRunRow {
  id: string;
  name: string;
  customerId: string;
  customerName: string;
  hostName: string | null;
  platform: string;
  status: string;
  windowMinutes: number;
  verifiedAt: string | null;
  createdAt: string;
  createdByName: string | null;
  summary: IBasSummary;
}

export interface IExpectedRule {
  detailRuleId: string;
  useCaseName: string;
  ruleName: string | null;
  chronicleRuleId: string | null;
  live: boolean | null;
  alerting: boolean | null;
}

export interface IMatchedAlert {
  id: string;
  title: string;
  time: string | null;
  severity: string | null;
  kind: 'rule' | 'technique';
  hostConfirmed: boolean;
}

export interface IAtomicPrereq {
  description: string;
  check: string | null;
  get: string | null;
}

export interface IBasTest {
  id: string;
  sortOrder: number;
  techniqueCode: string;
  techniqueName: string;
  tactic: string | null;
  atomicGuid: string;
  atomicName: string;
  description: string | null;
  executor: string;
  elevationRequired: boolean;
  command: string;
  cleanupCommand: string | null;
  prereqs: IAtomicPrereq[];
  warnings: string[];
  expectedRules: IExpectedRule[];
  status: 'pending' | 'executed' | 'skipped';
  executedAt: string | null;
  result: BasResult;
  resultSource: 'auto' | 'manual' | null;
  matchedAlerts: IMatchedAlert[];
  latencySec: number | null;
  notes: string | null;
  verifiedAt: string | null;
}

export interface IBasRun extends Omit<IBasRunRow, 'summary'> {
  secopsConnected: boolean;
  notes: string | null;
  verifyMessage: string | null;
  summary: IBasSummary;
  tests: IBasTest[];
}

export interface IAtomicTechnique {
  code: string;
  name: string;
  tactics: string[];
  testCount: number;
  blocked: boolean;
  network: boolean;
  ruleCount: number;
  latest: { result: BasResult; at: string; runId: string } | null;
}

export interface IAtomicTest {
  guid: string;
  name: string;
  description: string;
  executor: string;
  elevationRequired: boolean;
  command: string;
  cleanupCommand: string | null;
  prereqs: IAtomicPrereq[];
  arguments: { name: string; description: string; default: string }[];
  warnings: string[];
  platforms: string[];
}

export interface IAtomicTechniqueTests {
  code: string;
  name: string;
  tactics: string[];
  tests: IAtomicTest[];
  expectedRules: IExpectedRule[];
}

export const fmtLatency = (seconds: number | null): string => {
  if (seconds === null) return '-';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${(seconds / 3600).toFixed(1)}h`;
};
