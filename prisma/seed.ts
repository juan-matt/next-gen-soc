import prisma from '@/utils/prisma';
import bcrypt from 'bcrypt';
import { Prisma } from './client/client';

const menus: {
  name: string;
  path?: string;
  sortOrder: number;
  parentName?: string;
}[] = [
  // Root
  {
    name: 'Home',
    path: '/demc',
    sortOrder: 1
  },
  {
    name: 'SOC Metrics',
    path: '/demc/soc-metrics',
    sortOrder: 2
  },
  {
    name: 'Admin',
    sortOrder: 3
  },
  {
    name: 'Manage',
    sortOrder: 4
  },
  {
    name: 'Use Case',
    sortOrder: 5
  },
  {
    name: 'Log Health',
    sortOrder: 6
  },
  {
    name: 'Threat Intel',
    sortOrder: 7
  },
  {
    name: 'MDR',
    sortOrder: 8
  },
  {
    name: 'Other',
    sortOrder: 9
  },
  {
    name: 'Guidance',
    path: '/demc/guidance',
    sortOrder: 10
  },

  // Admin
  {
    name: 'User & Permission',
    path: '/demc/admin/user-permission',
    sortOrder: 1,
    parentName: 'Admin'
  },
  {
    name: 'Audit Log',
    path: '/demc/admin/audit-log',
    sortOrder: 2,
    parentName: 'Admin'
  },
  {
    name: 'AI Provider',
    path: '/demc/admin/ai-provider',
    sortOrder: 3,
    parentName: 'Admin'
  },
  {
    name: 'API Access',
    path: '/demc/admin/api-access',
    sortOrder: 4,
    parentName: 'Admin'
  },
  {
    name: 'Integrations',
    path: '/demc/admin/integrations',
    sortOrder: 5,
    parentName: 'Admin'
  },
  {
    name: 'AI MCP & Agent',
    path: '/demc/admin/ai-mcp-agent',
    sortOrder: 6,
    parentName: 'Admin'
  },
  {
    name: 'MCP Server',
    path: '/demc/admin/mcp-server',
    sortOrder: 7,
    parentName: 'Admin'
  },
  {
    name: 'Security',
    path: '/demc/admin/security',
    sortOrder: 8,
    parentName: 'Admin'
  },

  // Manage
  {
    name: 'MITRE ATT&CK',
    path: '/demc/manage/mitre-attack',
    sortOrder: 1,
    parentName: 'Manage'
  },
  {
    name: 'Use Case Category',
    path: '/demc/manage/use-case-category',
    sortOrder: 2,
    parentName: 'Manage'
  },
  {
    name: 'Tool',
    path: '/demc/manage/tool',
    sortOrder: 3,
    parentName: 'Manage'
  },
  {
    name: 'Tenants',
    path: '/demc/manage/tenant',
    sortOrder: 0,
    parentName: 'Manage'
  },
  {
    name: 'Customer',
    path: '/demc/manage/customer',
    sortOrder: 4,
    parentName: 'Manage'
  },
  {
    name: 'Asset',
    path: '/demc/manage/asset',
    sortOrder: 5,
    parentName: 'Manage'
  },
  {
    name: 'Secret Key',
    path: '/demc/manage/secret-key',
    sortOrder: 6,
    parentName: 'Manage'
  },
  {
    name: 'SOAR Connections',
    path: '/demc/manage/soar',
    sortOrder: 7,
    parentName: 'Manage'
  },
  {
    name: 'Log Type',
    path: '/demc/manage/log-type',
    sortOrder: 7,
    parentName: 'Manage'
  },

  // Use Case
  {
    name: 'Detection',
    path: '/demc/use-case/detection',
    sortOrder: 1,
    parentName: 'Use Case'
  },
  {
    name: 'Coverage',
    path: '/demc/use-case/coverage',
    sortOrder: 2,
    parentName: 'Use Case'
  },
  {
    name: 'Rule Drafts',
    path: '/demc/use-case/draft',
    sortOrder: 3,
    parentName: 'Use Case'
  },
  {
    name: 'Detection Validation',
    path: '/demc/use-case/validation',
    sortOrder: 4,
    parentName: 'Use Case'
  },

  // Log Health
  {
    name: 'Log Data Quality',
    path: '/demc/log-health/quality',
    sortOrder: 1,
    parentName: 'Log Health'
  },
  {
    name: 'Log Filtering',
    path: '/demc/log-health/filtering',
    sortOrder: 2,
    parentName: 'Log Health'
  },
  {
    name: 'Scoring Settings',
    path: '/demc/log-health/scoring',
    sortOrder: 3,
    parentName: 'Log Health'
  },

  // MDR
  {
    name: 'MDR Alerts',
    path: '/demc/mdr/alerts',
    sortOrder: 1,
    parentName: 'MDR'
  },
  {
    name: 'MDR Agent Health',
    path: '/demc/mdr/agent-health',
    sortOrder: 2,
    parentName: 'MDR'
  },
  {
    name: 'MDR Coverage',
    path: '/demc/mdr/coverage',
    sortOrder: 3,
    parentName: 'MDR'
  },
  {
    name: 'MDR Endpoint',
    path: '/demc/mdr/endpoint',
    sortOrder: 4,
    parentName: 'MDR'
  },
  {
    name: 'MDR Customer',
    path: '/demc/mdr/customer',
    sortOrder: 5,
    parentName: 'MDR'
  },

  // Other
  {
    name: 'IOC Check',
    path: '/demc/other/ioc-check',
    sortOrder: 1,
    parentName: 'Other'
  },
  {
    name: 'Ticket Checking',
    path: '/demc/other/ticket-checking',
    sortOrder: 2,
    parentName: 'Other'
  },
  {
    name: 'All Tickets',
    path: '/demc/other/all-tickets',
    sortOrder: 3,
    parentName: 'Other'
  },
  {
    name: 'Threat Intel Overview',
    path: '/demc/threat-intel/overview',
    sortOrder: 1,
    parentName: 'Threat Intel'
  },
  {
    name: 'Threat Hunting',
    path: '/demc/threat-intel/hunting',
    sortOrder: 2,
    parentName: 'Threat Intel'
  },
  {
    name: 'Threat Modelling',
    path: '/demc/threat-intel/modelling',
    sortOrder: 3,
    parentName: 'Threat Intel'
  },
  {
    name: 'SecOps Cases & Alerts',
    path: '/demc/threat-intel/secops',
    sortOrder: 4,
    parentName: 'Threat Intel'
  },
  {
    name: 'Threat Feeds',
    path: '/demc/threat-intel/feeds',
    sortOrder: 5,
    parentName: 'Threat Intel'
  },
  {
    name: 'AI Chat',
    path: '/demc/other/ai-chat',
    sortOrder: 6,
    parentName: 'Other'
  },
  {
    name: 'Cyber Security News',
    path: '/demc/other/news',
    sortOrder: 5,
    parentName: 'Other'
  },
  {
    name: 'Broadcast',
    path: '/demc/other/broadcast',
    sortOrder: 4,
    parentName: 'Other'
  },
  {
    name: 'Demo Environment',
    path: '/demc/other/demo',
    sortOrder: 7,
    parentName: 'Other'
  }
];

const tools: Prisma.ToolsCreateInput[] = [
  { code: 'GSO', name: 'Google SecOps' },
  { code: 'MS', name: 'Microsoft Sentinel' }
];

const useCaseCategories: Prisma.UseCaseCategoriesCreateInput[] = [
  {
    identifier: 'RE',
    name: 'Reconnaissance',
    description:
      'Detect activities indicating that attackers are gathering information about the targeted environment, such as vulnerabilities, network configurations, or organizational assets.',
    sortOrder: 1
  },
  {
    identifier: 'DE',
    name: 'Delivery',
    description:
      'Detect methods used by attackers to deliver malicious payloads designed to infiltrate the targeted environment.',
    sortOrder: 2
  },
  {
    identifier: 'EX',
    name: 'Exploitation',
    description:
      'Detect attempts to exploit weaknesses in applications, systems, or network services in the targeted environment to execute malicious code and gain unauthorized access.',
    sortOrder: 3
  },
  {
    identifier: 'IN',
    name: 'Installation',
    description:
      'Detect actions taken to install malicious software or establish persistence within the compromised environment.',
    sortOrder: 4
  },
  {
    identifier: 'CC',
    name: 'Command & Control',
    description:
      'Detect communication channels between compromised environment and attacker-controlled infrastructure.',
    sortOrder: 5
  },
  {
    identifier: 'AO',
    name: 'Actions on Objectives',
    description:
      'Detect activities where attackers execute their final objectives to achieve their goals.',
    sortOrder: 6
  }
];

const permissions = [
  { name: 'user-permission.manage', menuName: 'User & Permission' },
  { name: 'audit-log.manage', menuName: 'Audit Log' },
  { name: 'ai-provider.view', menuName: 'AI Provider' },
  { name: 'ai-provider.manage', menuName: 'AI Provider' },
  { name: 'api-access.manage', menuName: 'API Access' },
  { name: 'integrations.manage', menuName: 'Integrations' },
  { name: 'ai-mcp-agent.view', menuName: 'AI MCP & Agent' },
  { name: 'mcp-server.view', menuName: 'MCP Server' },
  { name: 'mcp-server.manage', menuName: 'MCP Server' },
  { name: 'security.manage', menuName: 'Security' },
  { name: 'soc-metrics.view', menuName: 'SOC Metrics' },
  { name: 'soc-metrics.manage', menuName: 'SOC Metrics' },
  { name: 'mitre-attack.manage', menuName: 'MITRE ATT&CK' },
  { name: 'use-case-category.view', menuName: 'Use Case Category' },
  { name: 'use-case-category.manage', menuName: 'Use Case Category' },
  { name: 'tool.view', menuName: 'Tool' },
  { name: 'tool.manage', menuName: 'Tool' },
  { name: 'customer.view', menuName: 'Customer' },
  { name: 'customer.manage', menuName: 'Customer' },
  { name: 'asset.view', menuName: 'Asset' },
  { name: 'tenant.view', menuName: 'Tenants' },
  { name: 'asset.manage', menuName: 'Asset' },
  { name: 'secret-key.view', menuName: 'Secret Key' },
  { name: 'secret-key.manage', menuName: 'Secret Key' },
  { name: 'soar.view', menuName: 'SOAR Connections' },
  { name: 'soar.manage', menuName: 'SOAR Connections' },
  { name: 'log-type.view', menuName: 'Log Type' },
  { name: 'log-type.manage', menuName: 'Log Type' },
  { name: 'detection.view', menuName: 'Detection' },
  { name: 'detection.manage', menuName: 'Detection' },
  { name: 'coverage.view', menuName: 'Coverage' },
  { name: 'rule-draft.view', menuName: 'Rule Drafts' },
  { name: 'rule-draft.manage', menuName: 'Rule Drafts' },
  { name: 'detection-validation.view', menuName: 'Detection Validation' },
  { name: 'detection-validation.manage', menuName: 'Detection Validation' },
  { name: 'log-quality.view', menuName: 'Log Data Quality' },
  { name: 'log-quality.manage', menuName: 'Log Data Quality' },
  { name: 'log-filtering.view', menuName: 'Log Filtering' },
  { name: 'log-filtering.manage', menuName: 'Log Filtering' },
  { name: 'log-scoring.view', menuName: 'Scoring Settings' },
  { name: 'log-scoring.manage', menuName: 'Scoring Settings' },
  { name: 'mdr-alerts.view', menuName: 'MDR Alerts' },
  { name: 'mdr-alerts.manage', menuName: 'MDR Alerts' },
  { name: 'mdr-agent-health.view', menuName: 'MDR Agent Health' },
  { name: 'mdr-coverage.view', menuName: 'MDR Coverage' },
  { name: 'mdr-endpoint.manage', menuName: 'MDR Endpoint' },
  { name: 'mdr-customer.view', menuName: 'MDR Customer' },
  { name: 'mdr-customer.manage', menuName: 'MDR Customer' },
  { name: 'all-tickets.view', menuName: 'All Tickets' },
  { name: 'ticket-checking.view', menuName: 'Ticket Checking' },
  { name: 'ticket-checking.manage', menuName: 'Ticket Checking' },
  { name: 'broadcast.view', menuName: 'Broadcast' },
  { name: 'broadcast.manage', menuName: 'Broadcast' },
  { name: 'news.view', menuName: 'Cyber Security News' },
  { name: 'threat-intel.view', menuName: 'Threat Intel Overview' },
  { name: 'threat-intel.manage', menuName: 'Threat Intel Overview' },
  { name: 'threat-hunting.view', menuName: 'Threat Hunting' },
  { name: 'threat-hunting.manage', menuName: 'Threat Hunting' },
  { name: 'threat-modelling.view', menuName: 'Threat Modelling' },
  { name: 'threat-modelling.manage', menuName: 'Threat Modelling' },
  { name: 'secops.view', menuName: 'SecOps Cases & Alerts' },
  { name: 'ai-chat.view', menuName: 'AI Chat' },
  { name: 'secops.manage', menuName: 'SecOps Cases & Alerts' },
  { name: 'threat-feed.view', menuName: 'Threat Feeds' },
  { name: 'threat-feed.manage', menuName: 'Threat Feeds' },
  { name: 'demo.view', menuName: 'Demo Environment' }
];

async function seed() {
  const timestamp = () => new Date().toISOString();

  console.log(`🌱 [${timestamp()}] Seeding process initiated`);

  console.log(`\n📂 [${timestamp()}] Starting seeding for menus`);
  const validMenuNames = menus.map((menu) => menu.name);
  const staleMenus = await prisma.menus.deleteMany({
    where: { name: { notIn: validMenuNames } }
  });
  console.log(
    `🧹 [${timestamp()}] Successfully cleaned up '${staleMenus.count}' stale menu(s)`
  );

  const parentMenus = menus.filter((menu) => !menu.parentName);
  const parentMenuIdMap = new Map<string, string>();
  for (const menu of parentMenus) {
    try {
      const upsertedMenu = await prisma.menus.upsert({
        where: { name: menu.name },
        update: {
          path: menu.path ?? null,
          sortOrder: menu.sortOrder,
          parentMenuId: null
        },
        create: {
          name: menu.name,
          path: menu.path ?? null,
          sortOrder: menu.sortOrder,
          parentMenuId: null
        }
      });
      parentMenuIdMap.set(upsertedMenu.name, upsertedMenu.id);
      console.log(
        `✅ [${timestamp()}] Successfully upserted parent menu with ID '${upsertedMenu.id}' (${upsertedMenu.name})`
      );
    } catch (error) {
      console.error(
        `❌ [${timestamp()}] Failed to upsert parent menu '${menu.name}'\n`,
        error
      );
    }
  }

  const childMenus = menus.filter((menu) => menu.parentName);
  for (const menu of childMenus) {
    try {
      const parentMenuId = parentMenuIdMap.get(menu.parentName!);
      if (!parentMenuId) {
        console.error(
          `❌ [${timestamp()}] Failed to upsert child menu '${menu.name}' because the parent menu '${menu.parentName}' not found`
        );
        continue;
      }

      const upsertedChildMenu = await prisma.menus.upsert({
        where: { name: menu.name },
        update: {
          path: menu.path ?? null,
          sortOrder: menu.sortOrder,
          parentMenuId: parentMenuId
        },
        create: {
          name: menu.name,
          path: menu.path ?? null,
          sortOrder: menu.sortOrder,
          parentMenuId: parentMenuId
        }
      });
      console.log(
        `✅ [${timestamp()}] Successfully upserted child menu with ID '${upsertedChildMenu.id}' (${upsertedChildMenu.name})`
      );
    } catch (error) {
      console.error(
        `❌ [${timestamp()}] Failed to upsert child menu '${menu.name}'\n`,
        error
      );
    }
  }

  console.log(`\n📂 [${timestamp()}] Starting seeding for tools`);
  for (const tool of tools) {
    try {
      const upsertedTool = await prisma.tools.upsert({
        where: { code: tool.code },
        update: { name: tool.name },
        create: tool
      });
      console.log(
        `✅ [${timestamp()}] Successfully upserted tool with ID '${upsertedTool.id}' (${upsertedTool.name})`
      );
    } catch (error) {
      console.error(
        `❌ [${timestamp()}] Failed to upsert tool '${tool.name}'\n`,
        error
      );
    }
  }

  console.log(`\n📂 [${timestamp()}] Starting seeding for use case categories`);
  for (const useCaseCategory of useCaseCategories) {
    try {
      const upsertedUseCaseCategory = await prisma.useCaseCategories.upsert({
        where: { identifier: useCaseCategory.identifier },
        update: {
          name: useCaseCategory.name,
          description: useCaseCategory.description,
          sortOrder: useCaseCategory.sortOrder
        },
        create: useCaseCategory
      });
      console.log(
        `✅ [${timestamp()}] Successfully upserted use case category with ID '${upsertedUseCaseCategory.id}' (${upsertedUseCaseCategory.identifier} - ${upsertedUseCaseCategory.name})`
      );
    } catch (error) {
      console.error(
        `❌ [${timestamp()}] Failed to upsert use case category '${useCaseCategory.identifier}' - '${useCaseCategory.name}'\n`,
        error
      );
    }
  }

  console.log(`\n📂 [${timestamp()}] Starting seeding for permissions`);
  const allMenus = await prisma.menus.findMany({
    select: { id: true, name: true }
  });
  const menuIdMap = new Map(allMenus.map((menu) => [menu.name, menu.id]));

  for (const permission of permissions) {
    try {
      const upsertedPermission = await prisma.permissions.upsert({
        where: { name: permission.name },
        update: { menuId: menuIdMap.get(permission.menuName) ?? null },
        create: {
          name: permission.name,
          menuId: menuIdMap.get(permission.menuName) ?? null
        }
      });
      console.log(
        `✅ [${timestamp()}] Successfully upserted permission with ID '${upsertedPermission.id}' (${upsertedPermission.name})`
      );
    } catch (error) {
      console.error(
        `❌ [${timestamp()}] Failed to upsert permission '${permission.name}'\n`,
        error
      );
    }
  }

  // Local admin account for username + password login.
  // Set SEED_ADMIN_USERNAME, SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env.
  const adminUsername = process.env.SEED_ADMIN_USERNAME?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminUsername && adminPassword && process.env.DEMO_MODE !== 'true') {
    console.log(`\n📂 [${timestamp()}] Starting seeding for admin user`);
    try {
      const adminEmail = (
        process.env.SEED_ADMIN_EMAIL ?? `${adminUsername}@local`
      )
        .trim()
        .toLowerCase();
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      const admin = await prisma.users.upsert({
        where: { email: adminEmail },
        update: { username: adminUsername, password: passwordHash, isActive: true },
        create: {
          email: adminEmail,
          username: adminUsername,
          name: 'Administrator',
          password: passwordHash,
          isActive: true
        }
      });
      const allPermissions = await prisma.permissions.findMany({
        select: { id: true }
      });
      for (const permission of allPermissions) {
        await prisma.userPermissions.upsert({
          where: {
            userId_permissionId: { userId: admin.id, permissionId: permission.id }
          },
          update: { deletedAt: null },
          create: { userId: admin.id, permissionId: permission.id }
        });
      }
      console.log(
        `✅ [${timestamp()}] Successfully upserted admin user '${adminUsername}' with ${allPermissions.length} permission(s)`
      );
    } catch (error) {
      console.error(`❌ [${timestamp()}] Failed to upsert admin user\n`, error);
    }
  }

  console.log(`\n🎉 [${timestamp()}] Seeding process completed`);
}

seed()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
