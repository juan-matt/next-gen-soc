export const PERMISSION_LIST_API: {
  method: string;
  pathPrefix: string;
  permission: string;
}[] = [
  // ===== SOC Metrics =====
  { method: 'GET', pathPrefix: '/api/soc-metrics', permission: 'soc-metrics.view' },
  { method: 'POST', pathPrefix: '/api/soc-metrics', permission: 'soc-metrics.manage' },
  { method: 'PUT', pathPrefix: '/api/soc-metrics', permission: 'soc-metrics.manage' },
  { method: 'DELETE', pathPrefix: '/api/soc-metrics', permission: 'soc-metrics.manage' },
  // ===== API Access =====
  { method: 'GET', pathPrefix: '/api/security', permission: 'security.manage' },
  { method: 'PUT', pathPrefix: '/api/security', permission: 'security.manage' },
  { method: 'POST', pathPrefix: '/api/security', permission: 'security.manage' },
  { method: 'GET', pathPrefix: '/api/mcp-admin', permission: 'mcp-server.view' },
  { method: 'POST', pathPrefix: '/api/mcp-admin', permission: 'mcp-server.view' },
  { method: 'DELETE', pathPrefix: '/api/mcp-admin', permission: 'mcp-server.view' },
  { method: 'PUT', pathPrefix: '/api/mcp-admin', permission: 'mcp-server.manage' },
  { method: 'GET', pathPrefix: '/api/api-key', permission: 'api-access.manage' },
  { method: 'POST', pathPrefix: '/api/api-key', permission: 'api-access.manage' },
  { method: 'PUT', pathPrefix: '/api/api-key', permission: 'api-access.manage' },
  { method: 'DELETE', pathPrefix: '/api/api-key', permission: 'api-access.manage' },
  { method: 'GET', pathPrefix: '/api/ai-catalog', permission: 'ai-mcp-agent.view' },
  { method: 'GET', pathPrefix: '/api/threat-feed', permission: 'threat-feed.view' },
  { method: 'POST', pathPrefix: '/api/demo', permission: 'demo.view' },
  { method: 'POST', pathPrefix: '/api/threat-feed', permission: 'threat-feed.manage' },
  { method: 'GET', pathPrefix: '/api/integration', permission: 'integrations.manage' },
  { method: 'POST', pathPrefix: '/api/integration', permission: 'integrations.manage' },
  { method: 'PUT', pathPrefix: '/api/integration', permission: 'integrations.manage' },
  // ===== Tenants (ingestion SLA) =====
  {
    method: 'PUT',
    pathPrefix: '/api/tenant',
    permission: 'customer.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/tenant',
    permission: 'tenant.view'
  },
  // ===== Asset =====
  {
    method: 'POST',
    pathPrefix: '/api/asset/test-query',
    permission: 'asset.manage'
  },
  {
    method: 'POST',
    pathPrefix: '/api/asset',
    permission: 'asset.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/asset',
    permission: 'asset.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/asset',
    permission: 'asset.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/asset',
    permission: 'asset.view'
  },

  // ===== Broadcast =====
  {
    method: 'POST',
    pathPrefix: '/api/broadcast',
    permission: 'broadcast.manage'
  },

  // ===== Audit Log =====
  {
    method: 'GET',
    pathPrefix: '/api/audit-log',
    permission: 'audit-log.manage'
  },

  // ===== Customer =====
  {
    method: 'POST',
    pathPrefix: '/api/customer',
    permission: 'customer.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/customer',
    permission: 'customer.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/customer',
    permission: 'customer.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/customer',
    permission: 'customer.view'
  },

  // ===== Detail Rule =====
  {
    method: 'POST',
    pathPrefix: '/api/detail-rule',
    permission: 'detection.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/detail-rule',
    permission: 'detection.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/detail-rule',
    permission: 'detection.manage'
  },

  // ===== Rule =====
  {
    method: 'POST',
    pathPrefix: '/api/rule',
    permission: 'detection.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/rule',
    permission: 'detection.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/rule',
    permission: 'detection.manage'
  },

  // ===== Use Case > Rule Drafts =====
  { method: 'GET', pathPrefix: '/api/use-case/draft', permission: 'rule-draft.view' },
  { method: 'POST', pathPrefix: '/api/use-case/draft', permission: 'rule-draft.manage' },
  { method: 'PUT', pathPrefix: '/api/use-case/draft', permission: 'rule-draft.manage' },
  { method: 'PATCH', pathPrefix: '/api/use-case/draft', permission: 'rule-draft.manage' },
  { method: 'DELETE', pathPrefix: '/api/use-case/draft', permission: 'rule-draft.manage' },

  // ===== Use Case > Detection Validation =====
  { method: 'GET', pathPrefix: '/api/all-tickets', permission: 'all-tickets.view' },
  // ===== Log Health =====
  { method: 'GET', pathPrefix: '/api/log-quality', permission: 'log-quality.view' },
  { method: 'POST', pathPrefix: '/api/log-quality', permission: 'log-quality.manage' },
  { method: 'PUT', pathPrefix: '/api/log-quality', permission: 'log-quality.manage' },
  { method: 'DELETE', pathPrefix: '/api/log-quality', permission: 'log-quality.manage' },
  { method: 'GET', pathPrefix: '/api/log-filtering', permission: 'log-filtering.view' },
  { method: 'PATCH', pathPrefix: '/api/log-filtering', permission: 'log-filtering.manage' },
  { method: 'POST', pathPrefix: '/api/log-filtering', permission: 'log-filtering.manage' },
  { method: 'GET', pathPrefix: '/api/log-scoring', permission: 'log-scoring.view' },
  { method: 'PUT', pathPrefix: '/api/log-scoring', permission: 'log-scoring.manage' },
  { method: 'GET', pathPrefix: '/api/detection-validation', permission: 'detection-validation.view' },
  { method: 'POST', pathPrefix: '/api/detection-validation', permission: 'detection-validation.manage' },
  { method: 'PATCH', pathPrefix: '/api/detection-validation', permission: 'detection-validation.manage' },
  { method: 'DELETE', pathPrefix: '/api/detection-validation', permission: 'detection-validation.manage' },

  // ===== Use Case =====
  {
    method: 'POST',
    pathPrefix: '/api/use-case/sync/github',
    permission: 'detection.manage'
  },
  {
    method: 'POST',
    pathPrefix: '/api/use-case/sync/chronicle',
    permission: 'detection.manage'
  },
  {
    method: 'POST',
    pathPrefix: '/api/use-case/sync/chronicle-import',
    permission: 'detection.manage'
  },
  { method: 'GET', pathPrefix: '/api/use-case/sync/deploy-schedule', permission: 'detection.view' },
  { method: 'PUT', pathPrefix: '/api/use-case/sync/deploy-schedule', permission: 'detection.manage' },
  {
    method: 'GET',
    pathPrefix: '/api/use-case/coverage',
    permission: 'coverage.view'
  },
  {
    method: 'GET',
    pathPrefix: '/api/use-case/data-quality',
    permission: 'coverage.view'
  },
  {
    method: 'POST',
    pathPrefix: '/api/use-case/category',
    permission: 'use-case-category.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/use-case/category',
    permission: 'use-case-category.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/use-case/category',
    permission: 'use-case-category.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/use-case/category',
    permission: 'use-case-category.view'
  },
  {
    method: 'POST',
    pathPrefix: '/api/use-case',
    permission: 'detection.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/use-case',
    permission: 'detection.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/use-case',
    permission: 'detection.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/use-case',
    permission: 'detection.view'
  },

  // ===== MITRE ATT&CK =====
  {
    method: 'GET',
    pathPrefix: '/api/mitre-attack/sync',
    permission: 'mitre-attack.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/mitre-attack/tactics',
    permission: 'detection.view'
  },
  {
    method: 'GET',
    pathPrefix: '/api/mitre-attack/techniques',
    permission: 'detection.view'
  },

  // ===== Permission =====
  {
    method: 'PUT',
    pathPrefix: '/api/permission',
    permission: 'user-permission.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/permission',
    permission: 'user-permission.manage'
  },

  // ===== SOAR Connections =====
  { method: 'GET', pathPrefix: '/api/soar', permission: 'soar.view' },
  { method: 'POST', pathPrefix: '/api/soar', permission: 'soar.manage' },
  { method: 'PUT', pathPrefix: '/api/soar', permission: 'soar.manage' },
  { method: 'DELETE', pathPrefix: '/api/soar', permission: 'soar.manage' },

  // ===== Secret Key =====
  {
    method: 'POST',
    pathPrefix: '/api/secret-key',
    permission: 'secret-key.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/secret-key',
    permission: 'secret-key.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/secret-key',
    permission: 'secret-key.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/secret-key',
    permission: 'secret-key.view'
  },

  // ===== Log Type =====
  {
    method: 'POST',
    pathPrefix: '/api/log-type',
    permission: 'log-type.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/log-type',
    permission: 'log-type.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/log-type',
    permission: 'log-type.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/log-type/sync',
    permission: 'log-type.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/log-type',
    permission: 'log-type.view'
  },

  // ===== Ticket Checking =====
  {
    method: 'GET',
    pathPrefix: '/api/ticket-checking',
    permission: 'ticket-checking.view'
  },
  {
    method: 'POST',
    pathPrefix: '/api/ticket-checking/sync',
    permission: 'ticket-checking.manage'
  },

  // ===== Tool =====
  {
    method: 'POST',
    pathPrefix: '/api/tool',
    permission: 'tool.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/tool',
    permission: 'tool.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/tool',
    permission: 'tool.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/tool',
    permission: 'tool.view'
  },

  // ===== Google SecOps (MCP) =====
  // Specific entries first: the first match wins.
  {
    method: 'GET',
    pathPrefix: '/api/ai-chat',
    permission: 'ai-chat.view'
  },
  {
    method: 'POST',
    pathPrefix: '/api/ai-chat',
    permission: 'ai-chat.view'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/ai-chat',
    permission: 'ai-chat.view'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/secops/triage-settings',
    permission: 'secops.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/secops/triage-auto',
    permission: 'secops.manage'
  },
  {
    method: 'POST',
    pathPrefix: '/api/secops/triage-auto',
    permission: 'secops.manage'
  },
  {
    method: 'POST',
    pathPrefix: '/api/secops/analysis',
    permission: 'secops.manage'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/secops/analysis',
    permission: 'secops.manage'
  },
  {
    method: 'POST',
    pathPrefix: '/api/secops',
    permission: 'secops.view'
  },
  {
    method: 'GET',
    pathPrefix: '/api/secops',
    permission: 'secops.view'
  },

  // ===== Threat Intel / Hunting / Modelling =====
  {
    method: 'POST',
    pathPrefix: '/api/threat-intel',
    permission: 'threat-intel.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/threat-intel',
    permission: 'threat-intel.manage'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/threat-intel',
    permission: 'threat-intel.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/threat-intel',
    permission: 'threat-intel.view'
  },
  {
    method: 'POST',
    pathPrefix: '/api/threat-hunting',
    permission: 'threat-hunting.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/threat-hunting',
    permission: 'threat-hunting.manage'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/threat-hunting',
    permission: 'threat-hunting.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/threat-hunting',
    permission: 'threat-hunting.view'
  },
  {
    method: 'POST',
    pathPrefix: '/api/threat-model',
    permission: 'threat-modelling.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/threat-model',
    permission: 'threat-modelling.manage'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/threat-model',
    permission: 'threat-modelling.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/threat-model',
    permission: 'threat-modelling.view'
  },

  // ===== AI Provider & MCP Connector =====
  {
    method: 'POST',
    pathPrefix: '/api/ai-provider',
    permission: 'ai-provider.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/ai-provider',
    permission: 'ai-provider.manage'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/ai-provider',
    permission: 'ai-provider.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/ai-provider',
    permission: 'ai-provider.view'
  },
  {
    method: 'POST',
    pathPrefix: '/api/mcp-connector',
    permission: 'ai-provider.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/mcp-connector',
    permission: 'ai-provider.manage'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/mcp-connector',
    permission: 'ai-provider.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/mcp-connector',
    permission: 'ai-provider.view'
  },

  // ===== Cyber Security News =====
  {
    method: 'GET',
    pathPrefix: '/api/news',
    permission: 'news.view'
  },

  // ===== User =====
  {
    method: 'POST',
    pathPrefix: '/api/user',
    permission: 'user-permission.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/user',
    permission: 'user-permission.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/user',
    permission: 'user-permission.manage'
  },

  // ===== MDR Customer =====
  {
    method: 'POST',
    pathPrefix: '/api/mdr/customer',
    permission: 'mdr-customer.manage'
  },
  {
    method: 'PUT',
    pathPrefix: '/api/mdr/customer',
    permission: 'mdr-customer.manage'
  },
  {
    method: 'PATCH',
    pathPrefix: '/api/mdr/customer',
    permission: 'mdr-customer.manage'
  },
  {
    method: 'DELETE',
    pathPrefix: '/api/mdr/customer',
    permission: 'mdr-customer.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/mdr/customer',
    permission: 'mdr-customer.view'
  },

  // ===== MDR Alerts / Agent Health / Coverage (read-only) =====
  { method: 'POST', pathPrefix: '/api/mdr/alerts/triage', permission: 'mdr-alerts.manage' },
  { method: 'GET', pathPrefix: '/api/mdr/alerts', permission: 'mdr-alerts.view' },
  { method: 'GET', pathPrefix: '/api/mdr/agent-health', permission: 'mdr-agent-health.view' },
  { method: 'GET', pathPrefix: '/api/mdr/coverage', permission: 'mdr-coverage.view' },

  // ===== MDR Endpoint =====
  {
    method: 'POST',
    pathPrefix: '/api/mdr/endpoint',
    permission: 'mdr-endpoint.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/mdr/endpoint',
    permission: 'mdr-endpoint.manage'
  },

  // ===== MDR Agent Version =====
  {
    method: 'POST',
    pathPrefix: '/api/mdr/agent-version',
    permission: 'mdr-endpoint.manage'
  },
  {
    method: 'GET',
    pathPrefix: '/api/mdr/agent-version',
    permission: 'mdr-endpoint.manage'
  }
];

export const PUBLIC_LIST_API: string[] = [
  '/api/auth/login',
  '/api/auth/callback',
  '/api/auth/verify',
  '/api/auth/logout',
  '/api/auth/check-permission',
  // 2FA code step: checked by the short-lived cookie from /api/auth/login.
  '/api/auth/2fa',
  // OAuth return from detections.ai: checked by its one-time state.
  '/api/integration/detections-ai/callback',
  // AgenticSOC API: authenticated by API key inside the route (app/utils/public-api.ts).
  '/api/v1/',
  // MCP server + its OAuth endpoints: bearer token / PKCE checked inside (app/utils/mcp-server.ts).
  '/api/mcp-public/'
];
