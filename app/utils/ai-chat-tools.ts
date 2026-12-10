import { jiraClient, jiraConfigured } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import { assetSla, tenantSummaries, windowDays } from '@/utils/ingestion-sla';
import { fetchSecopsItem } from '@/utils/secops-jobs';
import { callSecops, findList, getSecopsTarget, runUdmSearch } from '@/utils/secops-mcp';
import { listClientCases } from '@/utils/soar-api';
import { listHunts } from '@/utils/threat-hunt-api';
import {
  getArticleDetail,
  getClients,
  parseJsonArray,
  parseJsonObject
} from '@/utils/threat-intel';
import { isProfileV2 } from '@/utils/threat-profile-types';
import { detectType, runIocCheck } from '@/utils/ioc-check';
import { getNews } from '@/utils/news';
import { FeedGroup, IFeedHit, listFeedItems, lookupCves, lookupDomain, lookupIp, lookupUrl } from '@/utils/threat-feeds';
import axios from 'axios';
import 'server-only';

// Read-only tools the AI chat can use. Every tool lists the permissions that
// allow it (any one is enough); a user only gets the tools they may use.

type ParamType = 'string' | 'number' | 'boolean';
interface IParam {
  type: ParamType;
  description: string;
  required?: boolean;
}
export interface IChatTool {
  name: string;
  label: string; // shown in the UI while the tool runs
  description: string;
  params: Record<string, IParam>;
  permissions: string[];
  enabled?: () => boolean | Promise<boolean>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

export class ToolError extends Error {}

const LIMIT = 50;
const str = (args: Record<string, unknown>, key: string): string =>
  typeof args[key] === 'string' ? (args[key] as string).trim() : args[key] != null ? String(args[key]).trim() : '';
const num = (args: Record<string, unknown>, key: string, fallback: number, min: number, max: number): number => {
  const value = Number(args[key]);
  return Number.isFinite(value) ? Math.min(Math.max(Math.round(value), min), max) : fallback;
};
const bool = (args: Record<string, unknown>, key: string): boolean | null =>
  args[key] === true || args[key] === 'true' ? true : args[key] === false || args[key] === 'false' ? false : null;
const contains = (values: (string | null | undefined)[], needle: string): boolean =>
  !needle || values.some((value) => value?.toLowerCase().includes(needle.toLowerCase()));
const daysAgo = (days: number): Date => new Date(Date.now() - days * 86_400_000);

// Accepts a client id, code or (part of a) name.
const resolveClient = async (text: string): Promise<{ id: string; code: string; name: string }> => {
  if (!text) throw new ToolError('Give the client name or code.');
  const customers = await prisma.customers.findMany({
    select: { id: true, code: true, name: true },
    where: { deletedAt: null }
  });
  const lower = text.toLowerCase();
  const exact = customers.find(
    (c) => c.id === text || c.code.toLowerCase() === lower || c.name.toLowerCase() === lower
  );
  if (exact) return exact;
  const partial = customers.filter((c) => c.name.toLowerCase().includes(lower));
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) {
    throw new ToolError(`"${text}" matches several clients: ${partial.map((c) => `${c.name} (${c.code})`).join(', ')}. Ask which one.`);
  }
  throw new ToolError(`No client matches "${text}". Use list_clients to see the clients.`);
};

const optionalClient = async (args: Record<string, unknown>) =>
  str(args, 'client') ? resolveClient(str(args, 'client')) : null;

const jira = async () => (await jiraClient()).client;
const jiraText = (value: unknown): string => {
  // Jira Cloud v3 returns Atlassian Document Format; v2 returns plain text.
  if (typeof value === 'string') return value;
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const n = node as { text?: string; content?: unknown[]; type?: string };
    if (n.text) parts.push(n.text);
    n.content?.forEach(walk);
    if (n.type === 'paragraph') parts.push('\n');
  };
  walk(value);
  return parts.join('').trim();
};

export const CHAT_TOOLS: IChatTool[] = [
  // ===== Clients, assets, rules =====
  {
    name: 'list_clients',
    label: 'Listing clients',
    description: 'All clients (customers) with their code, platforms, log types they send and whether Google SecOps MCP is connected.',
    params: {},
    permissions: ['customer.view', 'threat-intel.view', 'secops.view', 'asset.view'],
    run: async () => {
      const [clients, monitored, mcp] = await Promise.all([
        getClients(),
        prisma.customers.findMany({ select: { id: true, isMonitored: true }, where: { deletedAt: null } }),
        prisma.secopsMcpConnections.findMany({ select: { customerId: true, isActive: true } })
      ]);
      return clients.map((c) => ({
        name: c.name,
        code: c.code,
        monitored: monitored.find((m) => m.id === c.id)?.isMonitored ?? null,
        platforms: c.platforms,
        logTypes: c.logTypes,
        secopsMcp: mcp.some((m) => m.customerId === c.id && m.isActive)
      }));
    }
  },
  {
    name: 'get_client',
    label: 'Reading client details',
    description: 'Details of one client: settings, assets grouped by log type, deployed detection rules and use cases.',
    params: { client: { type: 'string', description: 'Client name or code', required: true } },
    permissions: ['customer.view'],
    run: async (args) => {
      const ref = await resolveClient(str(args, 'client'));
      const customer = await prisma.customers.findUniqueOrThrow({
        select: {
          code: true,
          name: true,
          isMonitored: true,
          isDataRBAC: true,
          jiraProject: true,
          chronicle: { select: { region: true, gcpProjectNumber: true, gCustomerId: true } },
          assets: {
            select: { logType: true, vendor: true, product: true, isMonitored: true, isSnoozed: true },
            where: { deletedAt: null }
          },
          detailRules: {
            select: {
              chronicleLiveStatus: true,
              chronicleArchive: true,
              isPendingDeployment: true,
              rule: { select: { useCase: { select: { name: true, severity: true } }, tool: { select: { name: true } } } }
            },
            where: { deletedAt: null }
          }
        },
        where: { id: ref.id }
      });
      const byLog = new Map<string, { assets: number; monitored: number; snoozed: number; products: Set<string> }>();
      for (const asset of customer.assets) {
        const key = asset.logType ?? '(no log type)';
        const entry = byLog.get(key) ?? { assets: 0, monitored: 0, snoozed: 0, products: new Set<string>() };
        entry.assets++;
        if (asset.isMonitored) entry.monitored++;
        if (asset.isSnoozed) entry.snoozed++;
        if (asset.vendor || asset.product) entry.products.add([asset.vendor, asset.product].filter(Boolean).join(' '));
        byLog.set(key, entry);
      }
      const rules = customer.detailRules;
      return {
        name: customer.name,
        code: customer.code,
        monitored: customer.isMonitored,
        dataRbac: customer.isDataRBAC,
        jiraProject: customer.jiraProject,
        googleSecops: customer.chronicle
          ? { region: customer.chronicle.region, project: customer.chronicle.gcpProjectNumber, instance: customer.chronicle.gCustomerId }
          : null,
        assetCount: customer.assets.length,
        logTypes: [...byLog.entries()].map(([logType, e]) => ({
          logType,
          assets: e.assets,
          monitored: e.monitored,
          snoozed: e.snoozed,
          products: [...e.products].slice(0, 10)
        })),
        deployedRules: rules.length,
        liveRules: rules.filter((r) => r.chronicleLiveStatus === true && r.chronicleArchive !== true).length,
        pendingDeployment: rules.filter((r) => r.isPendingDeployment).length,
        useCases: [...new Set(rules.map((r) => `${r.rule.useCase.name} [${r.rule.useCase.severity}, ${r.rule.tool.name}]`))].slice(0, 150)
      };
    }
  },
  {
    name: 'search_assets',
    label: 'Searching assets',
    description: 'Search log source assets (hostname, IP, vendor, product, log type). Returns at most 50.',
    params: {
      client: { type: 'string', description: 'Client name or code (optional)' },
      query: { type: 'string', description: 'Text in hostname, IP, vendor, product or log type (optional)' },
      monitored: { type: 'boolean', description: 'Only monitored (true) or unmonitored (false) assets (optional)' }
    },
    permissions: ['asset.view'],
    run: async (args) => {
      const client = await optionalClient(args);
      const monitored = bool(args, 'monitored');
      const query = str(args, 'query');
      const rows = await prisma.assets.findMany({
        select: {
          hostname: true,
          ipAddress: true,
          vendor: true,
          product: true,
          logType: true,
          location: true,
          ingestionMethod: true,
          isMonitored: true,
          isSnoozed: true,
          threshold: true,
          customer: { select: { name: true } }
        },
        where: {
          deletedAt: null,
          customer: { deletedAt: null },
          ...(client && { customerId: client.id }),
          ...(monitored !== null && { isMonitored: monitored })
        }
      });
      const found = rows.filter((r) => contains([r.hostname, r.ipAddress, r.vendor, r.product, r.logType], query));
      return {
        total: found.length,
        assets: found.slice(0, LIMIT).map(({ customer, ...r }) => ({ client: customer.name, ...r }))
      };
    }
  },
  {
    name: 'log_absence_alerts',
    label: 'Reading log absence alerts',
    description: 'Alerts raised when an asset stopped sending logs. Filter by client, status and age.',
    params: {
      client: { type: 'string', description: 'Client name or code (optional)' },
      status: { type: 'string', description: 'Alert status, e.g. open or closed (optional)' },
      days: { type: 'number', description: 'Only alerts that started in the last N days (default 30)' }
    },
    permissions: ['asset.view', 'customer.view'],
    run: async (args) => {
      const client = await optionalClient(args);
      const status = str(args, 'status');
      const rows = await prisma.logAbsenceAlerts.findMany({
        select: {
          status: true,
          startTime: true,
          endTime: true,
          jiraTicketKey: true,
          asset: { select: { hostname: true, logType: true, product: true, customer: { select: { name: true } } } }
        },
        where: {
          startTime: { gte: daysAgo(num(args, 'days', 30, 1, 365)) },
          ...(client && { asset: { customerId: client.id } }),
          ...(status && { status: { contains: status } })
        },
        orderBy: { startTime: 'desc' },
        take: 200
      });
      return {
        total: rows.length,
        alerts: rows.slice(0, LIMIT).map((r) => ({
          client: r.asset.customer.name,
          hostname: r.asset.hostname,
          logType: r.asset.logType,
          product: r.asset.product,
          status: r.status,
          startTime: r.startTime,
          endTime: r.endTime,
          jiraTicket: r.jiraTicketKey
        }))
      };
    }
  },
  {
    name: 'ingestion_sla',
    label: 'Reading ingestion SLA',
    description: 'Log ingestion health per tenant (client): hosts up/down, open log absence alerts, SLA % vs target over 24h, 7d or 30d. With a client, also lists its down or below-target hosts.',
    params: {
      client: { type: 'string', description: 'Client name or code (optional; without it, all tenants)' },
      window: { type: 'string', description: '24h, 7d (default) or 30d' }
    },
    permissions: ['tenant.view', 'asset.view'],
    run: async (args) => {
      const client = await optionalClient(args);
      const days = windowDays(str(args, 'window') || '7d');
      const tenants = await tenantSummaries(days, client?.id);
      const summary = tenants
        .filter((t) => client || t.monitored)
        .map((t) => ({
          tenant: t.name,
          code: t.code,
          hostsUp: `${t.up}/${t.monitoredHosts}`,
          down: t.open,
          slaPercent: t.sla === null ? null : Number(t.sla.toFixed(2)),
          target: t.slaTarget,
          outages: t.incidents,
          sources: t.sourceList.map((x) => `${x.logType} ${x.up}/${x.hosts} up${x.sla === null ? '' : `, ${x.sla.toFixed(2)}%`}`)
        }));
      if (!client) return { windowDays: days, tenants: summary };
      const [sla, assets] = await Promise.all([
        assetSla({ days, customerId: client.id }),
        prisma.assets.findMany({
          select: { id: true, hostname: true, ipAddress: true, logType: true },
          where: { customerId: client.id, deletedAt: null, isMonitored: true }
        })
      ]);
      const target = tenants[0]?.slaTarget ?? 99;
      const problems = assets
        .map((a) => ({ ...a, ...sla.get(a.id)! }))
        .filter((a) => a.status === 'down' || (a.sla ?? 100) < target)
        .sort((a, b) => (a.sla ?? 100) - (b.sla ?? 100))
        .slice(0, LIMIT)
        .map((a) => ({
          host: a.hostname ?? a.ipAddress,
          logType: a.logType,
          status: a.status,
          slaPercent: a.sla === null ? null : Number(a.sla.toFixed(2)),
          downMinutes: a.downMinutes,
          downSince: a.openSince,
          ticket: a.openTicket
        }));
      return { windowDays: days, tenant: summary[0], downOrBelowTarget: problems };
    }
  },
  {
    name: 'search_use_cases',
    label: 'Searching detection use cases',
    description: 'Search the detection use case and rule library by text or MITRE ATT&CK technique, with which clients have them deployed.',
    params: {
      query: { type: 'string', description: 'Text in the use case name or description (optional)' },
      technique: { type: 'string', description: 'MITRE technique id such as T1078 or T1003.001 (optional)' },
      client: { type: 'string', description: 'Only use cases deployed for this client (optional)' }
    },
    permissions: ['detection.view', 'coverage.view'],
    run: async (args) => {
      const client = await optionalClient(args);
      const query = str(args, 'query');
      const technique = str(args, 'technique').toUpperCase();
      const rows = await prisma.useCases.findMany({
        select: {
          name: true,
          description: true,
          severity: true,
          riskScore: true,
          techniques: { select: { code: true, name: true } },
          rules: {
            select: {
              detection: true,
              tool: { select: { name: true } },
              detailRules: { select: { customer: { select: { id: true, name: true } } }, where: { deletedAt: null } }
            },
            where: { deletedAt: null }
          }
        },
        where: { deletedAt: null }
      });
      const found = rows.filter(
        (u) =>
          contains([u.name, u.description], query) &&
          (!technique || u.techniques.some((t) => t.code === technique || t.code.startsWith(`${technique}.`))) &&
          (!client || u.rules.some((r) => r.detailRules.some((d) => d.customer.id === client.id)))
      );
      return {
        total: found.length,
        useCases: found.slice(0, LIMIT).map((u) => ({
          name: u.name,
          severity: u.severity,
          riskScore: u.riskScore,
          description: u.description.slice(0, 300),
          techniques: u.techniques.map((t) => `${t.code} ${t.name}`),
          rules: u.rules.map((r) => ({
            name: /\brule\s+([A-Za-z0-9_]+)\s*\{/.exec(r.detection)?.[1] ?? null,
            tool: r.tool.name,
            deployedTo: [...new Set(r.detailRules.map((d) => d.customer.name))]
          }))
        }))
      };
    }
  },

  // ===== Threat intel =====
  {
    name: 'search_threat_articles',
    label: 'Searching threat intel articles',
    description: 'Search threat intel news articles collected by AgenticSOC, with their AI priority and the clients they match.',
    params: {
      query: { type: 'string', description: 'Text in the title or summary (optional)' },
      client: { type: 'string', description: 'Only articles matching this client (optional)' },
      priority: { type: 'string', description: 'critical, high, medium or low (optional)' },
      days: { type: 'number', description: 'Published in the last N days (default 30)' }
    },
    permissions: ['threat-intel.view', 'threat-hunting.view'],
    run: async (args) => {
      const client = await optionalClient(args);
      const query = str(args, 'query');
      const priority = str(args, 'priority').toLowerCase();
      const since = daysAgo(num(args, 'days', 30, 1, 365));
      const [rows, customers] = await Promise.all([
        prisma.tiArticles.findMany({
          select: {
            id: true,
            title: true,
            source: true,
            link: true,
            summary: true,
            publishedAt: true,
            createdAt: true,
            priority: true,
            analysisStatus: true,
            matchedCustomerIds: true,
            matchedKeywords: true
          },
          // MISP events imported as articles stay out of AI tools (MISP data is not sent to an AI).
          where: {
            deletedAt: null,
            NOT: { source: { startsWith: 'MISP' } },
            OR: [{ publishedAt: { gte: since } }, { publishedAt: null, createdAt: { gte: since } }]
          },
          orderBy: { publishedAt: 'desc' },
          take: 2000
        }),
        prisma.customers.findMany({ select: { id: true, name: true } })
      ]);
      const names = new Map(customers.map((c) => [c.id, c.name]));
      const found = rows.filter((r) => {
        const ids = parseJsonArray<string>(r.matchedCustomerIds);
        return (
          contains([r.title, r.summary], query) &&
          (!priority || r.priority === priority) &&
          (!client || ids.includes(client.id))
        );
      });
      return {
        total: found.length,
        articles: found.slice(0, LIMIT).map((r) => ({
          id: r.id,
          title: r.title,
          source: r.source,
          link: r.link,
          published: r.publishedAt ?? r.createdAt,
          priority: r.priority,
          analysed: r.analysisStatus,
          clients: parseJsonArray<string>(r.matchedCustomerIds).map((id) => names.get(id) ?? id),
          keywords: parseJsonArray<string>(r.matchedKeywords).slice(0, 10),
          summary: r.summary?.slice(0, 300) ?? null
        }))
      };
    }
  },
  {
    name: 'get_threat_article',
    label: 'Reading a threat intel article',
    description: 'One threat intel article with its AI analysis, IOCs and hunts. Use the id from search_threat_articles.',
    params: { id: { type: 'string', description: 'Article id', required: true } },
    permissions: ['threat-hunting.view', 'threat-intel.view'],
    run: async (args) => {
      const detail = await getArticleDetail(str(args, 'id'));
      if (!detail) throw new ToolError('Article not found.');
      if (detail.source?.startsWith('MISP')) throw new ToolError('This article came from MISP; MISP data is not shared with the AI. Open it in AgenticSOC.');
      return {
        ...detail,
        iocs: detail.iocs.slice(0, 100).map((i) => ({ type: i.type, value: i.value })),
        hunts: detail.hunts.map((h) => ({
          title: h.title,
          status: h.status,
          client: h.customerName,
          results: h.logs.slice(0, 10).map((l) => ({ client: l.customerName, platform: l.platform, result: l.result, hits: l.hitCount, ranAt: l.ranAt }))
        }))
      };
    }
  },
  {
    name: 'list_hunts',
    label: 'Listing threat hunts',
    description: 'Threat hunts with status and their latest result per client.',
    params: {
      client: { type: 'string', description: 'Client name or code (optional)' },
      status: { type: 'string', description: 'Hunt status (optional)' },
      query: { type: 'string', description: 'Text in the title or hypothesis (optional)' }
    },
    permissions: ['threat-hunting.view'],
    run: async (args) => {
      const client = await optionalClient(args);
      const status = str(args, 'status');
      const query = str(args, 'query');
      const hunts = (await listHunts()).filter(
        (h) =>
          (!client || h.customerId === client.id || h.customerId === null) &&
          (!status || h.status === status) &&
          contains([h.title, h.hypothesis], query)
      );
      return {
        total: hunts.length,
        hunts: hunts.slice(0, LIMIT).map((h) => ({
          title: h.title,
          type: h.type,
          status: h.status,
          client: h.customerName ?? 'all matched clients',
          article: h.article?.title ?? null,
          hasSecopsQuery: h.hasSecops,
          hasSentinelQuery: h.hasSentinel,
          results: h.logCount,
          lastResult: h.lastLog
            ? { client: h.lastLog.customerName, platform: h.lastLog.platform, result: h.lastLog.result, hits: h.lastLog.hitCount, ranAt: h.lastLog.ranAt }
            : null
        }))
      };
    }
  },
  {
    name: 'get_threat_model',
    label: 'Reading a threat model',
    description: 'Summary of a Cyber Threat Profile (threat model): threat level, top threats, scenarios, coverage and priorities. Without a company, lists all threat models.',
    params: { company: { type: 'string', description: 'Company name (optional)' } },
    permissions: ['threat-modelling.view'],
    run: async (args) => {
      const company = str(args, 'company');
      const rows = await prisma.tiThreatModels.findMany({
        select: { id: true, company: true, status: true, result: true, finishedAt: true },
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' }
      });
      if (!company) {
        return rows.map((r) => {
          const p = parseJsonObject<unknown>(r.result);
          return { company: r.company, status: r.status, finished: r.finishedAt, threatLevel: isProfileV2(p) ? p.summary.threatLevel : null };
        });
      }
      const row = rows.find((r) => r.company.toLowerCase().includes(company.toLowerCase()));
      if (!row) throw new ToolError(`No threat model for "${company}".`);
      const p = parseJsonObject<unknown>(row.result);
      if (!isProfileV2(p)) return { company: row.company, status: row.status, note: 'No finished profile in the current format.' };
      return {
        company: row.company,
        link: `/demc/threat-intel/modelling/${row.id}`,
        threatLevel: p.summary.threatLevel,
        overview: p.summary.overview,
        topThreats: p.summary.topThreats,
        monitoringPriorities: p.summary.monitoringPriorities,
        actors: p.actors.items.map((a) => `${a.name} (${a.priority})`),
        scenarios: p.scenarios.items.map((s) => ({ id: s.id, rating: s.rating, scenario: s.scenario })),
        coverage: { techniques: p.coverage.techniques.length, covered: p.coverage.covered, partial: p.coverage.partial, notCovered: p.coverage.notCovered },
        useCases: p.useCases.items.map((u) => ({ id: u.id, useCase: u.useCase, wave: u.wave, logs: p.useCaseStatus[u.id] })),
        workshopQuestions: p.workshop.questions
      };
    }
  },

  // ===== Google SecOps (through the SecOps MCP connection) =====
  {
    name: 'secops_list_cases',
    label: 'Listing SecOps cases',
    description: "List cases in a client's Google SecOps (SOAR), newest first.",
    params: {
      client: { type: 'string', description: 'Client name or code', required: true },
      filter: { type: 'string', description: "SecOps case filter, e.g. Priority='PRIORITY_CRITICAL' AND Status='OPENED' (optional; ignored for clients read through the SOAR API)" },
      pageSize: { type: 'number', description: 'Max cases (default 50, max 200)' }
    },
    permissions: ['secops.view'],
    run: async (args) => {
      const client = await resolveClient(str(args, 'client'));
      // SOAR API (GET) when the client is mapped in Manage > SOAR Connections, else the MCP connection.
      const { cases } = await listClientCases(client.id, num(args, 'pageSize', 50, 1, 200), str(args, 'filter') || undefined);
      return cases.map((c) => ({
        id: String(c.id ?? String(c.name ?? '').split('/').pop()),
        title: c.displayName,
        priority: c.priority,
        environment: c.environment ?? null,
        stage: c.stage,
        status: c.status,
        assignee: c.assignee,
        alertCount: c.alertCount,
        created: c.createTime,
        updated: c.updateTime
      }));
    }
  },
  {
    name: 'secops_get_case',
    label: 'Reading a SecOps case',
    description: 'One Google SecOps case with its alerts and comments.',
    params: {
      client: { type: 'string', description: 'Client name or code', required: true },
      caseId: { type: 'string', description: 'Case id', required: true }
    },
    permissions: ['secops.view'],
    run: async (args) => {
      const client = await resolveClient(str(args, 'client'));
      return fetchSecopsItem(client.id, 'case', str(args, 'caseId'));
    }
  },
  {
    name: 'secops_list_alerts',
    label: 'Listing SecOps alerts',
    description: "Detection alerts in a client's Google SecOps SIEM.",
    params: {
      client: { type: 'string', description: 'Client name or code', required: true },
      days: { type: 'number', description: 'Last N days (default 1, max 30)' },
      openOnly: { type: 'boolean', description: 'Exclude closed alerts (default true)' },
      maxAlerts: { type: 'number', description: 'Max alerts (default 50, max 200)' }
    },
    permissions: ['secops.view'],
    run: async (args) => {
      const client = await resolveClient(str(args, 'client'));
      const days = num(args, 'days', 1, 1, 30);
      const result = await callSecops(await getSecopsTarget(client.id), 'listAlerts', {
        startTime: daysAgo(days).toISOString(),
        endTime: new Date().toISOString(),
        maxAlerts: num(args, 'maxAlerts', 50, 1, 200),
        ...(bool(args, 'openOnly') !== false && { statusFilter: 'feedback_summary.status != "CLOSED"' })
      });
      return findList(result, ['alerts', 'alertList', 'securityAlerts', 'items']).map((a) => {
        const detection = (a.detection as Record<string, unknown>[] | undefined)?.[0];
        const feedback = a.feedbackSummary as Record<string, unknown> | undefined;
        return {
          id: a.id,
          rule: detection?.ruleName ?? null,
          severity: feedback?.severityDisplay ?? detection?.severity ?? null,
          status: feedback?.status ?? null,
          verdict: feedback?.verdict ?? null,
          created: a.createdTime ?? a.detectionTime,
          caseName: a.caseName ?? null
        };
      });
    }
  },
  {
    name: 'secops_get_alert',
    label: 'Reading a SecOps alert',
    description: 'One Google SecOps alert with its detections.',
    params: {
      client: { type: 'string', description: 'Client name or code', required: true },
      alertId: { type: 'string', description: 'Alert id', required: true }
    },
    permissions: ['secops.view'],
    run: async (args) => {
      const client = await resolveClient(str(args, 'client'));
      return fetchSecopsItem(client.id, 'alert', str(args, 'alertId'));
    }
  },
  {
    name: 'secops_udm_search',
    label: 'Running a UDM search in SecOps',
    description: "Run a Google SecOps UDM search (not YARA-L) on a client's logs, e.g. principal.hostname = \"x\" AND metadata.event_type = \"PROCESS_LAUNCH\". Keep the time range short.",
    params: {
      client: { type: 'string', description: 'Client name or code', required: true },
      query: { type: 'string', description: 'UDM search query', required: true },
      days: { type: 'number', description: 'Last N days (default 1, max 30)' },
      maxEvents: { type: 'number', description: 'Max events (default 50, max 200)' }
    },
    permissions: ['secops.view'],
    run: async (args) => {
      const client = await resolveClient(str(args, 'client'));
      const query = str(args, 'query');
      if (!query) throw new ToolError('Give a UDM query.');
      const result = await runUdmSearch(
        await getSecopsTarget(client.id),
        query,
        num(args, 'days', 1, 1, 30),
        num(args, 'maxEvents', 50, 1, 200)
      );
      return { ...result, events: result.events.slice(0, 50), raw: result.raw.slice(0, 3) };
    }
  },

  // ===== Tickets =====
  {
    name: 'search_ticket_records',
    label: 'Searching ticket records',
    description: 'Ticket records AgenticSOC keeps (SOAR case linked to a Jira ticket): status, assignee, time to detect/respond.',
    params: {
      query: { type: 'string', description: 'Text in the Jira key, summary or SOAR case name (optional)' },
      environment: { type: 'string', description: 'SOAR environment / client (optional)' },
      status: { type: 'string', description: 'Jira status (optional)' },
      days: { type: 'number', description: 'Created in the last N days (default 30)' }
    },
    permissions: ['ticket-checking.view'],
    run: async (args) => {
      const query = str(args, 'query');
      const environment = str(args, 'environment');
      const status = str(args, 'status');
      const rows = await prisma.ticketRecords.findMany({
        where: { deletedAt: null, jiraCreatedAt: { gte: daysAgo(num(args, 'days', 30, 1, 365)) } },
        orderBy: { jiraCreatedAt: 'desc' },
        take: 2000
      });
      const found = rows.filter(
        (r) =>
          contains([r.jiraTicketKey, r.jiraSummary, r.soarCaseName, r.soarCaseId], query) &&
          contains([r.soarEnvironment], environment) &&
          contains([r.jiraStatus], status)
      );
      return {
        total: found.length,
        tickets: found.slice(0, LIMIT).map((r) => ({
          jiraKey: r.jiraTicketKey,
          summary: r.jiraSummary,
          status: r.jiraStatus,
          assignee: r.jiraAssignee,
          created: r.jiraCreatedAt,
          ttd: r.jiraTTD,
          ttr: r.jiraTTR,
          closed: r.isClosed,
          soarCase: `${r.soarCaseId} ${r.soarCaseName}`,
          environment: r.soarEnvironment,
          soarAssignee: r.soarAssignee
        }))
      };
    }
  },
  {
    name: 'jira_search',
    label: 'Searching Jira',
    description: 'Search Jira issues with JQL, e.g. project = SOC AND status != Done ORDER BY created DESC.',
    params: {
      jql: { type: 'string', description: 'JQL query', required: true },
      maxResults: { type: 'number', description: 'Max issues (default 25, max 100)' }
    },
    permissions: ['ticket-checking.view'],
    enabled: jiraConfigured,
    run: async (args) => {
      const jql = str(args, 'jql');
      if (!jql) throw new ToolError('Give a JQL query.');
      const params = {
        jql,
        maxResults: num(args, 'maxResults', 25, 1, 100),
        fields: 'summary,status,assignee,reporter,priority,issuetype,created,updated,labels'
      };
      let data: { issues?: Record<string, unknown>[]; total?: number };
      try {
        data = (await (await jira()).get('rest/api/3/search/jql', { params })).data;
      } catch (error) {
        if (!axios.isAxiosError(error) || ![404, 410].includes(error.response?.status ?? 0)) throw error;
        data = (await (await jira()).get('rest/api/2/search', { params })).data; // Jira Server / Data Center
      }
      return {
        total: data.total ?? null,
        issues: (data.issues ?? []).map((issue) => {
          const f = (issue.fields ?? {}) as Record<string, Record<string, unknown> | string | string[] | null>;
          const name = (v: unknown) => (v && typeof v === 'object' ? ((v as Record<string, unknown>).displayName ?? (v as Record<string, unknown>).name) : v) ?? null;
          return {
            key: issue.key,
            summary: f.summary,
            status: name(f.status),
            priority: name(f.priority),
            type: name(f.issuetype),
            assignee: name(f.assignee),
            reporter: name(f.reporter),
            created: f.created,
            updated: f.updated,
            labels: f.labels
          };
        })
      };
    }
  },
  {
    name: 'jira_get_issue',
    label: 'Reading a Jira issue',
    description: 'One Jira issue with description and latest comments.',
    params: { key: { type: 'string', description: 'Issue key, e.g. SOC-123', required: true } },
    permissions: ['ticket-checking.view'],
    enabled: jiraConfigured,
    run: async (args) => {
      const key = str(args, 'key').toUpperCase();
      if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) throw new ToolError('Give a Jira issue key such as SOC-123.');
      const { data } = await (await jira()).get(`rest/api/2/issue/${key}`, {
        params: { fields: 'summary,status,assignee,reporter,priority,issuetype,created,updated,labels,description,comment' }
      });
      const f = data.fields ?? {};
      const comments = (f.comment?.comments ?? []) as { author?: { displayName?: string }; created?: string; body?: unknown }[];
      return {
        key: data.key,
        summary: f.summary,
        status: f.status?.name,
        priority: f.priority?.name,
        type: f.issuetype?.name,
        assignee: f.assignee?.displayName ?? null,
        reporter: f.reporter?.displayName ?? null,
        created: f.created,
        updated: f.updated,
        labels: f.labels,
        description: jiraText(f.description).slice(0, 4000),
        comments: comments.slice(-10).map((c) => ({ author: c.author?.displayName, created: c.created, body: jiraText(c.body).slice(0, 1500) }))
      };
    }
  },

  // ===== Indicators, threat feeds, news =====
  {
    name: 'lookup_indicator',
    label: 'Checking an IP / domain / URL / CVE',
    description:
      'Enrich one IP address, domain, URL or CVE id: AgenticSOC threat feeds (CISA KEV, botnet C2, Spamhaus DROP, blocklists, Tor exits, phishing URLs), AgenticSOC threat intel IOCs, and (deep) ISP, ASN, country, open ports, CVEs (Shodan InternetDB), scanner status (GreyNoise), attack reports (SANS ISC), DNS, domain registration date (RDAP) and certificates (crt.sh). A domain or URL is pivoted to its IP. It does NOT query AbuseIPDB (API quota): tell the user to check AbuseIPDB manually in Other > IOC Check. Private IPs are never sent outside. Defanged input (hxxp, [.]) is fine.',
    params: {
      value: { type: 'string', description: 'IP address, domain, URL or CVE id', required: true },
      deep: { type: 'boolean', description: 'Also ask the public enrichment services (ISP, country, ports...). Default true; false = local AgenticSOC data only, nothing sent outside.' }
    },
    permissions: ['ai-chat.view'],
    run: async (args) => {
      const value = str(args, 'value');
      if (!detectType(value)) throw new ToolError('Give an IP address, domain, URL (http/https) or CVE id.');
      const r = await runIocCheck(value, bool(args, 'deep') === false ? 'quick' : 'deep', { skip: ['abuseipdb', 'misp'] });
      return {
        type: r.type,
        value: r.value,
        verdict: r.verdict,
        riskScore: r.score,
        summary: r.summary,
        notChecked: 'AbuseIPDB was not queried (API quota). Check it manually in Other > IOC Check.',
        tags: r.tags,
        resolvedIp: r.primaryIp,
        geo: r.geo,
        openPorts: r.ports,
        hostnames: r.hostnames.slice(0, 20),
        cves: r.cves.slice(0, 15).map((c) => ({ id: c.id, title: c.title, cvss: c.cvss, epss: c.epss, cisaKev: c.kev, ransomware: c.ransomware, publicPocs: c.pocCount })),
        sources: r.modules.map((m) => ({
          source: m.name,
          checked: m.pivot ?? r.value,
          verdict: m.verdict,
          summary: m.summary,
          fields: m.fields,
          items: m.items.slice(0, 10),
          link: m.link
        })),
        mitre: r.mitre.map((m) => ({ id: m.id, name: m.name, tactic: m.tactic, why: m.reason, defense: m.defense })),
        fullReport: `/demc/other/ioc-check?q=${encodeURIComponent(r.value)}&mode=${r.mode}`
      };
    }
  },
  {
    name: 'search_threat_feeds',
    label: 'Searching the threat feeds',
    description:
      'The global threat feeds AgenticSOC downloads: CISA KEV exploited CVEs (with EPSS), botnet C2 servers (abuse.ch), malicious IPs and netblocks (Spamhaus DROP, ET compromised, CINS, blocklist.de, Tor exits) and phishing / malware URLs (OpenPhish, URLhaus). Give value to check whether one IP (also inside listed netblocks), domain, URL or CVE is listed; or query to search text (vendor, product, malware, CVE, domain); or neither for the newest entries.',
    params: {
      value: { type: 'string', description: 'Exact IP, domain, URL or CVE id to look up (optional)' },
      query: { type: 'string', description: 'Text search such as Fortinet, Ivanti, QakBot, a domain (optional)' },
      group: { type: 'string', description: 'vulnerability (CISA KEV), c2, ip or url (optional; default all for query, vulnerability for newest)' },
      ransomware: { type: 'boolean', description: 'Only CISA KEV CVEs known to be used by ransomware (optional)' },
      limit: { type: 'number', description: 'Entries to return (default 25, max 50)' }
    },
    permissions: ['ai-chat.view'],
    run: async (args) => {
      const limit = num(args, 'limit', 25, 1, LIMIT);
      const shape = (h: Omit<IFeedHit, 'group' | 'verdict' | 'score' | 'url'> & { lastSeen?: Date }) => ({
        feed: h.name,
        kind: h.kind,
        value: h.value,
        title: h.title,
        description: h.description?.slice(0, 300) ?? null,
        details: Object.fromEntries(
          Object.entries(h.meta).filter(([k, v]) => v !== null && v !== '' && ['vendor', 'product', 'epss', 'dueDate', 'ransomware', 'malware', 'port', 'status', 'threat', 'tags'].includes(k))
        ),
        published: h.publishedAt ?? h.firstSeen
      });
      const value = str(args, 'value');
      if (value) {
        const detected = detectType(value);
        if (!detected) throw new ToolError('value must be an IP address, domain, URL or CVE id.');
        const hits =
          detected.type === 'ip'
            ? await lookupIp(detected.value)
            : detected.type === 'domain'
              ? await lookupDomain(detected.value)
              : detected.type === 'url'
                ? [...(await lookupUrl(detected.value)), ...(await lookupDomain(new URL(detected.value).hostname))]
                : [...(await lookupCves([detected.value])).values()];
        const unique = hits.filter((h, i) => hits.findIndex((x) => x.name === h.name && x.value === h.value) === i);
        return { value: detected.value, listed: unique.length > 0, entries: unique.slice(0, limit).map(shape) };
      }
      const query = str(args, 'query');
      const groupArg = str(args, 'group').toLowerCase() as FeedGroup;
      const groups: FeedGroup[] = ['vulnerability', 'c2', 'ip', 'url'].includes(groupArg) ? [groupArg] : query ? ['vulnerability', 'c2', 'ip', 'url'] : ['vulnerability'];
      const lists = await Promise.all(groups.map((group) => listFeedItems({ group, search: query || undefined, ransomware: bool(args, 'ransomware') === true, take: limit })));
      return groups.map((group, i) => ({ group, total: lists[i].total, entries: lists[i].items.slice(0, limit).map(shape) }));
    }
  },
  {
    name: 'search_news',
    label: 'Searching security news',
    description:
      'Latest cyber security news from public RSS feeds (BleepingComputer, The Hacker News, SecurityWeek, Dark Reading, Krebs on Security, Unit 42, CYFIRMA): about the newest 30 articles per source. Use it to find news related to a CVE, vendor, product, malware, threat actor, domain or IP. Separate several keywords with commas: an article matches any of them. For older or AI-analysed articles use search_threat_articles.',
    params: {
      query: { type: 'string', description: 'Keywords, comma separated, e.g. "CVE-2026-1234, Fortinet, FortiOS" (optional: empty = newest)' },
      days: { type: 'number', description: 'Published in the last N days (default 14)' },
      limit: { type: 'number', description: 'Articles to return (default 15, max 50)' }
    },
    permissions: ['news.view', 'threat-intel.view'],
    run: async (args) => {
      const news = await getNews();
      const terms = str(args, 'query')
        .split(/[,|]/)
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 2);
      const since = daysAgo(num(args, 'days', 14, 1, 365)).getTime();
      const found = news.items.filter((n) => {
        if (n.publishedAt && Date.parse(n.publishedAt) < since) return false;
        if (!terms.length) return true;
        const text = `${n.title} ${n.summary} ${n.categories.join(' ')}`.toLowerCase();
        return terms.some((t) => text.includes(t));
      });
      return {
        total: found.length,
        sourcesFailing: news.sources.filter((s) => !s.isSuccess).map((s) => s.name),
        articles: found.slice(0, num(args, 'limit', 15, 1, LIMIT)).map((n) => ({
          source: n.source,
          title: n.title,
          link: n.link,
          published: n.publishedAt,
          summary: n.summary,
          categories: n.categories.slice(0, 8)
        }))
      };
    }
  },

  // ===== Data sources and detection rules =====
  {
    name: 'search_data_sources',
    label: 'Searching data sources',
    description:
      'MITRE ATT&CK data sources in AgenticSOC with the log types mapped to them, the techniques they can detect, and which clients send those logs (asset counts). Search by data source name or code (e.g. "Process", "DS0009"), a log type (e.g. "WINDOWS_SYSMON") or a technique (e.g. T1059). With client, shows only that client\'s log coverage.',
    params: {
      query: { type: 'string', description: 'Data source name or code, log type, or MITRE technique id (optional)' },
      client: { type: 'string', description: 'Only this client (optional)' }
    },
    permissions: ['log-type.view', 'asset.view', 'coverage.view', 'detection.view'],
    run: async (args) => {
      const client = await optionalClient(args);
      const query = str(args, 'query');
      const technique = /^T\d{4}(\.\d{3})?$/i.test(query) ? query.toUpperCase() : '';
      const [sources, assets, customers] = await Promise.all([
        prisma.dataSources.findMany({
          select: {
            code: true,
            name: true,
            dataSourceLogTypes: { select: { logType: true }, where: { deletedAt: null } },
            dataSourceTechniques: { select: { technique: { select: { code: true, name: true } } }, where: { deletedAt: null } }
          },
          where: { deletedAt: null },
          orderBy: { code: 'asc' }
        }),
        prisma.assets.groupBy({
          by: ['customerId', 'logType'],
          _count: { _all: true },
          where: { deletedAt: null, logType: { not: null }, ...(client ? { customerId: client.id } : {}) }
        }),
        prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null } })
      ]);
      const names = new Map(customers.map((c) => [c.id, c.name]));
      const found = sources.filter((s) => {
        const techniques = s.dataSourceTechniques.map((t) => t.technique.code);
        if (technique) return techniques.some((code) => code === technique || code.startsWith(`${technique}.`) || technique.startsWith(`${code}.`));
        return contains([s.code, s.name, ...s.dataSourceLogTypes.map((l) => l.logType)], query);
      });
      return {
        total: found.length,
        dataSources: found.slice(0, LIMIT).map((s) => {
          const logTypes = s.dataSourceLogTypes.map((l) => l.logType);
          const clients = new Map<string, number>();
          for (const a of assets) {
            if (a.logType && logTypes.includes(a.logType)) {
              const name = names.get(a.customerId) ?? a.customerId;
              clients.set(name, (clients.get(name) ?? 0) + a._count._all);
            }
          }
          return {
            code: s.code,
            name: s.name,
            logTypes,
            techniqueCount: s.dataSourceTechniques.length,
            techniques: s.dataSourceTechniques.slice(0, 30).map((t) => `${t.technique.code} ${t.technique.name}`),
            clientsSendingLogs: [...clients.entries()].map(([name, assetCount]) => ({ client: name, assets: assetCount }))
          };
        })
      };
    }
  },
  {
    name: 'search_detection_rules',
    label: 'Searching detection rule code',
    description:
      'Search inside the detection rule code (YARA-L and others) of the use case library and of client-specific deployed versions, e.g. for an IP, domain, hash, UDM field, log type, function or rule name. Returns the matching lines; set full to get the whole rule when few rules match.',
    params: {
      text: { type: 'string', description: 'Text to find in the rule code', required: true },
      client: { type: 'string', description: 'Only rules deployed for this client (optional)' },
      full: { type: 'boolean', description: 'Return the full rule code (only when 3 or fewer rules match)' }
    },
    permissions: ['detection.view'],
    run: async (args) => {
      const text = str(args, 'text');
      if (text.length < 3) throw new ToolError('Give at least 3 characters to search for.');
      const client = await optionalClient(args);
      const rows = await prisma.rules.findMany({
        select: {
          id: true,
          detection: true,
          useCase: { select: { name: true, severity: true } },
          tool: { select: { name: true } },
          detailRules: {
            select: { detection: true, customer: { select: { id: true, name: true } } },
            where: { deletedAt: null }
          }
        },
        where: {
          deletedAt: null,
          useCase: { deletedAt: null },
          OR: [{ detection: { contains: text } }, { detailRules: { some: { deletedAt: null, detection: { contains: text } } } }],
          ...(client ? { detailRules: { some: { deletedAt: null, customerId: client.id } } } : {})
        },
        take: 200
      });
      const lower = text.toLowerCase();
      const snippet = (code: string): string[] => {
        const lines = code.split('\n');
        const out: string[] = [];
        lines.forEach((line, i) => {
          if (out.length < 5 && line.toLowerCase().includes(lower)) out.push(`${i + 1}: ${line.trim().slice(0, 200)}`);
        });
        return out;
      };
      const found = rows.filter((r) => r.detection.toLowerCase().includes(lower) || r.detailRules.some((d) => d.detection?.toLowerCase().includes(lower)));
      const full = bool(args, 'full') === true && found.length <= 3;
      return {
        total: found.length,
        rules: found.slice(0, 30).map((r) => {
          const custom = r.detailRules.filter((d) => d.detection && d.detection.toLowerCase().includes(lower) && d.detection !== r.detection);
          return {
            rule: /\brule\s+([A-Za-z0-9_]+)\s*\{/.exec(r.detection)?.[1] ?? null,
            useCase: r.useCase.name,
            severity: r.useCase.severity,
            tool: r.tool.name,
            deployedTo: [...new Set(r.detailRules.map((d) => d.customer.name))],
            matches: snippet(r.detection),
            clientVersions: custom.slice(0, 5).map((d) => ({ client: d.customer.name, matches: snippet(d.detection ?? '') })),
            ...(full ? { code: r.detection.slice(0, 8000) } : {})
          };
        })
      };
    }
  }
];

export const toolsForUser = async (permissions: string[]): Promise<IChatTool[]> => {
  const allowed = CHAT_TOOLS.filter((tool) => tool.permissions.some((p) => permissions.includes(p)));
  const enabled = await Promise.all(allowed.map(async (tool) => !tool.enabled || (await tool.enabled())));
  return allowed.filter((_tool, index) => enabled[index]);
};

export const describeTools = (tools: IChatTool[]): string =>
  tools
    .map((tool) => {
      const params = Object.entries(tool.params)
        .map(([name, p]) => `    - ${name} (${p.type}${p.required ? ', required' : ''}): ${p.description}`)
        .join('\n');
      return `- ${tool.name}: ${tool.description}${params ? `\n${params}` : '\n    (no arguments)'}`;
    })
    .join('\n');
