import { readJsonRpc } from '@/utils/ai';
import { decrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { GoogleAuth } from 'google-auth-library';
import 'server-only';

// Client for Google's hosted SecOps MCP server, one connection per AgenticSOC
// client, authenticated with the service account of the client's SecOps MCP
// connection (Admin > AI Provider > MCP Connectors), which is separate from
// the client's Chronicle settings. Google's docs disagree on tool names, argument
// casing and the endpoint host, so tools are discovered with tools/list and
// arguments are filled in from each tool's input schema.

export class SecopsError extends Error {}

export interface ISecopsTarget {
  customerId: string;
  name: string;
  projectId: string; // GCP project ID or number
  instanceId: string; // SecOps customer (instance) ID
  region: string;
  credentials: Record<string, unknown>;
  cacheKey: string; // changes whenever the connection is edited
  via?: SecopsVia; // 'api': Chronicle REST API (GET only) instead of the MCP server
}

// How AgenticSOC reaches a client's SecOps: the MCP server, or the Chronicle
// REST API (GET only) with the client's service account key.
export type SecopsVia = 'mcp' | 'api';
export type SecopsViaChoice = SecopsVia | 'auto';
export const SECOPS_VIA_LABEL: Record<SecopsVia, string> = {
  mcp: 'SecOps MCP',
  api: 'Chronicle API (GET)'
};
export const parseVia = (value: unknown): SecopsViaChoice =>
  value === 'mcp' || value === 'api' ? value : 'auto';

interface ITool {
  name: string;
  description?: string;
  inputSchema?: { properties?: Record<string, unknown>; required?: string[] };
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
}

const PROTOCOL_VERSION = '2025-06-18';
const CALL_TIMEOUT_MS = 180_000;
const SCOPES = ['https://www.googleapis.com/auth/cloud-platform'];

// Endpoint patterns from Google's docs; SECOPS_MCP_URL (with {region})
// overrides them.
const endpointCandidates = (region: string): string[] => {
  const custom = process.env.SECOPS_MCP_URL;
  if (custom) return [custom.replace('{region}', region)];
  return [
    `https://chronicle.${region}.rep.googleapis.com/mcp`,
    `https://${region}-chronicle.googleapis.com/mcp`
  ];
};

// ===== Targets =====

const NOT_CONNECTED = (name: string): string =>
  `${name} has no Google SecOps MCP connection. Add one in Admin > AI Provider > MCP Connectors.`;

export const getSecopsTarget = async (customerId: string): Promise<ISecopsTarget> => {
  const row = await prisma.secopsMcpConnections.findUnique({ where: { customerId } });
  const customer = await prisma.customers.findFirst({
    select: { id: true, name: true },
    where: { id: customerId, deletedAt: null }
  });
  if (!customer) throw new SecopsError('Client not found.');
  if (!row) throw new SecopsError(NOT_CONNECTED(customer.name));
  if (!row.isActive) {
    throw new SecopsError(`The Google SecOps MCP connection of ${customer.name} is disabled.`);
  }
  let credentials: Record<string, unknown>;
  try {
    credentials = JSON.parse(decrypt(row.serviceAccount));
  } catch {
    throw new SecopsError(`The service account stored for ${customer.name} could not be read.`);
  }
  return {
    customerId: customer.id,
    name: customer.name,
    projectId: row.projectId,
    instanceId: row.instanceId,
    region: row.region.toLowerCase(),
    credentials,
    cacheKey: `${row.id}:${row.updatedAt.getTime()}`
  };
};

// Which ways a client can be reached, without opening them.
export const secopsAccess = async (customerId: string): Promise<{ mcp: boolean; api: boolean }> => {
  const [mcp, chronicle] = await Promise.all([
    prisma.secopsMcpConnections.findUnique({ where: { customerId }, select: { isActive: true } }),
    prisma.chronicles.findFirst({ where: { customerId, deletedAt: null }, select: { serviceAccount: true } })
  ]);
  // The API can use the key of Manage > Customer, or the key stored with the MCP connection.
  return { mcp: !!mcp?.isActive, api: !!chronicle?.serviceAccount || !!mcp?.isActive };
};

// Target for the Chronicle REST API: the key in Manage > Customer first,
// else the key of the client's MCP connection (same service account).
const getSecopsApiTarget = async (customerId: string): Promise<ISecopsTarget> => {
  const customer = await prisma.customers.findFirst({
    select: { id: true, name: true },
    where: { id: customerId, deletedAt: null }
  });
  if (!customer) throw new SecopsError('Client not found.');
  const chronicle = await prisma.chronicles.findFirst({ where: { customerId, deletedAt: null } });
  if (chronicle?.serviceAccount) {
    if (!chronicle.gcpProjectNumber || !chronicle.gCustomerId || !chronicle.region) {
      throw new SecopsError(
        `The Chronicle settings of ${customer.name} are incomplete (project number, customer ID and region). Check Manage > Customer.`
      );
    }
    let credentials: Record<string, unknown>;
    try {
      credentials = JSON.parse(decrypt(chronicle.serviceAccount));
    } catch {
      throw new SecopsError(`The Chronicle service account key of ${customer.name} could not be read. Check Manage > Customer.`);
    }
    return {
      customerId: customer.id,
      name: customer.name,
      projectId: chronicle.gcpProjectNumber,
      instanceId: chronicle.gCustomerId,
      region: chronicle.region.toLowerCase(),
      credentials,
      cacheKey: `chronicle:${chronicle.id}:${chronicle.updatedAt.getTime()}`,
      via: 'api'
    };
  }
  try {
    return { ...(await getSecopsTarget(customerId)), via: 'api' };
  } catch {
    throw new SecopsError(
      `${customer.name} has no Chronicle service account key. Add it in Manage > Customer (Chronicle), or add a SecOps MCP connection.`
    );
  }
};

// Target by the chosen way. 'auto': the MCP connection when there is one, else the API.
export const getSecopsTargetVia = async (customerId: string, choice: SecopsViaChoice = 'auto'): Promise<ISecopsTarget> => {
  if (choice === 'mcp') return getSecopsTarget(customerId);
  if (choice === 'api') return getSecopsApiTarget(customerId);
  const access = await secopsAccess(customerId);
  return access.mcp ? getSecopsTarget(customerId) : getSecopsApiTarget(customerId);
};

// Forget cached tokens and sessions after a connection changes.
export const forgetSecops = (customerId: string): void => {
  connections.delete(customerId);
  for (const key of [...authClients.keys()]) {
    if (key.startsWith(`${customerId}|`)) authClients.delete(key);
  }
};

// Clients with an active SecOps MCP connection (for pickers).
export const listSecopsClients = async () => {
  const rows = await prisma.secopsMcpConnections.findMany({
    select: { customerId: true, region: true },
    where: { isActive: true }
  });
  const customers = await prisma.customers.findMany({
    select: { id: true, code: true, name: true },
    where: { id: { in: rows.map((row) => row.customerId) }, deletedAt: null },
    orderBy: { name: 'asc' }
  });
  return customers.map((customer) => ({
    ...customer,
    region: rows.find((row) => row.customerId === customer.id)?.region ?? '',
    hasServiceAccount: true
  }));
};

// Ids of clients with an active connection.
export const connectedCustomerIds = async (): Promise<string[]> =>
  (
    await prisma.secopsMcpConnections.findMany({
      select: { customerId: true },
      where: { isActive: true }
    })
  ).map((row) => row.customerId);

// ===== Transport =====

interface IConnection {
  endpoint: string;
  sessionId: string | null;
  tools: ITool[];
  toolsAt: number;
}

const connections = new Map<string, IConnection>();
const authClients = new Map<string, GoogleAuth>();
const TOOLS_TTL_MS = 10 * 60 * 1000;

const accessToken = async (target: ISecopsTarget): Promise<string> => {
  const key = `${target.customerId}|${target.cacheKey}`;
  let auth = authClients.get(key);
  if (!auth) {
    for (const old of [...authClients.keys()]) {
      if (old.startsWith(`${target.customerId}|`)) authClients.delete(old);
    }
    auth = new GoogleAuth({ credentials: target.credentials, scopes: SCOPES });
    authClients.set(key, auth);
  }
  try {
    const token = await auth.getAccessToken();
    if (!token) throw new Error('empty token');
    return token;
  } catch (error) {
    throw new SecopsError(
      `Could not get a Google access token for ${target.name}: ${(error instanceof Error ? error.message : 'unknown error').replace(/\.+$/, '')}.`
    );
  }
};

let rpcId = 1;

const post = async (
  target: ISecopsTarget,
  endpoint: string,
  sessionId: string | null,
  message: Record<string, unknown>
): Promise<Response> => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${await accessToken(target)}`,
    'x-goog-user-project': target.projectId,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': PROTOCOL_VERSION
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  return fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    cache: 'no-store'
  });
};

const describeHttp = async (target: ISecopsTarget, response: Response): Promise<string> => {
  const body = (await response.text().catch(() => '')).slice(0, 400);
  let detail = body;
  try {
    const json = JSON.parse(body);
    detail = json?.error?.message ?? json?.message ?? body;
  } catch {}
  if (response.status === 401) {
    return `Google rejected the credentials for ${target.name} (401).`;
  }
  if (response.status === 403) {
    return `Access denied for ${target.name} (403): ${detail}. Enable the SecOps MCP server in project ${target.projectId} and give the service account roles/mcp.toolUser plus a Chronicle role.`;
  }
  return `SecOps MCP error ${response.status}: ${detail}`;
};

// Sends one JSON-RPC request. Tries the stateless form first; if the server
// insists on a session, performs the initialize handshake and retries.
const rpc = async (
  target: ISecopsTarget,
  method: string,
  params: Record<string, unknown>
): Promise<unknown> => {
  const known = connections.get(target.customerId);
  const endpoints = known ? [known.endpoint] : endpointCandidates(target.region);
  let lastError = 'No SecOps MCP endpoint answered.';

  for (const endpoint of endpoints) {
    let sessionId = known?.endpoint === endpoint ? known.sessionId : null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const id = rpcId++;
      let response: Response;
      try {
        response = await post(target, endpoint, sessionId, { jsonrpc: '2.0', id, method, params });
      } catch (error) {
        if (error instanceof SecopsError) throw error;
        lastError =
          error instanceof Error && error.name === 'TimeoutError'
            ? 'SecOps did not answer in time.'
            : `Could not reach ${new URL(endpoint).host}.`;
        break; // try the next endpoint
      }
      // An expired session answers 404 (or 400): open a new one once.
      if (sessionId && attempt === 0 && (response.status === 404 || response.status === 400)) {
        sessionId = await initialize(target, endpoint);
        continue;
      }
      if (response.status === 404) {
        lastError = `${new URL(endpoint).host} has no MCP endpoint (404).`;
        break;
      }
      const needsSession =
        !sessionId &&
        (response.status === 400 || response.status === 409) &&
        /initiali[sz]e|session/i.test(await response.clone().text().catch(() => ''));
      if (needsSession) {
        sessionId = await initialize(target, endpoint);
        continue;
      }
      if (!response.ok) throw new SecopsError(await describeHttp(target, response));

      const message = await readJsonRpc(response, id).catch(() => {
        throw new SecopsError('SecOps returned an unreadable MCP response.');
      });
      if (message.error) {
        throw new SecopsError(`SecOps: ${message.error.message ?? 'request failed'}`);
      }
      const current = connections.get(target.customerId);
      connections.set(target.customerId, {
        endpoint,
        sessionId,
        tools: current?.endpoint === endpoint ? current.tools : [],
        toolsAt: current?.endpoint === endpoint ? current.toolsAt : 0
      });
      return message.result;
    }
  }
  throw new SecopsError(lastError);
};

const initialize = async (target: ISecopsTarget, endpoint: string): Promise<string | null> => {
  const id = rpcId++;
  const response = await post(target, endpoint, null, {
    jsonrpc: '2.0',
    id,
    method: 'initialize',
    params: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'demc', version: '1.0.0' }
    }
  });
  if (!response.ok) throw new SecopsError(await describeHttp(target, response));
  const sessionId = response.headers.get('mcp-session-id');
  await readJsonRpc(response, id).catch(() => undefined);
  await post(target, endpoint, sessionId, {
    jsonrpc: '2.0',
    method: 'notifications/initialized'
  }).catch(() => undefined);
  return sessionId;
};

export const listTools = async (target: ISecopsTarget, force = false): Promise<ITool[]> => {
  const cached = connections.get(target.customerId);
  if (!force && cached?.tools.length && Date.now() - cached.toolsAt < TOOLS_TTL_MS) {
    return cached.tools;
  }
  const tools: ITool[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const result = (await rpc(target, 'tools/list', cursor ? { cursor } : {})) as {
      tools?: ITool[];
      nextCursor?: string;
    };
    tools.push(...(result?.tools ?? []));
    cursor = result?.nextCursor;
    if (!cursor) break;
  }
  const connection = connections.get(target.customerId);
  if (connection) {
    connection.tools = tools;
    connection.toolsAt = Date.now();
  }
  return tools;
};

// ===== Operations =====

// Tool names seen in Google's docs, most likely first.
export const SECOPS_OPS = {
  udmSearch: ['udm_search', 'search_udm'],
  translateUdm: ['translate_udm_query'],
  listAlerts: ['list_security_alerts', 'get_security_alerts', 'get_alerts'],
  getAlert: ['get_security_alert'],
  listCases: ['list_cases'],
  getCase: ['get_case', 'get_case_full_details'],
  listCaseAlerts: ['list_case_alerts', 'list_alerts_by_case'],
  listCaseComments: ['list_case_comments']
} as const;
export type SecopsOp = keyof typeof SECOPS_OPS;

// Argument name variants (camelCase on the hosted server, snake_case on the
// open-source one).
const ALIASES: Record<string, string[]> = {
  query: ['query', 'udm_query', 'udmQuery'],
  text: ['text', 'query', 'naturalLanguageQuery'],
  startTime: ['startTime', 'start_time'],
  endTime: ['endTime', 'end_time'],
  hoursBack: ['hoursBack', 'hours_back'],
  maxEvents: ['maxEvents', 'max_events'],
  maxAlerts: ['maxAlerts', 'max_alerts'],
  pageSize: ['pageSize', 'page_size'],
  statusFilter: ['statusFilter', 'status_filter'],
  orderBy: ['orderBy', 'order_by'],
  filter: ['filter'],
  caseId: ['caseId', 'case_id'],
  alertId: ['alertId', 'alert_id'],
  expand: ['expand'],
  includeDetections: ['includeDetections', 'include_detections']
};
const TENANT_ALIASES = {
  project: ['projectId', 'project_id', 'project'],
  customer: ['customerId', 'customer_id', 'instanceId', 'instance_id'],
  region: ['region', 'location']
};

const buildArgs = (
  tool: ITool,
  target: ISecopsTarget,
  values: Record<string, unknown>
): Record<string, unknown> => {
  const props = tool.inputSchema?.properties;
  const args: Record<string, unknown> = {};
  const put = (names: string[], value: unknown): void => {
    if (value === undefined || value === null || value === '') return;
    if (!props) {
      args[names[0]] = value;
      return;
    }
    const name = names.find((candidate) => candidate in props);
    if (name && !(name in args)) args[name] = value;
  };
  put(TENANT_ALIASES.project, target.projectId);
  put(TENANT_ALIASES.customer, target.instanceId);
  put(TENANT_ALIASES.region, target.region);
  for (const [key, value] of Object.entries(values)) put(ALIASES[key] ?? [key], value);
  return args;
};

const parseToolResult = (result: unknown): unknown => {
  const value = result as {
    content?: { type: string; text?: string }[];
    structuredContent?: unknown;
    isError?: boolean;
  };
  const text = (value?.content ?? [])
    .filter((item) => item.type === 'text' && item.text)
    .map((item) => item.text)
    .join('\n');
  if (value?.isError) throw new SecopsError(`SecOps tool error: ${text.slice(0, 500) || 'unknown'}`);
  if (value?.structuredContent !== undefined) return value.structuredContent;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export const findTool = async (target: ISecopsTarget, op: SecopsOp): Promise<ITool | null> => {
  const tools = await listTools(target);
  for (const name of SECOPS_OPS[op]) {
    const tool = tools.find((candidate) => candidate.name === name);
    if (tool) return tool;
  }
  return null;
};

export const callSecops = async (
  target: ISecopsTarget,
  op: SecopsOp,
  values: Record<string, unknown>
): Promise<unknown> => {
  if (target.via === 'api') {
    const { callSecopsApi } = await import('@/utils/secops-api');
    return callSecopsApi(target, op, values);
  }
  const tool = await findTool(target, op);
  if (!tool) {
    throw new SecopsError(
      `The SecOps MCP server for ${target.name} has no tool for "${op}" (looked for ${SECOPS_OPS[op].join(', ')}).`
    );
  }
  // Read-only: only the read tools listed in SECOPS_OPS may ever be called.
  const allowed: readonly string[] = Object.values(SECOPS_OPS).flat();
  if (!allowed.includes(tool.name) || tool.annotations?.destructiveHint === true) {
    throw new SecopsError(`Blocked: ${tool.name} is not a read-only SecOps tool.`);
  }
  const result = await rpc(target, 'tools/call', {
    name: tool.name,
    arguments: buildArgs(tool, target, values)
  });
  return parseToolResult(result);
};

// Tests the connection and records the result on the connection row.
export const testSecops = async (customerId: string) => {
  try {
    const result = await testSecopsConnection(customerId);
    await prisma.secopsMcpConnections.update({
      where: { customerId },
      data: {
        lastTestedAt: new Date(),
        lastTestSuccess: true,
        lastTestMessage: `Connected. ${result.toolCount} tool(s) available.`,
        endpoint: result.endpoint,
        toolCount: result.toolCount,
        tools: JSON.stringify(result.tools)
      }
    });
    return result;
  } catch (error) {
    await prisma.secopsMcpConnections
      .update({
        where: { customerId },
        data: {
          lastTestedAt: new Date(),
          lastTestSuccess: false,
          lastTestMessage: error instanceof Error ? error.message : 'Connection failed.'
        }
      })
      .catch(() => undefined);
    throw error;
  }
};

const testSecopsConnection = async (customerId: string) => {
  const target = await getSecopsTarget(customerId);
  connections.delete(customerId);
  const tools = await listTools(target, true);
  const connection = connections.get(customerId);
  const available = Object.fromEntries(
    (Object.keys(SECOPS_OPS) as SecopsOp[]).map((op) => [
      op,
      SECOPS_OPS[op].find((name) => tools.some((tool) => tool.name === name)) ?? null
    ])
  );
  return {
    endpoint: connection?.endpoint ?? null,
    toolCount: tools.length,
    tools: tools.map((tool) => tool.name).sort(),
    operations: available
  };
};

// ===== Result helpers =====

type AnyRecord = Record<string, unknown>;

// First list found under the usual keys (or anywhere one level down).
export const findList = (value: unknown, keys: string[]): AnyRecord[] => {
  if (Array.isArray(value)) return value as AnyRecord[];
  if (!value || typeof value !== 'object') return [];
  const object = value as AnyRecord;
  for (const key of keys) {
    if (Array.isArray(object[key])) return object[key] as AnyRecord[];
  }
  for (const nested of Object.values(object)) {
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      for (const key of keys) {
        const inner = (nested as AnyRecord)[key];
        if (Array.isArray(inner)) return inner as AnyRecord[];
      }
    }
  }
  const firstArray = Object.values(object).find(Array.isArray);
  return (firstArray as AnyRecord[]) ?? [];
};

const get = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>(
    (current, key) =>
      current && typeof current === 'object' ? (current as AnyRecord)[key] : undefined,
    value
  );

export const pick = (value: unknown, paths: string[]): string | null => {
  for (const path of paths) {
    const found = get(value, path);
    if (found === undefined || found === null || found === '') continue;
    if (Array.isArray(found)) {
      if (found.length) return found.map(String).join(', ');
      continue;
    }
    if (typeof found === 'object') continue;
    return String(found);
  }
  return null;
};

export interface IUdmEventSummary {
  time: string | null;
  eventType: string | null;
  product: string | null;
  principal: string | null;
  target: string | null;
  detail: string | null;
}

export const summarizeEvent = (raw: AnyRecord): IUdmEventSummary => {
  const event = (raw.udm ?? raw.event ?? raw) as AnyRecord;
  return {
    time: pick(event, ['metadata.eventTimestamp', 'metadata.event_timestamp', 'metadata.collectedTimestamp']),
    eventType: pick(event, ['metadata.eventType', 'metadata.event_type']),
    product: pick(event, ['metadata.productName', 'metadata.product_name', 'metadata.logType', 'metadata.log_type']),
    principal: pick(event, [
      'principal.hostname',
      'principal.user.userid',
      'principal.user.emailAddresses',
      'principal.ip',
      'principal.asset.hostname'
    ]),
    target: pick(event, [
      'target.hostname',
      'target.url',
      'target.ip',
      'target.file.fullPath',
      'target.process.file.fullPath',
      'target.user.userid',
      'network.dns.questions.name'
    ]),
    detail: pick(event, [
      'metadata.description',
      'principal.process.commandLine',
      'target.process.commandLine',
      'securityResult.summary',
      'securityResult.ruleName'
    ])
  };
};

// Remove // comment lines that AgenticSOC adds to generated queries.
export const cleanUdmQuery = (query: string): string =>
  query
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
    .trim();

export const truncateJson = (value: unknown, max = 4000): string => {
  const text = JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

export interface IUdmSearchResult {
  hitCount: number;
  moreAvailable: boolean;
  events: IUdmEventSummary[];
  raw: string[]; // first raw events as truncated JSON
  udm?: AnyRecord[]; // every event returned (only with keepUdm)
}

export const runUdmSearch = async (
  target: ISecopsTarget,
  query: string,
  days: number,
  maxEvents = 200
): Promise<IUdmSearchResult> => {
  const end = new Date();
  return runUdmSearchRange(target, query, new Date(end.getTime() - days * 24 * 60 * 60 * 1000), end, maxEvents);
};

// UDM search between two times.
export const runUdmSearchRange = async (
  target: ISecopsTarget,
  query: string,
  start: Date,
  end: Date,
  maxEvents = 200,
  keepUdm = false
): Promise<IUdmSearchResult> => {
  const result = await callSecops(target, 'udmSearch', {
    query: cleanUdmQuery(query),
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    hoursBack: Math.max(1, Math.ceil((Date.now() - start.getTime()) / 3_600_000)),
    maxEvents
  });
  if (typeof result === 'string') {
    // Some servers answer with plain text; treat "no events" text as zero.
    const none = /no (events|results)|0 events/i.test(result);
    return { hitCount: none ? 0 : 1, moreAvailable: false, events: [], raw: [result.slice(0, 4000)] };
  }
  const events = findList(result, ['events', 'udmEvents', 'results', 'matches']);
  const total = Number(pick(result, ['totalCount', 'total_events', 'totalEvents']));
  // Aggregation queries (match/outcome sections) answer with "stats" instead of events.
  const stats = (result as Record<string, unknown> | null)?.stats;
  if (!events.length && stats && typeof stats === 'object') {
    const rows = findList(stats, ['results', 'rows']);
    return {
      hitCount: rows.length,
      moreAvailable: false,
      events: [],
      raw: [JSON.stringify(stats, null, 2).slice(0, 20_000)]
    };
  }
  return {
    hitCount: Number.isFinite(total) && total > events.length ? total : events.length,
    moreAvailable: pick(result, ['moreDataAvailable', 'more_data_available']) === 'true',
    events: events.slice(0, 100).map(summarizeEvent),
    raw: events.slice(0, 10).map((event) => truncateJson(event)),
    ...(keepUdm && { udm: events.map((event) => ((event as AnyRecord).udm ?? (event as AnyRecord).event ?? event) as AnyRecord) })
  };
};
