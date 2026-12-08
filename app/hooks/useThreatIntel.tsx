import { IThreatProfile } from '@/utils/threat-profile-types';
import type { ITriageOutput } from '@/utils/triage-prompt';
import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

// ===== Types shared by the Threat Intel pages =====

export type Priority = 'critical' | 'high' | 'medium' | 'low';

export interface ITiClient {
  id: string;
  code: string;
  name: string;
  platforms: string[];
  logTypeCount: number;
  matches: number;
  highPriority: number;
  readyToHunt: number;
  lastRun: {
    result: string;
    hitCount: number | null;
    ranAt: string;
    platform: string;
    huntTitle: string;
  } | null;
}

export interface ITiKeyword {
  id: string | null;
  type: string;
  value: string;
  customerIds: string[];
  isActive: boolean;
  isDerived: boolean;
}

export interface IArticleAnalysis {
  summary: {
    whatHappened: string;
    whoIsAtRisk: string;
    whatToCheck: string;
    priority: Priority;
    priorityReason: string;
  };
  techniques: { id: string; name: string }[];
  tools: string[];
  products: { vendor: string; product: string; versions: string }[];
  cves: string[];
}

export interface ITiArticle {
  id: string;
  link: string;
  title: string;
  source: string;
  summary: string | null;
  image: string | null;
  origin: string;
  publishedAt: string | null;
  matchedKeywords: { type: string; value: string }[];
  matchedClients: { id: string; name: string }[];
  analysisStatus: 'pending' | 'running' | 'done' | 'failed';
  analysis?: IArticleAnalysis | null;
  priority: Priority | null;
  analysisError: string | null;
  analyzedAt: string | null;
  createdAt: string;
  iocCount: number;
  huntCount: number;
}

export interface ITiIocEnrichment {
  checkedAt: string;
  misp?: {
    events: { id: string; info: string; url: string; threatLevel: string | null }[];
    tags: string[];
    lastSeen: string | null;
    toIds: boolean;
  };
  abuseipdb?: {
    score: number;
    totalReports: number;
    distinctUsers: number;
    country: string | null;
    isp: string | null;
    usageType: string | null;
    isTor: boolean;
    isWhitelisted: boolean;
    lastReportedAt: string | null;
    url: string;
  };
}

export interface ITiIoc {
  id: string;
  type: string;
  value: string;
  source: string;
  note: string | null;
  createdAt: string;
  enrichment?: ITiIocEnrichment | null;
  enrichedAt?: string | null;
}

export interface ITiHuntLog {
  id: string;
  huntId: string;
  customerId: string | null;
  customerName: string | null;
  platform: string;
  result: string;
  hitCount: number | null;
  timeRange: string | null;
  notes: string | null;
  ranAt: string;
  createdAt: string;
  source?: string; // manual | secops_mcp
  status?: string; // running | summarizing | done | failed
  query?: string | null;
  sample?: string | null; // JSON IHuntRunSample
  error?: string | null;
  hunt?: {
    id: string;
    title: string;
    type: string;
    article: { id: string; title: string } | null;
  };
}

export interface ITiHunt {
  id: string;
  type: 'ioc' | 'hypothesis';
  title: string;
  hypothesis: string | null;
  status: string;
  customerId: string | null;
  customerName: string | null;
  secopsQuery: string | null;
  sentinelQuery: string | null;
  queryNotes: string | null;
  queryStatus: string;
  queryError: string | null;
  logs: ITiHuntLog[];
  createdAt: string;
}

export interface ITiHuntRow {
  id: string;
  type: 'ioc' | 'hypothesis';
  title: string;
  hypothesis: string | null;
  status: string;
  customerId: string | null;
  customerName: string | null;
  article: { id: string; title: string; priority: string | null } | null;
  hasSecops: boolean;
  hasSentinel: boolean;
  queryStatus: string;
  queryError: string | null;
  logCount: number;
  lastLog: ITiHuntLog | null;
  createdAt: string;
  updatedAt: string;
}

export interface ITiArticleDetail extends ITiArticle {
  hasContent: boolean;
  iocs: ITiIoc[];
  hunts: ITiHunt[];
}

export interface IAiSearchResult {
  title: string;
  url: string;
  summary: string;
  source: string;
}


export interface ITiThreatModelRow {
  id: string;
  company: string;
  website: string | null;
  sector: string | null;
  countries: string | null;
  searchWeb: boolean;
  compareLogs: boolean;
  customerId: string | null;
  customerName: string | null;
  fileNames: string[];
  status: string;
  error: string | null;
  riskLevel: Priority | null;
  threatCount: number;
  gapCount: number;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface ITiThreatModel {
  id: string;
  company: string;
  website: string | null;
  sector: string | null;
  countries: string | null;
  notes: string | null;
  searchWeb: boolean;
  compareLogs: boolean;
  customerId: string | null;
  customerName: string | null;
  files: { name: string; type: string; size: number }[];
  status: string;
  result: IThreatProfile | Record<string, unknown> | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface IApiResponse<T> {
  isSuccess: boolean;
  message: string;
  data?: T;
}

export const RUNNING_STATUSES = ['running', 'queued', 'researching', 'drafting'];

// ===== Data hooks =====

const useAuthHeader = () => {
  const { getSession } = useSession();
  return async () => {
    const session = await getSession();
    return { Authorization: `Bearer ${session?.token}` };
  };
};

// GET a resource. `poll` returns a refresh interval (ms) from the current
// data, so pages poll only while an AI job is running.
export function useTiData<T>(
  key: string | null,
  poll?: (data: T | undefined) => number,
  options: { keepPreviousData?: boolean } = {}
) {
  const authHeader = useAuthHeader();
  const { onError } = useLoading();
  const { data, mutate, isLoading, isValidating } = useSWR<T | undefined>(
    key,
    async (): Promise<T | undefined> => {
      const response: IApiResponse<T> = (
        await axiosMain.get(key!, { headers: await authHeader() })
      ).data;
      if (!response.isSuccess) {
        onError(response.message ?? ETemplateError.err400, false);
        return undefined;
      }
      return response.data;
    },
    {
      refreshInterval: poll ? (latest) => poll(latest) : 0,
      revalidateOnFocus: false,
      keepPreviousData: options.keepPreviousData ?? false
    }
  );
  return { data, mutate, isLoading, isValidating };
}

// POST/PUT/DELETE with a loading toast. Returns the API response.
export function useTiAction() {
  const authHeader = useAuthHeader();
  const { isLoading, onStart, onFinish } = useLoading();

  const run = async <R = unknown,>(
    method: 'post' | 'put' | 'patch' | 'delete',
    url: string,
    payload?: unknown,
    startMessage = 'Saving. Please wait...',
    options: { silent?: boolean; multipart?: boolean } = {}
  ): Promise<IApiResponse<R>> => {
    if (!options.silent) onStart(startMessage);
    try {
      const headers: Record<string, string> = await authHeader();
      if (options.multipart) headers['Content-Type'] = 'multipart/form-data';
      const response: IApiResponse<R> = (
        method === 'delete'
          ? await axiosMain.delete(url, { headers })
          : await axiosMain[method](url, payload ?? {}, {
              headers,
              timeout: 300_000
            })
      ).data;
      if (!options.silent) {
        onFinish(response.message ?? ETemplateError.err400, response.isSuccess);
      }
      return response;
    } catch {
      if (!options.silent) onFinish(ETemplateError.err500other, false);
      return { isSuccess: false, message: ETemplateError.err500other };
    }
  };

  return { isAction: isLoading, run };
}

export interface ITiClientOption {
  id: string;
  code: string;
  name: string;
  platforms: string[];
  logTypeCount: number;
}

export interface IAiCapabilities {
  provider: { name: string; provider: string; model: string } | null;
  webSearch: { name: string; provider: string; label: string } | null;
  readsFiles: boolean;
  enrichment?: { misp: boolean; abuseipdb: boolean };
}

export interface IUdmEventSummary {
  time: string | null;
  eventType: string | null;
  product: string | null;
  principal: string | null;
  target: string | null;
  detail: string | null;
}

export interface IHuntRunSample {
  moreAvailable: boolean;
  events: IUdmEventSummary[];
  raw: string[];
  aiSummary?: string;
}

export interface IUdmSearchResult {
  hitCount: number;
  moreAvailable: boolean;
  events: IUdmEventSummary[];
  raw: string[];
}

export interface ISecopsClient {
  id: string;
  code: string;
  name: string;
  region: string;
  hasServiceAccount: boolean;
}

export interface ISecopsTest {
  endpoint: string | null;
  toolCount: number;
  tools: string[];
  operations: Record<string, string | null>;
}

export type ISecopsAnalysisResult = ITriageOutput;

export interface ISecopsAnalysis {
  id: string;
  customerId: string;
  customerName: string | null;
  kind: 'case' | 'alert';
  externalId: string;
  title: string;
  status: string;
  result: ISecopsAnalysisResult | null;
  error: string | null;
  provider: string | null;
  startedAt: string;
  finishedAt: string | null;
  source?: string; // manual | playbook
  stage?: string | null;
  report?: string | null;
  alertTime?: string | null;
  input?: {
    caseId: string | null;
    alertIds: string[];
    alertName: string | null;
    ruleName: string | null;
    eventIds: string[];
    entities: { type: string; value: string }[];
  } | null;
  evidence?: ITriageEvidence | null;
  reportHtml?: string | null;
}

export interface ITriagePivot {
  type: string;
  value: string;
  query: string;
  hitCount: number;
  moreAvailable: boolean;
  byEventType: { name: string; count: number }[];
  byProduct: { name: string; count: number }[];
  first: string | null;
  last: string | null;
  sample: IUdmEventSummary[];
  error?: string;
}

export interface ITriageEvidence {
  window: { start: string; end: string; hours: number };
  secops: { connected: boolean; fetched: string[] };
  rawEvents: { source: string; events: IUdmEventSummary[]; raw: string[] };
  entities: { type: string; value: string; from: 'playbook' | 'secops' }[];
  pivots: ITriagePivot[];
  reputation: {
    type: string;
    value: string;
    misp?: ITiIocEnrichment['misp'];
    abuseipdb?: ITiIocEnrichment['abuseipdb'];
    demcIntel: { articleId: string; title: string }[];
  }[];
  notes: string[];
  caseData?: unknown;
  promptChars?: number;
}

export interface ITriageSettings {
  instructions: string;
  windowHours: number;
  maxEntities: number;
  defaultInstructions: string;
}

export const LOG_RUNNING = ['running', 'summarizing'];
