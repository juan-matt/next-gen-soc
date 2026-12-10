import { CHAT_TOOLS } from '@/utils/ai-chat-tools';
import prisma from '@/utils/prisma';
import { getSecopsTarget, listSecopsClients, listTools, SECOPS_OPS, SecopsOp } from '@/utils/secops-mcp';
import 'server-only';

// Admin > AI MCP & Agent: what the AI features of AgenticSOC can call. Built from
// the code (chat tools, SecOps operations) so the page cannot drift from it.

export type Access = 'Read' | 'Write';

// Features that call a Google SecOps MCP operation.
const FEATURE = {
  chat: 'AI Chat',
  triage: 'Alert triage (SOAR playbook / SecOps page)',
  huntRun: 'Hunting: Run in SecOps',
  secopsPage: 'SecOps Cases & Alerts page',
  udmPage: 'SecOps page: UDM search',
  translate: 'SecOps page: natural language to UDM',
  socSync: 'SOC Metrics sync (no AI)',
  logHealth: 'Log Health: data quality and filtering analysis (aggregate searches)'
};

const SECOPS_OP_INFO: Record<SecopsOp, { description: string; usedBy: string[] }> = {
  udmSearch: {
    description: "Run a UDM search on the client's SecOps events.",
    usedBy: [FEATURE.chat, FEATURE.triage, FEATURE.huntRun, FEATURE.udmPage, FEATURE.logHealth]
  },
  translateUdm: {
    description: 'Turn a question in plain language into a UDM query (the AI provider does it when the server has no such tool).',
    usedBy: [FEATURE.translate]
  },
  listAlerts: { description: 'List detection alerts in a time range.', usedBy: [FEATURE.chat, FEATURE.secopsPage] },
  getAlert: { description: 'One alert with its detections.', usedBy: [FEATURE.chat, FEATURE.triage] },
  listCases: { description: 'List SOAR cases, newest first.', usedBy: [FEATURE.chat, FEATURE.secopsPage, FEATURE.socSync] },
  getCase: { description: 'One SOAR case with its details.', usedBy: [FEATURE.chat, FEATURE.triage] },
  listCaseAlerts: { description: 'The alerts of one case.', usedBy: [FEATURE.chat, FEATURE.triage] },
  listCaseComments: { description: 'The comments of one case.', usedBy: [FEATURE.chat, FEATURE.triage] }
};

const CHAT_PAGE = '/demc/other/ai-chat';

// AI features ("agents"). "Tool calling": the AI chooses the tools. "Pipeline":
// AgenticSOC runs fixed steps and gives the AI only what they returned.
export const AI_AGENTS: {
  name: string;
  description: string;
  mode: 'Tool calling' | 'Pipeline';
  where: string;
  path: string | null;
  tools: string[];
  access: Access;
}[] = [
  {
    name: 'AI Chat (SOC assistant)',
    description: 'Answers questions about clients, assets, data sources, detections and rule code, threat intel, threat feeds, security news, IP / domain / URL / CVE enrichment (never AbuseIPDB or MISP), Jira and SecOps. It only gets the tools the user has permission for.',
    mode: 'Tool calling',
    where: 'Other > AI Chat',
    path: CHAT_PAGE,
    tools: CHAT_TOOLS.map((tool) => tool.name),
    access: 'Read'
  },
  {
    name: 'Alert triage',
    description: 'Triage of a SecOps case or alert: reads the case and alerts, finds the raw events, searches the entities around the alert time, adds reputation, then the AI returns the verdict JSON. Started by the SOAR playbook (POST /api/v1/triage) or from the SecOps page. The playbook posts the result, AgenticSOC does not.',
    mode: 'Pipeline',
    where: 'API /api/v1/triage, Threat Intel > SecOps',
    path: '/demc/threat-intel/secops',
    tools: ['secops:getCase', 'secops:listCaseAlerts', 'secops:listCaseComments', 'secops:getAlert', 'secops:udmSearch', 'MISP', 'AbuseIPDB', 'AgenticSOC threat intel (IOCs)'],
    access: 'Read'
  },
  {
    name: 'Hunt run summary',
    description: 'Runs the hunt UDM queries in each client SecOps, then the AI summarises the events found.',
    mode: 'Pipeline',
    where: 'Threat Intel > Hunting',
    path: '/demc/threat-intel/hunting',
    tools: ['secops:udmSearch'],
    access: 'Read'
  },
  {
    name: 'Log Health assessment',
    description: 'Runs aggregate UDM searches (counts per log type, delay, parsing, field fill, event mix) in the client SecOps, through its SecOps MCP connection or else its Chronicle API key (GET only), scores each log type and proposes collector filtering. The AI only gets those aggregates, never raw events, and writes a short assessment.',
    mode: 'Pipeline',
    where: 'Log Health > Log Data Quality',
    path: '/demc/log-health/quality',
    tools: ['secops:udmSearch (or Chronicle API udmSearch, GET)', 'Cloud Monitoring (bytes, read-only)'],
    access: 'Read'
  },
  {
    name: 'Hunt query generation',
    description: 'Writes hunt hypotheses and UDM queries from a threat article.',
    mode: 'Pipeline',
    where: 'Threat Intel > Hunting',
    path: '/demc/threat-intel/hunting',
    tools: [],
    access: 'Read'
  },
  {
    name: 'UDM query translation',
    description: 'Turns a question in plain language into a UDM query on the SecOps page.',
    mode: 'Pipeline',
    where: 'Threat Intel > SecOps',
    path: '/demc/threat-intel/secops',
    tools: ['secops:translateUdm'],
    access: 'Read'
  },
  {
    name: 'Article analysis',
    description: 'Summarises a threat article, sets its priority, extracts IOCs and matches it to clients.',
    mode: 'Pipeline',
    where: 'Threat Intel > Overview',
    path: '/demc/threat-intel/overview',
    tools: [],
    access: 'Read'
  },
  {
    name: 'AI article search',
    description: 'Finds recent security news and advisories on the web for a topic.',
    mode: 'Pipeline',
    where: 'Threat Intel > Overview',
    path: '/demc/threat-intel/overview',
    tools: ['Web search'],
    access: 'Read'
  },
  {
    name: 'Threat modelling (Cyber Threat Profile)',
    description: 'Builds a threat profile for a company. The web search gets only the company name, website, sector and countries.',
    mode: 'Pipeline',
    where: 'Threat Intel > Modelling',
    path: '/demc/threat-intel/modelling',
    tools: ['Web search'],
    access: 'Read'
  },
  {
    name: 'Rule draft',
    description: 'Drafts a detection rule. When detections.ai is connected, a published rule for the same behaviour (same language, or Sigma to translate) is the baseline and the AI adapts it to the client; only the rule name and MITRE ids are sent there. The syntax check uses the Chronicle API, and nothing is deployed until a person adds it to the library.',
    mode: 'Pipeline',
    where: 'Use Case > Rule Drafts',
    path: '/demc/use-case/draft',
    tools: ['detections.ai MCP: search_detections', 'detections.ai MCP: get_detections', 'Chronicle API: verify rule'],
    access: 'Read'
  }
];

// Names that change SecOps. AgenticSOC never calls them; listed when the server has them.
const WRITE_RE = /^(create|update|delete|close|add|remove|set|assign|execute|run|post|patch|enable|disable|merge|reopen)_|_(update|create|delete)$/i;
const toolAccess = (name: string, annotations?: { readOnlyHint?: boolean }): Access =>
  annotations?.readOnlyHint === true ? 'Read' : annotations?.readOnlyHint === false || WRITE_RE.test(name) ? 'Write' : 'Read';

export const aiCatalog = async () => {
  const [connectors, secopsClients] = await Promise.all([
    prisma.mcpConnectors.findMany({
      select: { id: true, name: true, description: true, url: true, isActive: true, tools: true, lastTestSuccess: true },
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' }
    }),
    listSecopsClients()
  ]);
  return {
    agents: AI_AGENTS,
    chatTools: CHAT_TOOLS.map((tool) => ({
      name: tool.name,
      label: tool.label,
      description: tool.description,
      params: Object.entries(tool.params).map(([name, p]) => ({ name, type: p.type, required: !!p.required, description: p.description })),
      permissions: tool.permissions,
      access: 'Read' as Access,
      usedBy: [FEATURE.chat]
    })),
    secopsOps: (Object.keys(SECOPS_OPS) as SecopsOp[]).map((op) => ({
      op,
      toolNames: SECOPS_OPS[op],
      description: SECOPS_OP_INFO[op].description,
      access: 'Read' as Access,
      usedBy: SECOPS_OP_INFO[op].usedBy
    })),
    secopsClients: secopsClients.map((c) => ({ id: c.id, name: c.name, code: c.code })),
    connectors: connectors.map((c) => {
      let tools: string[] = [];
      try {
        tools = c.tools ? (JSON.parse(c.tools) as string[]) : [];
      } catch {}
      return { id: c.id, name: c.name, description: c.description, url: c.url, isActive: c.isActive, lastTestSuccess: c.lastTestSuccess, tools };
    })
  };
};

// Every tool the client's SecOps MCP server offers (tools/list), and whether AgenticSOC uses it.
export const secopsServerTools = async (customerId: string) => {
  const target = await getSecopsTarget(customerId);
  const tools = await listTools(target);
  const used = new Map<string, SecopsOp>();
  for (const op of Object.keys(SECOPS_OPS) as SecopsOp[]) {
    const name = SECOPS_OPS[op].find((candidate) => tools.some((tool) => tool.name === candidate));
    if (name) used.set(name, op);
  }
  return tools
    .map((tool) => {
      const op = used.get(tool.name);
      return {
        name: tool.name,
        description: (tool.description ?? '').trim(),
        params: Object.keys(tool.inputSchema?.properties ?? {}),
        access: toolAccess(tool.name, tool.annotations),
        usedByDemc: !!op,
        usedBy: op ? SECOPS_OP_INFO[op].usedBy : []
      };
    })
    .sort((a, b) => Number(b.usedByDemc) - Number(a.usedByDemc) || a.name.localeCompare(b.name));
};
