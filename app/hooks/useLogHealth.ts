import type { IDailyPoint, IFieldFill, IProfileField, IRecReview } from '@/utils/log-health-core';

export interface ILogHealthSettings {
  collector: string;
  retentionDays: number;
  maxDelayMinutes: number;
  periodDays: number;
  protectedLogTypes: string[];
}

export interface ILogHealthRun {
  id: string;
  customerId: string;
  customerName: string;
  status: 'running' | 'done' | 'failed';
  periodDays: number;
  step: string | null;
  message: string | null;
  warnings: string[];
  hasBytes: boolean;
  summary: {
    logTypes?: number;
    totalEvents?: number;
    totalBytes?: number | null;
    avgScore?: number | null;
    issues?: number;
    candidates?: number;
    savingEvents?: number;
    savingBytes?: number | null;
    unconstrainedRules?: number;
    rules?: number;
    source?: 'mcp' | 'chronicle';
    bytesSource?: 'ingestion' | 'monitoring' | null;
    scoring?: { bands: { good: number; poor: number }; fields: { okRate: number; highBelow: number } };
  };
  aiSummary: { summary: string; priorities: string[] } | null;
  review: { status: 'running' | 'done' | 'failed' | null; step: string | null; message: string | null; at: string | null };
  createdAt: string;
  finishedAt: string | null;
}

export interface ILogHealthClient {
  id: string;
  code: string;
  name: string;
  connected: boolean;
  access: 'mcp' | 'chronicle' | null;
  settings: ILogHealthSettings;
  latestRun: ILogHealthRun | null;
}

export interface ILogHealthResult {
  id: string;
  logType: string;
  events: number;
  bytes: number | null;
  daily: IDailyPoint[];
  lastEventAt: string | null;
  avgDelaySec: number | null;
  maxDelaySec: number | null;
  lateEvents: number | null;
  genericEvents: number | null;
  fieldFill: IFieldFill[];
  rulesUsing: { name: string; useCase: string }[];
  trend: 'stable' | 'drop' | 'spike' | 'silent' | null;
  score: number;
  issues: { severity: 'high' | 'medium' | 'low'; text: string }[];
  ingestion: { logs: number; failed: number; drops: number } | null;
}

export interface ILogHealthRunDetail extends ILogHealthRun {
  results: ILogHealthResult[];
}

export interface ILogProfile {
  logType: string;
  category: string;
  source: string;
  docUrl: string | null;
  fields: IProfileField[];
  notes: string | null;
  saved: boolean;
}

export interface ILogFilterRec {
  id: string;
  logType: string;
  eventType: string | null;
  productEventType: string | null;
  events: number;
  share: number;
  estBytes: number | null;
  savingBytes: number | null;
  savingEvents: number;
  label: 'keep' | 'candidate' | 'protected';
  action: 'keep' | 'drop' | 'sample' | 'aggregate';
  reason: string;
  risk: 'low' | 'medium' | 'high';
  usedBy: { name: string; useCase: string }[];
  review: IRecReview | null;
  status: 'proposed' | 'accepted' | 'rejected';
  note: string | null;
  rejectReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface ILogFilteringData {
  run: ILogHealthRun | null;
  running: boolean;
  settings: ILogHealthSettings;
  recs: ILogFilterRec[];
  logTypes: Record<string, { events: number; bytes: number | null }>;
}

export const ACCESS_LABEL: Record<string, string> = { mcp: 'SecOps MCP connection', chronicle: 'Chronicle API key (Manage > Customer)' };

export const TREND_LABEL: Record<string, string> = { stable: 'Stable', drop: 'Dropped', spike: 'Spiked', silent: 'Silent' };
export const LABEL_TEXT: Record<string, string> = { candidate: 'Filter candidate', keep: 'Keep', protected: 'Keep in full' };
export const ACTION_TEXT: Record<string, string> = { drop: 'Drop', sample: 'Sample 1 in 10', aggregate: 'Aggregate', keep: 'Keep' };
export const VERDICT_TEXT: Record<string, string> = {
  supports: 'Sources support it',
  caution: 'Sources advise caution',
  against: 'Sources say keep it',
  no_evidence: 'No trusted source found'
};
export const BYTES_SOURCE_TEXT: Record<string, string> = { ingestion: 'SecOps ingestion metrics', monitoring: 'Cloud Monitoring' };
export const STATUS_TEXT: Record<string, string> = { proposed: 'Proposed', accepted: 'Accepted', rejected: 'Rejected' };

export const scoreTone = (score: number, bands: { good: number; poor: number } = { good: 85, poor: 60 }): { color: 'success' | 'warning' | 'error'; label: string } =>
  score >= bands.good ? { color: 'success', label: 'Good' } : score >= bands.poor ? { color: 'warning', label: 'Needs work' } : { color: 'error', label: 'Poor' };
