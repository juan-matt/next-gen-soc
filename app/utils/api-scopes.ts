// AgenticSOC API scopes and endpoints (shared by the server and the API Access page).

export const API_SCOPES = [
  { scope: 'incidents:write', label: 'Send incidents', help: 'Create, update and delete incidents for SOC Metrics.' },
  { scope: 'incidents:read', label: 'Read incidents', help: 'List the incidents behind SOC Metrics.' },
  { scope: 'metrics:read', label: 'Read SOC metrics', help: 'Mean times, SLA attainment, false-positive rate and trends.' },
  { scope: 'clients:read', label: 'Read clients', help: 'Client list.' },
  { scope: 'assets:read', label: 'Read assets', help: 'Assets (log sources) with their 7-day ingestion SLA.' },
  { scope: 'tenants:read', label: 'Read tenants', help: 'Ingestion SLA per tenant.' },
  { scope: 'threat-intel:read', label: 'Read threat intel', help: 'Threat intel articles and IOCs.' },
  { scope: 'detections:read', label: 'Read detections', help: 'Detection rules per client and their status.' },
  {
    scope: 'triage:write',
    label: 'AI alert triage',
    help: 'Send SecOps cases and alerts (e.g. from a SOAR playbook) for AI triage, and read the results.'
  }
] as const;

export type ApiScope = (typeof API_SCOPES)[number]['scope'];
export const API_SCOPE_NAMES = API_SCOPES.map((s) => s.scope) as ApiScope[];

export interface IApiEndpoint {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  scope: ApiScope | null;
  summary: string;
  params?: string;
}

export const API_ENDPOINTS: IApiEndpoint[] = [
  { method: 'GET', path: '/api/v1/ping', scope: null, summary: 'Check the key. Returns its name, scopes and client.' },
  {
    method: 'POST',
    path: '/api/v1/incidents',
    scope: 'incidents:write',
    summary: 'Send up to 500 incidents. The same externalId updates the incident.',
    params: 'Body: { "incidents": [ ... ] }'
  },
  {
    method: 'GET',
    path: '/api/v1/incidents',
    scope: 'incidents:read',
    summary: 'List incidents, newest first.',
    params: 'days, from, to, customerId, source (jira | secops | ticket | api), open=1, limit (max 2000), skip'
  },
  {
    method: 'DELETE',
    path: '/api/v1/incidents',
    scope: 'incidents:write',
    summary: 'Delete one incident sent through the API.',
    params: 'externalId'
  },
  {
    method: 'GET',
    path: '/api/v1/metrics',
    scope: 'metrics:read',
    summary: 'SOC metrics for a period (same figures as the SOC Metrics page).',
    params: 'days (default 30), from, to, customerId, source'
  },
  { method: 'GET', path: '/api/v1/clients', scope: 'clients:read', summary: 'Clients.' },
  {
    method: 'GET',
    path: '/api/v1/assets',
    scope: 'assets:read',
    summary: 'Assets with their ingestion status and 7-day SLA.',
    params: 'customerId, logType'
  },
  { method: 'GET', path: '/api/v1/tenants', scope: 'tenants:read', summary: 'Ingestion SLA per tenant.', params: 'window (24h | 7d | 30d)' },
  {
    method: 'GET',
    path: '/api/v1/threat-intel',
    scope: 'threat-intel:read',
    summary: 'Threat intel articles.',
    params: 'days (default 7), priority (critical | high | medium | low), limit (max 500)'
  },
  {
    method: 'GET',
    path: '/api/v1/iocs',
    scope: 'threat-intel:read',
    summary: 'IOCs found in threat intel articles.',
    params: 'days (default 7), type (ip | domain | url | md5 | sha1 | sha256 | email ...), limit (max 5000)'
  },
  {
    method: 'POST',
    path: '/api/v1/triage',
    scope: 'triage:write',
    summary: 'Send a SecOps case or alert for AI triage (raw logs, related events, MISP/AbuseIPDB, summary). Returns the triage id.',
    params: 'Body: { customerId, caseId, alertId(s), alertName, alertTime, entities, eventIds, alert, rerun } (see the Playbook tab of SecOps Cases & Alerts)'
  },
  {
    method: 'GET',
    path: '/api/v1/triage/{id}',
    scope: 'triage:write',
    summary: 'Status and result of one triage: verdict, severity and the summary in your template.',
    params: 'wait (seconds to wait for the result, max 90)'
  },
  {
    method: 'GET',
    path: '/api/v1/triage',
    scope: 'triage:write',
    summary: 'Latest triages, or the latest for one case or alert.',
    params: 'caseId, alertId, limit (max 200)'
  },
  {
    method: 'GET',
    path: '/api/v1/detections',
    scope: 'detections:read',
    summary: 'Detection rules per client with their live status.',
    params: 'customerId'
  }
];

// Fields accepted for each incident sent to POST /api/v1/incidents.
export const INCIDENT_FIELDS: { name: string; required?: boolean; help: string }[] = [
  { name: 'externalId', required: true, help: 'Your id for the incident (unique per source). Sending it again updates the incident.' },
  { name: 'title', required: true, help: 'Short title.' },
  { name: 'detectedAt', required: true, help: 'When the alert was raised (ISO 8601).' },
  { name: 'customerId', help: 'AgenticSOC client id, code or name. Keys tied to a client always use that client.' },
  { name: 'priority', help: 'P1-P4, or critical / high / medium / low.' },
  { name: 'verdict', help: 'true_positive, false_positive or benign.' },
  { name: 'status / isClosed', help: 'Free status text; isClosed true once closed.' },
  { name: 'useCase, ruleName, logSource, tactic', help: 'Where the incident came from (used in the breakdowns).' },
  { name: 'assignee, url, caseId', help: 'Owner, link and linked SOAR / SecOps case id.' },
  {
    name: 'firstEventAt, acknowledgedAt, notifiedAt, containedAt, remediatedAt, closedAt',
    help: 'Stage times (ISO 8601). Mean times and SLA attainment are worked out from these.'
  }
];
