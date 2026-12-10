// Sample data for the demo environment (Other > Demo Environment).
// Runs in the init-demo container against the demo database only:
//   DEMO_MODE=true DATABASE_NAME=demc_demo NODE_OPTIONS=--conditions=react-server npx tsx prisma/demo-seed.ts
// It wipes the demo data and builds it again with dates relative to today.
// Clients, hosts, people, IOCs and links are made up; CVEs and MITRE ATT&CK
// techniques are real public references.
import { saveIocCheck, runIocCheck } from '@/utils/ioc-check';
import { buildAnalysis, clientRules, IProfile, profileFor, saveAnalysis, expectedFields } from '@/utils/log-health';
import { StatsRow } from '@/utils/log-health-core';
import prisma from '@/utils/prisma';
import { DEFAULT_TARGETS } from '@/utils/soc-metrics';
import { gatherInsideOut } from '@/utils/threat-inside-out';
import { ATTACK_MAP_V1, buildDemoProfile, DEMO_PRESET_KEY, demoPresets, DIAGRAM_V1, PROFILE_V1 } from '@/utils/demo-threat-model';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

if (process.env.DEMO_MODE !== 'true' || !/demo/i.test(process.env.DATABASE_NAME ?? '')) {
  console.error('[demo-seed] refusing to run: DEMO_MODE=true and a demo DATABASE_NAME are required.');
  process.exit(1);
}

const MAIN_DB = process.env.MAIN_DATABASE_NAME || 'demc';
const NOW = Date.now();
const hoursAgo = (h: number): Date => new Date(NOW - h * 3_600_000);
const daysAgo = (d: number): Date => hoursAgo(d * 24);
const minutesAfter = (date: Date, m: number): Date => new Date(date.getTime() + m * 60_000);
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const json = (value: unknown): string => JSON.stringify(value);

// Deterministic random numbers, so every rebuild looks the same.
let seedState = 20261207;
const rand = (): number => {
  seedState = (seedState * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seedState / 2_147_483_648;
};
const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)];
const between = (min: number, max: number): number => Math.round(min + rand() * (max - min));

// ===== Wipe and copy reference data =====

const DEMO_TABLES = [
  'soc_rule_detections', 'soc_rule_catalog', 'soc_log_ingestion', 'log_filter_recs', 'log_health_results', 'log_health_runs', 'log_health_settings', 'log_health_profiles',
  'bas_run_tests', 'bas_runs', 'ai_chat_messages', 'ai_chats', 'api_request_logs', 'api_keys', 'audit_logs', 'ti_ioc_checks', 'ti_secops_analyses',
  'rule_drafts', 'ti_hunt_logs', 'ti_hunts', 'ti_iocs', 'ti_articles', 'ti_keywords', 'ti_threat_models',
  'soc_incidents', 'soc_metric_settings', 'ticket_records', 'log_absence_executions', 'log_absence_alerts',
  'log_absence_unmonitored_executions', 'assets', 'chronicles', 'detail_rules', 'rules', '_UseCasesTechniques',
  '_UseCasesUseCaseCategories', 'use_cases', 'data_source_techniques', 'data_source_log_types', 'data_sources',
  'secops_mcp_connections', 'mcp_connectors', 'ips', 'secret_keys', 'customers', 'ai_providers', 'integration_settings'
];

const columns = async (schema: string, table: string): Promise<string[]> =>
  (
    await prisma.$queryRawUnsafe<{ c: string }[]>(
      'SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
      schema,
      table
    )
  ).map((r) => r.c);

const wipeAndCopy = async (): Promise<void> => {
  const demoDb = (await prisma.$queryRawUnsafe<{ d: string }[]>('SELECT DATABASE() AS d'))[0].d;
  const existing = new Set(
    (await prisma.$queryRawUnsafe<{ t: string }[]>('SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', demoDb)).map((r) => r.t)
  );
  // Copy a table from the main AgenticSOC: only columns both databases have.
  const copy = async (tx: typeof prisma, table: string, where = ''): Promise<void> => {
    const mine = await columns(demoDb, table);
    const theirs = new Set(await columns(MAIN_DB, table));
    const list = mine.filter((c) => theirs.has(c)).map((c) => `\`${c}\``).join(', ');
    if (!list) return;
    await tx.$executeRawUnsafe(`INSERT IGNORE INTO \`${table}\` (${list}) SELECT ${list} FROM \`${MAIN_DB}\`.\`${table}\` ${where}`);
  };
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      for (const table of DEMO_TABLES) if (existing.has(table)) await tx.$executeRawUnsafe(`DELETE FROM \`${table}\``);
      // MITRE ATT&CK (public) once; the AI provider so the AI features work;
      // the abuse.ch key for the public feeds. Nothing else from the main AgenticSOC.
      if ((await tx.techniques.count()) === 0) {
        for (const table of ['tactics', 'techniques', '_TacticsTechniques']) await copy(tx as typeof prisma, table);
      }
      await copy(tx as typeof prisma, 'ai_providers', 'WHERE deleted_at IS NULL');
      await copy(tx as typeof prisma, 'integration_settings', "WHERE id = 'abusech'");
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    },
    { timeout: 120_000 }
  );
};

// ===== Clients and log sources =====

interface IAssetSeed {
  key: string;
  logType: string;
  dataSource: string;
  vendor: string;
  product: string;
  hostname: string;
  ip: string | null;
  method: string;
  location: string;
  // Down periods in hours ago: [start, end] (end null = still down).
  outages?: [number, number | null, string?][];
}

const CLIENTS = [
  {
    code: 'NSB',
    name: 'Nusantara Bank',
    emails: 'soc@nusantarabank.example, it-security@nusantarabank.example',
    sector: 'Banking',
    assets: [
      { key: 'ad', logType: 'WINDOWS_AD', dataSource: 'Windows Event Log', vendor: 'Microsoft', product: 'Active Directory', hostname: 'NSB-DC01.nsb.local', ip: '10.10.1.10', method: 'Bindplane agent', location: 'Jakarta DC' },
      { key: 'ad2', logType: 'WINDOWS_AD', dataSource: 'Windows Event Log', vendor: 'Microsoft', product: 'Active Directory', hostname: 'NSB-DC02.nsb.local', ip: '10.10.1.11', method: 'Bindplane agent', location: 'Surabaya DRC' },
      { key: 'sysmon', logType: 'WINDOWS_SYSMON', dataSource: 'Sysmon', vendor: 'Microsoft', product: 'Sysmon (workstations)', hostname: 'NSB-WKS fleet (1,240)', ip: null, method: 'Bindplane agent', location: 'Branches' },
      { key: 'fw', logType: 'FORTINET_FIREWALL', dataSource: 'Firewall', vendor: 'Fortinet', product: 'FortiGate 600F', hostname: 'NSB-FGT-HQ-01', ip: '10.10.0.1', method: 'Syslog', location: 'Jakarta DC' },
      { key: 'o365', logType: 'OFFICE_365', dataSource: 'SaaS audit', vendor: 'Microsoft', product: 'Microsoft 365', hostname: 'nusantarabank.onmicrosoft.com', ip: null, method: 'API feed', location: 'Cloud' },
      { key: 'entra', logType: 'AZURE_AD', dataSource: 'Identity', vendor: 'Microsoft', product: 'Entra ID', hostname: 'Entra ID tenant', ip: null, method: 'API feed', location: 'Cloud' },
      { key: 'edr', logType: 'CS_EDR', dataSource: 'EDR', vendor: 'CrowdStrike', product: 'Falcon Insight', hostname: 'Falcon CID NSB', ip: null, method: 'API feed', location: 'Cloud' },
      { key: 'cbs', logType: 'LINUX', dataSource: 'Linux auditd', vendor: 'Red Hat', product: 'RHEL 9 (core banking)', hostname: 'nsb-cbs-app01', ip: '10.20.5.21', method: 'Bindplane agent', location: 'Jakarta DC' },
      { key: 'proxy', logType: 'ZSCALER_WEBPROXY', dataSource: 'Web proxy', vendor: 'Zscaler', product: 'Zscaler Internet Access', hostname: 'ZIA NSS feed', ip: null, method: 'Webhook', location: 'Cloud', outages: [[96, 95.8, 'NSB-SUP-311']] },
      { key: 'dns', logType: 'INFOBLOX_DNS', dataSource: 'DNS', vendor: 'Infoblox', product: 'NIOS DNS', hostname: 'nsb-dns01', ip: '10.10.1.53', method: 'Syslog', location: 'Jakarta DC' }
    ] as IAssetSeed[]
  },
  {
    code: 'GRT',
    name: 'Garuda Retail',
    emails: 'security@garudaretail.example',
    sector: 'Retail & e-commerce',
    assets: [
      { key: 'ad', logType: 'WINDOWS_AD', dataSource: 'Windows Event Log', vendor: 'Microsoft', product: 'Active Directory', hostname: 'GRT-DC01.garuda.local', ip: '172.16.1.10', method: 'Bindplane agent', location: 'Bandung HQ' },
      { key: 'sysmon', logType: 'WINDOWS_SYSMON', dataSource: 'Sysmon', vendor: 'Microsoft', product: 'Sysmon (back office)', hostname: 'GRT-BO fleet (310)', ip: null, method: 'Bindplane agent', location: 'Stores' },
      { key: 'fw', logType: 'PAN_FIREWALL', dataSource: 'Firewall', vendor: 'Palo Alto Networks', product: 'PA-3220', hostname: 'GRT-PA-HQ-01', ip: '172.16.0.1', method: 'Syslog', location: 'Bandung HQ', outages: [[9, null, 'GRT-SUP-118'], [52, 49]] },
      { key: 'o365', logType: 'OFFICE_365', dataSource: 'SaaS audit', vendor: 'Microsoft', product: 'Microsoft 365', hostname: 'garudaretail.onmicrosoft.com', ip: null, method: 'API feed', location: 'Cloud' },
      { key: 'entra', logType: 'AZURE_AD', dataSource: 'Identity', vendor: 'Microsoft', product: 'Entra ID', hostname: 'Entra ID tenant', ip: null, method: 'API feed', location: 'Cloud', outages: [[75, 70, 'GRT-SUP-109']] },
      { key: 'mde', logType: 'MICROSOFT_DEFENDER_ENDPOINT', dataSource: 'EDR', vendor: 'Microsoft', product: 'Defender for Endpoint', hostname: 'MDE tenant GRT', ip: null, method: 'API feed', location: 'Cloud' },
      { key: 'web', logType: 'LINUX', dataSource: 'Linux auditd', vendor: 'Ubuntu', product: 'Ubuntu 22.04 (e-commerce)', hostname: 'grt-shop-web01', ip: '10.50.2.15', method: 'Bindplane agent', location: 'AWS ap-southeast-3', outages: [[50, null, 'GRT-SUP-115']] },
      { key: 'nginx', logType: 'NGINX', dataSource: 'Web server', vendor: 'F5', product: 'NGINX (storefront)', hostname: 'grt-shop-web01/02', ip: '10.50.2.15', method: 'Bindplane agent', location: 'AWS ap-southeast-3' },
      { key: 'aws', logType: 'AWS_CLOUDTRAIL', dataSource: 'Cloud audit', vendor: 'Amazon', product: 'AWS CloudTrail', hostname: 'aws-org-garuda', ip: null, method: 'S3 feed', location: 'AWS ap-southeast-3', outages: [[150, 146], [110, 104], [30, 27]] },
      { key: 'pos', logType: 'WINDOWS_DEFENDER_AV', dataSource: 'Antivirus', vendor: 'Microsoft', product: 'Defender AV (POS)', hostname: 'POS terminals (820)', ip: null, method: 'Bindplane agent', location: 'Stores' }
    ] as IAssetSeed[]
  }
];

// ===== MITRE data sources =====

const DATA_SOURCES: { code: string; name: string; logTypes: string[]; techniques: string[] }[] = [
  { code: 'DS0002', name: 'User Account', logTypes: ['WINDOWS_AD', 'AZURE_AD', 'OFFICE_365'], techniques: ['T1078', 'T1098', 'T1136', 'T1110', 'T1531', 'T1621'] },
  { code: 'DS0028', name: 'Logon Session', logTypes: ['WINDOWS_AD', 'AZURE_AD', 'LINUX'], techniques: ['T1078', 'T1021', 'T1110', 'T1550', 'T1078.004'] },
  { code: 'DS0009', name: 'Process', logTypes: ['WINDOWS_SYSMON', 'CS_EDR', 'MICROSOFT_DEFENDER_ENDPOINT'], techniques: ['T1059', 'T1059.001', 'T1055', 'T1003', 'T1003.001', 'T1218', 'T1047', 'T1053.005', 'T1569.002', 'T1505.003'] },
  { code: 'DS0017', name: 'Command', logTypes: ['WINDOWS_SYSMON', 'CS_EDR', 'MICROSOFT_DEFENDER_ENDPOINT', 'LINUX'], techniques: ['T1059', 'T1105', 'T1070', 'T1490', 'T1219'] },
  { code: 'DS0029', name: 'Network Traffic', logTypes: ['FORTINET_FIREWALL', 'PAN_FIREWALL', 'ZSCALER_WEBPROXY'], techniques: ['T1071', 'T1041', 'T1048', 'T1090', 'T1571', 'T1105', 'T1190'] },
  { code: 'DS0015', name: 'Application Log', logTypes: ['OFFICE_365', 'NGINX'], techniques: ['T1190', 'T1114', 'T1114.003', 'T1566', 'T1505.003'] },
  { code: 'DS0022', name: 'File', logTypes: ['WINDOWS_SYSMON', 'CS_EDR', 'MICROSOFT_DEFENDER_ENDPOINT', 'WINDOWS_DEFENDER_AV'], techniques: ['T1486', 'T1105', 'T1027', 'T1505.003'] },
  { code: 'DS0024', name: 'Windows Registry', logTypes: ['WINDOWS_SYSMON'], techniques: ['T1547.001', 'T1112'] },
  { code: 'DS0026', name: 'Active Directory', logTypes: ['WINDOWS_AD'], techniques: ['T1003.006', 'T1484', 'T1558.003', 'T1098'] },
  { code: 'DS0025', name: 'Cloud Service', logTypes: ['AWS_CLOUDTRAIL', 'AZURE_AD'], techniques: ['T1078.004', 'T1098', 'T1562.008', 'T1530'] },
  { code: 'DS0038', name: 'Domain Name', logTypes: ['INFOBLOX_DNS', 'ZSCALER_WEBPROXY'], techniques: ['T1071.004', 'T1568.002', 'T1583.001'] },
  { code: 'DS0019', name: 'Service', logTypes: ['WINDOWS_AD', 'WINDOWS_SYSMON'], techniques: ['T1543.003', 'T1569.002'] }
];

// ===== Detection use cases and rules =====

interface IUseCaseSeed {
  key: string;
  name: string;
  description: string;
  category: string; // use case category identifier
  severity: 'critical' | 'high' | 'medium' | 'low';
  riskScore: number;
  techniques: string[];
  logSource: string;
  tactic: string;
  rule: string; // YARA-L rule name
  events: string; // YARA-L events / match / outcome / condition body
  deploy: { NSB?: 'on' | 'pending' | 'off'; GRT?: 'on' | 'pending' | 'off' };
}

const USE_CASES: IUseCaseSeed[] = [
  {
    key: 'bruteforce', name: 'Brute force followed by successful logon', category: 'EX', severity: 'high', riskScore: 75,
    description: 'Ten or more failed logons for one account followed by a successful logon from the same source within 30 minutes.',
    techniques: ['T1110', 'T1078'], logSource: 'WINDOWS_AD', tactic: 'Credential Access', rule: 'demc_bruteforce_then_success',
    events: `  $fail.metadata.product_event_type = "4625"
  $fail.target.user.userid = $user
  $fail.principal.ip = $ip
  $ok.metadata.product_event_type = "4624"
  $ok.target.user.userid = $user
  $ok.principal.ip = $ip
  $fail.metadata.event_timestamp.seconds < $ok.metadata.event_timestamp.seconds

  match:
    $user, $ip over 30m

  outcome:
    $failures = count_distinct($fail.metadata.id)
    $risk_score = 75

  condition:
    #fail >= 10 and $ok`,
    deploy: { NSB: 'on', GRT: 'on' }
  },
  {
    key: 'travel', name: 'Impossible travel sign-in (Entra ID)', category: 'EX', severity: 'high', riskScore: 70,
    description: 'Two successful Entra ID sign-ins for the same user from countries more than 1,000 km apart within two hours.',
    techniques: ['T1078.004'], logSource: 'AZURE_AD', tactic: 'Initial Access', rule: 'demc_entra_impossible_travel',
    events: `  $a.metadata.log_type = "AZURE_AD"
  $a.security_result.action = "ALLOW"
  $a.target.user.email_addresses = $user
  $b.metadata.log_type = "AZURE_AD"
  $b.security_result.action = "ALLOW"
  $b.target.user.email_addresses = $user
  $a.principal.ip_geo_artifact.location.country_or_region != $b.principal.ip_geo_artifact.location.country_or_region

  match:
    $user over 2h

  outcome:
    $risk_score = 70

  condition:
    $a and $b`,
    deploy: { NSB: 'on', GRT: 'on' }
  },
  {
    key: 'mfa', name: 'MFA fatigue (repeated push denials)', category: 'EX', severity: 'medium', riskScore: 60,
    description: 'Five or more denied MFA push requests for one user within 15 minutes.',
    techniques: ['T1621'], logSource: 'AZURE_AD', tactic: 'Credential Access', rule: 'demc_mfa_push_fatigue',
    events: `  $e.metadata.log_type = "AZURE_AD"
  $e.security_result.description = /MFA denied/ nocase
  $e.target.user.email_addresses = $user

  match:
    $user over 15m

  outcome:
    $risk_score = 60

  condition:
    #e >= 5`,
    deploy: { NSB: 'on', GRT: 'off' }
  },
  {
    key: 'powershell', name: 'Encoded PowerShell command', category: 'IN', severity: 'high', riskScore: 70,
    description: 'PowerShell started with an encoded command (-enc / -EncodedCommand), often used to hide malicious scripts.',
    techniques: ['T1059.001', 'T1027'], logSource: 'WINDOWS_SYSMON', tactic: 'Execution', rule: 'demc_powershell_encoded',
    events: `  $e.metadata.event_type = "PROCESS_LAUNCH"
  $e.target.process.file.full_path = /powershell\\.exe$|pwsh\\.exe$/ nocase
  $e.target.process.command_line = /\\s-(e|en|enc|encodedcommand)\\s/ nocase

  outcome:
    $risk_score = 70

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'on' }
  },
  {
    key: 'lsass', name: 'LSASS memory access (credential dumping)', category: 'AO', severity: 'critical', riskScore: 90,
    description: 'A process other than known security tools opens lsass.exe with memory read access.',
    techniques: ['T1003.001'], logSource: 'WINDOWS_SYSMON', tactic: 'Credential Access', rule: 'demc_lsass_access',
    events: `  $e.metadata.product_event_type = "10"
  $e.target.process.file.full_path = /\\\\lsass\\.exe$/ nocase
  not $e.principal.process.file.full_path = /MsMpEng\\.exe$|CSFalconService\\.exe$/ nocase

  outcome:
    $risk_score = 90

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'pending' }
  },
  {
    key: 'shadow', name: 'Shadow copy deletion (ransomware precursor)', category: 'AO', severity: 'critical', riskScore: 95,
    description: 'vssadmin, wmic or PowerShell used to delete volume shadow copies.',
    techniques: ['T1490'], logSource: 'WINDOWS_SYSMON', tactic: 'Impact', rule: 'demc_shadow_copy_delete',
    events: `  $e.metadata.event_type = "PROCESS_LAUNCH"
  $e.target.process.command_line = /vssadmin.+delete\\s+shadows|shadowcopy\\s+delete|Win32_ShadowCopy.+Delete/ nocase

  outcome:
    $risk_score = 95

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'on' }
  },
  {
    key: 'newadmin', name: 'Account added to a privileged group', category: 'AO', severity: 'high', riskScore: 75,
    description: 'A user is added to Domain Admins, Enterprise Admins or Administrators.',
    techniques: ['T1098', 'T1136'], logSource: 'WINDOWS_AD', tactic: 'Persistence', rule: 'demc_privileged_group_add',
    events: `  $e.metadata.product_event_type = /^(4728|4732|4756)$/
  $e.target.group.group_display_name = /Domain Admins|Enterprise Admins|Administrators/ nocase

  outcome:
    $risk_score = 75

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'on' }
  },
  {
    key: 'schtask', name: 'Scheduled task created from a user folder', category: 'IN', severity: 'medium', riskScore: 55,
    description: 'schtasks.exe creates a task that runs a file from AppData, Temp or Public.',
    techniques: ['T1053.005'], logSource: 'WINDOWS_SYSMON', tactic: 'Persistence', rule: 'demc_schtask_user_path',
    events: `  $e.metadata.event_type = "PROCESS_LAUNCH"
  $e.target.process.file.full_path = /schtasks\\.exe$/ nocase
  $e.target.process.command_line = /\\/create/ nocase
  $e.target.process.command_line = /AppData|\\\\Temp\\\\|\\\\Users\\\\Public/ nocase

  outcome:
    $risk_score = 55

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'off' }
  },
  {
    key: 'c2', name: 'Connection to threat intel C2 indicator', category: 'CC', severity: 'high', riskScore: 80,
    description: 'Allowed outbound connection to an IP address on the AgenticSOC botnet C2 / threat intel list.',
    techniques: ['T1071'], logSource: 'FORTINET_FIREWALL', tactic: 'Command and Control', rule: 'demc_c2_ioc_match',
    events: `  $e.metadata.event_type = "NETWORK_CONNECTION"
  $e.security_result.action = "ALLOW"
  $e.target.ip in %demc_c2_ip_list

  outcome:
    $risk_score = 80

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'on' }
  },
  {
    key: 'exfil', name: 'Large outbound transfer to a rare destination', category: 'AO', severity: 'medium', riskScore: 60,
    description: 'More than 500 MB sent to a destination the organisation has not contacted in the last 30 days.',
    techniques: ['T1048', 'T1041'], logSource: 'FORTINET_FIREWALL', tactic: 'Exfiltration', rule: 'demc_large_outbound_rare_dest',
    events: `  $e.metadata.event_type = "NETWORK_CONNECTION"
  $e.target.ip = $dst
  $e.network.sent_bytes > 0

  match:
    $dst over 1h

  outcome:
    $bytes = sum($e.network.sent_bytes)
    $risk_score = 60

  condition:
    $e and $bytes > 524288000`,
    deploy: { NSB: 'on', GRT: 'off' }
  },
  {
    key: 'webshell', name: 'Web server spawning a shell (web shell)', category: 'IN', severity: 'critical', riskScore: 90,
    description: 'nginx, apache or php-fpm starts sh, bash, curl or wget.',
    techniques: ['T1505.003', 'T1190'], logSource: 'LINUX', tactic: 'Persistence', rule: 'demc_webserver_shell',
    events: `  $e.metadata.event_type = "PROCESS_LAUNCH"
  $e.principal.process.file.full_path = /nginx|httpd|apache2|php-fpm/ nocase
  $e.target.process.file.full_path = /\\/(sh|bash|dash|curl|wget|python3?)$/

  outcome:
    $risk_score = 90

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'on' }
  },
  {
    key: 'forward', name: 'Mailbox forwarding to an external address', category: 'AO', severity: 'high', riskScore: 70,
    description: 'An inbox rule or mailbox setting forwards mail to a domain outside the organisation.',
    techniques: ['T1114.003'], logSource: 'OFFICE_365', tactic: 'Collection', rule: 'demc_o365_external_forward',
    events: `  $e.metadata.log_type = "OFFICE_365"
  $e.metadata.product_event_type = /New-InboxRule|Set-InboxRule|Set-Mailbox/
  $e.target.resource.attribute.labels.value = /ForwardTo|ForwardingSmtpAddress|RedirectTo/ nocase

  outcome:
    $risk_score = 70

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'off' }
  },
  {
    key: 'cloudtrail', name: 'AWS CloudTrail logging stopped', category: 'AO', severity: 'high', riskScore: 80,
    description: 'StopLogging, DeleteTrail or UpdateTrail that disables CloudTrail.',
    techniques: ['T1562.008'], logSource: 'AWS_CLOUDTRAIL', tactic: 'Defense Evasion', rule: 'demc_aws_cloudtrail_stopped',
    events: `  $e.metadata.log_type = "AWS_CLOUDTRAIL"
  $e.metadata.product_event_type = /^(StopLogging|DeleteTrail|UpdateTrail)$/

  outcome:
    $risk_score = 80

  condition:
    $e`,
    deploy: { GRT: 'on' }
  },
  {
    key: 'dga', name: 'DNS query to a newly registered or DGA-like domain', category: 'CC', severity: 'medium', riskScore: 50,
    description: 'DNS lookups of domains with high entropy names or registered in the last 30 days.',
    techniques: ['T1568.002', 'T1071.004'], logSource: 'INFOBLOX_DNS', tactic: 'Command and Control', rule: 'demc_dns_dga_domain',
    events: `  $e.metadata.event_type = "NETWORK_DNS"
  $e.network.dns.questions.name = $domain
  re.regex($domain, \`^[a-z0-9]{16,}\\.(top|xyz|online|site)$\`)

  match:
    $domain over 1h

  outcome:
    $risk_score = 50

  condition:
    $e`,
    deploy: { NSB: 'on' }
  },
  {
    key: 'phishclick', name: 'User opened a known phishing URL', category: 'DE', severity: 'high', riskScore: 75,
    description: 'Web proxy allowed a request to a URL on the OpenPhish / AgenticSOC phishing list.',
    techniques: ['T1566.002'], logSource: 'ZSCALER_WEBPROXY', tactic: 'Initial Access', rule: 'demc_phishing_url_click',
    events: `  $e.metadata.event_type = "NETWORK_HTTP"
  $e.security_result.action = "ALLOW"
  $e.target.hostname in %demc_phishing_domains

  outcome:
    $risk_score = 75

  condition:
    $e`,
    deploy: { NSB: 'on', GRT: 'pending' }
  },
  {
    key: 'kerberoast', name: 'Kerberoasting (RC4 service tickets)', category: 'AO', severity: 'high', riskScore: 70,
    description: 'Many RC4-encrypted Kerberos service ticket requests from one account in a short time.',
    techniques: ['T1558.003'], logSource: 'WINDOWS_AD', tactic: 'Credential Access', rule: 'demc_kerberoasting',
    events: `  $e.metadata.product_event_type = "4769"
  $e.security_result.detection_fields["TicketEncryptionType"] = "0x17"
  $e.principal.user.userid = $user

  match:
    $user over 10m

  outcome:
    $risk_score = 70

  condition:
    #e >= 15`,
    deploy: { NSB: 'on', GRT: 'off' }
  }
];

const yaral = (u: IUseCaseSeed): string => `rule ${u.rule} {
  meta:
    author = "AgenticSOC demo"
    description = "${u.description.replace(/"/g, "'")}"
    severity = "${u.severity.toUpperCase()}"
    mitre_attack_technique = "${u.techniques.join(', ')}"

  events:
${u.events}
}
`;

// ===== Threat intel =====

interface IArticleSeed {
  slug: string;
  title: string;
  source: string;
  daysAgo: number;
  summary: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  clients: string[]; // client codes
  keywords: { type: string; value: string }[];
  analysis: {
    whatHappened: string;
    whoIsAtRisk: string;
    whatToCheck: string;
    priorityReason: string;
    techniques: [string, string][];
    tools: string[];
    products: [string, string, string][];
    cves: string[];
  };
  iocs: [string, string, string?][]; // type, value, note
}

const ARTICLES: IArticleSeed[] = [
  {
    slug: 'fortios-sslvpn-ransomware-sea-banks', source: 'AgenticSOC Demo Intel', daysAgo: 1, priority: 'critical', clients: ['NSB'],
    title: 'Ransomware affiliates exploit FortiOS SSL-VPN flaw against Southeast Asian banks',
    summary: 'An access broker is selling footholds in financial institutions gained through CVE-2024-21762 on unpatched FortiGate SSL-VPN appliances; two regional banks were hit by ransomware within a week of the initial access.',
    keywords: [{ type: 'technology', value: 'Fortinet' }, { type: 'sector', value: 'Banking' }, { type: 'region', value: 'Indonesia' }],
    analysis: {
      whatHappened: 'Attackers exploit the FortiOS SSL-VPN out-of-bounds write (CVE-2024-21762) to run code on the firewall, add a local admin, then use VPN access to reach domain controllers and deploy ransomware.',
      whoIsAtRisk: 'Nusantara Bank runs FortiGate 600F at the Jakarta DC with SSL-VPN enabled for staff access.',
      whatToCheck: 'Confirm the FortiOS version on NSB-FGT-HQ-01 is patched; search for new local admin accounts and SSL-VPN logons from the IOCs below; review DC logons from the VPN pool in the last 14 days.',
      priorityReason: 'Actively exploited (CISA KEV), matches a client technology and sector, and leads directly to ransomware.',
      techniques: [['T1190', 'Exploit Public-Facing Application'], ['T1078', 'Valid Accounts'], ['T1136', 'Create Account'], ['T1486', 'Data Encrypted for Impact']],
      tools: ['Cobalt Strike', 'AnyDesk', 'Rclone'], products: [['Fortinet', 'FortiOS SSL-VPN', '7.0.0-7.0.13, 7.2.0-7.2.6, 7.4.0-7.4.2']], cves: ['CVE-2024-21762']
    },
    iocs: [['ip', '203.0.113.45', 'SSL-VPN exploitation source'], ['ip', '198.51.100.77', 'Cobalt Strike team server'], ['domain', 'update-fortinet-cdn.example', 'Payload host'], ['sha256', sha256('demo-ransom-loader'), 'Ransomware loader'], ['filename', 'svcupd.exe', 'Dropped loader']]
  },
  {
    slug: 'panos-globalprotect-exploited', source: 'AgenticSOC Demo Intel', daysAgo: 3, priority: 'critical', clients: ['GRT'],
    title: 'PAN-OS GlobalProtect command injection still exploited to backdoor retail networks',
    summary: 'Threat actors continue to exploit CVE-2024-3400 on internet-facing PAN-OS GlobalProtect gateways, dropping a Python backdoor and stealing firewall configurations.',
    keywords: [{ type: 'technology', value: 'Palo Alto Networks' }, { type: 'sector', value: 'Retail' }],
    analysis: {
      whatHappened: 'Unauthenticated command injection in the GlobalProtect feature lets attackers run commands as root, install a backdoor and export the running configuration with credentials.',
      whoIsAtRisk: 'Garuda Retail uses a PA-3220 at Bandung HQ; its firewall logs have not reached SecOps for 9 hours, so exploitation could go unseen.',
      whatToCheck: 'Restore firewall log ingestion first; check the PAN-OS version and GlobalProtect exposure; hunt for the IOCs and for config exports.',
      priorityReason: 'Actively exploited, matches the client firewall, and the client currently has a visibility gap on that device.',
      techniques: [['T1190', 'Exploit Public-Facing Application'], ['T1059', 'Command and Scripting Interpreter'], ['T1105', 'Ingress Tool Transfer']],
      tools: ['UPSTYLE backdoor'], products: [['Palo Alto Networks', 'PAN-OS GlobalProtect', '10.2, 11.0, 11.1 before hotfixes']], cves: ['CVE-2024-3400']
    },
    iocs: [['ip', '203.0.113.150', 'Exploitation source'], ['ip', '192.0.2.88', 'Backdoor C2'], ['url', 'http://192.0.2.88/patch', 'Backdoor download'], ['sha256', sha256('demo-upstyle'), 'update.py backdoor']]
  },
  {
    slug: 'phishing-kit-indonesian-ecommerce', source: 'AgenticSOC Demo Intel', daysAgo: 2, priority: 'high', clients: ['GRT'],
    title: 'Phishing kit impersonates Indonesian e-commerce brands to steal card data',
    summary: 'A phishing-as-a-service kit clones checkout pages of Indonesian retailers and promotes them through SMS and paid search ads.',
    keywords: [{ type: 'sector', value: 'Retail' }, { type: 'region', value: 'Indonesia' }, { type: 'msp', value: 'Garuda Retail' }],
    analysis: {
      whatHappened: 'Cloned storefront and payment pages collect card numbers and OTPs, then relay them to a Telegram bot. Some lures use the Garuda Retail brand.',
      whoIsAtRisk: 'Garuda Retail customers and brand; employees who search for the online shop may land on the ads.',
      whatToCheck: 'Hunt proxy and DNS logs for the phishing domains; request takedown; warn the customer service team.',
      priorityReason: 'Targets the client brand directly in the client region.',
      techniques: [['T1566.002', 'Spearphishing Link'], ['T1583.001', 'Domains'], ['T1056.003', 'Web Portal Capture']],
      tools: ['Telegram bot exfiltration'], products: [], cves: []
    },
    iocs: [['domain', 'garuda-retail-promo.example', 'Brand lure'], ['domain', 'checkout-garudaretail.example', 'Fake checkout'], ['url', 'https://checkout-garudaretail.example/pay', 'Card harvesting page'], ['ip', '198.51.100.23', 'Kit hosting']]
  },
  {
    slug: 'm365-aitm-mfa-bypass', source: 'AgenticSOC Demo Intel', daysAgo: 5, priority: 'high', clients: ['NSB', 'GRT'],
    title: 'Adversary-in-the-middle phishing campaign bypasses MFA for Microsoft 365 users',
    summary: 'A large AiTM campaign proxies the Microsoft sign-in page, steals session cookies and creates inbox rules to hide replies from victims.',
    keywords: [{ type: 'technology', value: 'Microsoft 365' }, { type: 'region', value: 'Southeast Asia' }],
    analysis: {
      whatHappened: 'Victims sign in through a reverse proxy; the stolen session cookie gives the attacker a valid session without MFA. Attackers then add forwarding rules and send internal phishing.',
      whoIsAtRisk: 'Both clients use Microsoft 365 and Entra ID.',
      whatToCheck: 'Look for sign-ins from the IOC ranges, new inbox rules forwarding externally, and impossible travel alerts in the last 7 days.',
      priorityReason: 'Bypasses MFA and both clients are exposed; Garuda Retail has no mailbox forwarding rule switched on.',
      techniques: [['T1557', 'Adversary-in-the-Middle'], ['T1078.004', 'Cloud Accounts'], ['T1114.003', 'Email Forwarding Rule'], ['T1539', 'Steal Web Session Cookie']],
      tools: ['Evilginx-style proxy'], products: [['Microsoft', 'Microsoft 365 / Entra ID', 'all']], cves: []
    },
    iocs: [['domain', 'login-microsoftonline-sso.example', 'AiTM proxy'], ['ip', '203.0.113.201', 'Session replay source'], ['ip', '203.0.113.202', 'Session replay source']]
  },
  {
    slug: 'nginx-webshell-retail', source: 'AgenticSOC Demo Intel', daysAgo: 8, priority: 'medium', clients: ['GRT'],
    title: 'Misconfigured NGINX and PHP stacks used to plant web shells on online stores',
    summary: 'Attackers scan for exposed upload folders on NGINX + PHP-FPM storefronts and drop web shells to skim payment data.',
    keywords: [{ type: 'technology', value: 'Nginx' }, { type: 'sector', value: 'Retail' }],
    analysis: {
      whatHappened: 'Upload folders executable by PHP-FPM let attackers upload a PHP web shell, then inject a card skimmer into the checkout JavaScript.',
      whoIsAtRisk: 'Garuda Retail storefront (grt-shop-web01/02).',
      whatToCheck: 'Check that grt-shop-web01 logs are flowing again (down for 2 days); review new PHP files in upload folders; run the web shell hunt.',
      priorityReason: 'Matches the client stack; the client web server log source is currently down.',
      techniques: [['T1505.003', 'Web Shell'], ['T1190', 'Exploit Public-Facing Application']],
      tools: ['China Chopper-style web shell'], products: [['F5', 'NGINX + PHP-FPM', 'misconfiguration']], cves: []
    },
    iocs: [['ip', '192.0.2.140', 'Scanner'], ['filename', 'img_cache.php', 'Web shell'], ['md5', sha256('demo-webshell').slice(0, 32), 'Web shell']]
  },
  {
    slug: 'rmm-hands-on-keyboard', source: 'AgenticSOC Demo Intel', daysAgo: 6, priority: 'medium', clients: ['NSB'],
    title: 'Hands-on-keyboard intrusions abuse remote management tools in financial services',
    summary: 'Incident responders report more intrusions where attackers install legitimate RMM tools after initial access to blend in with IT activity.',
    keywords: [{ type: 'sector', value: 'Banking' }, { type: 'technology', value: 'CrowdStrike' }],
    analysis: {
      whatHappened: 'After phishing or VPN access, attackers install AnyDesk, Atera or ScreenConnect, then dump credentials and move laterally.',
      whoIsAtRisk: 'Nusantara Bank workstations and servers.',
      whatToCheck: 'List RMM software executions not approved by IT; check LSASS access alerts and new services in the last 30 days.',
      priorityReason: 'Common precursor to ransomware in the client sector.',
      techniques: [['T1219', 'Remote Access Software'], ['T1003.001', 'LSASS Memory'], ['T1021.001', 'Remote Desktop Protocol']],
      tools: ['AnyDesk', 'Atera', 'ScreenConnect', 'Mimikatz'], products: [], cves: []
    },
    iocs: [['domain', 'rmm-support-desk.example', 'Fake IT support portal'], ['ip', '198.51.100.120', 'RMM relay']]
  },
  {
    slug: 'aws-keys-leaked-abused', source: 'AgenticSOC Demo Intel', daysAgo: 10, priority: 'medium', clients: ['GRT'],
    title: 'Leaked AWS access keys abused within minutes to disable logging and mine crypto',
    summary: 'Keys pushed to public code repositories are found by automated scanners; attackers stop CloudTrail, create users and launch GPU instances.',
    keywords: [{ type: 'technology', value: 'AWS' }],
    analysis: {
      whatHappened: 'Automated tooling finds AWS keys in public repos, checks permissions, stops CloudTrail logging and creates new IAM users for persistence.',
      whoIsAtRisk: 'Garuda Retail AWS organisation (e-commerce workloads).',
      whatToCheck: 'Review the CloudTrail gaps of the last week (3 ingestion outages); check for StopLogging and new IAM users.',
      priorityReason: 'Matches client cloud usage, and the client CloudTrail feed had repeated gaps.',
      techniques: [['T1078.004', 'Cloud Accounts'], ['T1562.008', 'Disable or Modify Cloud Logs'], ['T1496', 'Resource Hijacking']],
      tools: [], products: [['Amazon', 'AWS IAM / CloudTrail', 'n/a']], cves: []
    },
    iocs: [['ip', '203.0.113.99', 'Key validation source']]
  },
  {
    slug: 'lazarus-swift-asia', source: 'AgenticSOC Demo Intel', daysAgo: 12, priority: 'high', clients: ['NSB'],
    title: 'North Korea-linked group targets payment operators in Asia with fake job offers',
    summary: 'A state-sponsored group sends fake recruitment documents to payment and SWIFT operators, leading to a modular backdoor.',
    keywords: [{ type: 'sector', value: 'Banking' }, { type: 'watch', value: 'Lazarus' }],
    analysis: {
      whatHappened: 'Weaponised job description documents load a DLL backdoor that collects system information and waits for operator commands.',
      whoIsAtRisk: 'Nusantara Bank payment operations staff.',
      whatToCheck: 'Hunt for the hashes and domains; check Office child processes on payment operator workstations.',
      priorityReason: 'State actor targeting the client sector and payment systems.',
      techniques: [['T1566.001', 'Spearphishing Attachment'], ['T1204.002', 'Malicious File'], ['T1071.001', 'Web Protocols']],
      tools: ['Custom DLL backdoor'], products: [], cves: []
    },
    iocs: [['domain', 'careers-fintech-asia.example', 'Lure host'], ['sha256', sha256('demo-lazarus-doc'), 'Job offer document'], ['ip', '192.0.2.201', 'Backdoor C2']]
  },
  {
    slug: 'weekly-vuln-roundup', source: 'AgenticSOC Demo Intel', daysAgo: 4, priority: 'low', clients: [],
    title: 'Weekly vulnerability roundup: browsers, VPNs and backup software',
    summary: 'Patches for Chrome, several VPN appliances and backup software; none of the products match monitored client assets.',
    keywords: [],
    analysis: {
      whatHappened: 'Routine patch releases with a few high-severity fixes.',
      whoIsAtRisk: 'No monitored client asset matches.', whatToCheck: 'Normal patch cycle.',
      priorityReason: 'No match with client technologies.', techniques: [], tools: [], products: [], cves: []
    },
    iocs: []
  }
];


// ===== Hunt result samples =====

// A UDM event in the demo, turned into the shape the Hunting page shows
// (IHuntRunSample: one summary row per event plus the raw UDM JSON).
interface IDemoEvent {
  time: Date;
  eventType: string;
  logType: string;
  product: string;
  principal: { hostname?: string; ip?: string; port?: number; user?: string };
  target: { hostname?: string; ip?: string; port?: number };
  action: string;
  detail: string;
}
const side = (s: IDemoEvent['principal']): string =>
  [s.user, s.hostname, s.ip ? `${s.ip}${s.port ? `:${s.port}` : ''}` : null].filter(Boolean).join(' · ');
const huntSample = (events: IDemoEvent[]) => ({
  moreAvailable: false,
  events: events.map((e) => ({
    time: e.time.toISOString(),
    eventType: e.eventType,
    product: e.product,
    principal: side(e.principal) || null,
    target: side(e.target) || null,
    detail: `${e.action}: ${e.detail}`
  })),
  raw: events.map((e) =>
    json({
      metadata: { event_timestamp: e.time.toISOString(), event_type: e.eventType, log_type: e.logType, product_name: e.product },
      principal: { hostname: e.principal.hostname, ip: e.principal.ip ? [e.principal.ip] : undefined, port: e.principal.port, user: e.principal.user ? { userid: e.principal.user } : undefined },
      target: { hostname: e.target.hostname, ip: e.target.ip ? [e.target.ip] : undefined, port: e.target.port },
      security_result: [{ action: [e.action], summary: e.detail }]
    })
  )
});

// ===== Main =====

const main = async (): Promise<void> => {
  console.log('[demo-seed] wiping demo data and copying reference data...');
  await wipeAndCopy();

  // Fictional authors, so pages that show "created by" have a name. They
  // cannot log in (inactive, no password).
  const author = async (email: string, name: string): Promise<string> =>
    (await prisma.users.upsert({ where: { email }, update: { name, isActive: false, password: null }, create: { email, name, isActive: false } })).id;
  const engineer = await author('rina.kusuma@demc-demo.example', 'Rina Kusuma (demo)');
  const analyst = await author('andi.pratama@demc-demo.example', 'Andi Pratama (demo)');
  const by = (id: string) => ({ createdById: id, lastUpdatedById: id });

  const tools = await prisma.tools.findMany();
  const gso = tools.find((t) => t.code === 'GSO')!;
  const categories = new Map((await prisma.useCaseCategories.findMany()).map((c) => [c.identifier, c.id]));
  const techniqueCodes = new Set((await prisma.techniques.findMany({ select: { code: true } })).map((t) => t.code));
  const knownTechniques = (codes: string[]): string[] => codes.filter((c) => techniqueCodes.has(c));

  // Clients, Chronicle placeholders, assets, ingestion history.
  console.log('[demo-seed] clients and log sources...');
  const clientIds: Record<string, string> = {};
  for (const client of CLIENTS) {
    const customer = await prisma.customers.create({
      data: { code: client.code, name: client.name, emails: client.emails, isMonitored: true, ingestionSlaTarget: 99 }
    });
    clientIds[client.code] = customer.id;
    await prisma.chronicles.create({
      data: { name: `${client.name} SecOps (demo)`, gCustomerId: `demo-${client.code.toLowerCase()}`, gcpProjectNumber: '000000000000', region: 'asia-southeast2', customerId: customer.id }
    });
    for (const a of client.assets) {
      const asset = await prisma.assets.create({
        data: {
          customerId: customer.id,
          dataSource: a.dataSource,
          vendor: a.vendor,
          product: a.product,
          hostname: a.hostname,
          ipAddress: a.ip,
          location: a.location,
          logType: a.logType,
          ingestionMethod: a.method,
          query: `metadata.log_type = "${a.logType}"${a.hostname && !a.hostname.includes('(') ? ` and principal.hostname = "${a.hostname}"` : ''}`,
          threshold: 60,
          isMonitored: true,
          createdAt: daysAgo(120)
        }
      });
      // Down periods.
      for (const [start, end, ticket] of a.outages ?? []) {
        await prisma.logAbsenceAlerts.create({
          data: {
            assetId: asset.id,
            status: end === null ? 'open' : 'closed',
            startTime: hoursAgo(start),
            endTime: end === null ? null : hoursAgo(end),
            originalThreshold: 60,
            jiraTicketKey: ticket ?? null
          }
        });
      }
      // Hourly checks for the last 24 hours.
      const isDown = (h: number): boolean => (a.outages ?? []).some(([s, e]) => h <= s && (e === null || h >= e));
      const base = between(800, 40_000);
      for (let h = 24; h >= 1; h--) {
        await prisma.logAbsenceExecutions.create({
          data: {
            assetId: asset.id,
            query: `metadata.log_type = "${a.logType}"`,
            startTime: hoursAgo(h + 1),
            endTime: hoursAgo(h),
            eventCount: isDown(h) ? 0 : Math.round(base * (0.7 + rand() * 0.6))
          }
        });
      }
    }
  }

  // MITRE data sources.
  console.log('[demo-seed] data sources...');
  const techniqueIds = new Map((await prisma.techniques.findMany({ select: { id: true, code: true } })).map((t) => [t.code, t.id]));
  for (const ds of DATA_SOURCES) {
    const row = await prisma.dataSources.create({ data: { code: ds.code, name: ds.name, url: `https://attack.mitre.org/datasources/${ds.code}/` } });
    for (const logType of ds.logTypes) await prisma.dataSourceLogTypes.create({ data: { dataSourceId: row.id, logType } });
    for (const code of knownTechniques(ds.techniques)) {
      await prisma.dataSourceTechniques.create({ data: { dataSourceId: row.id, techniqueId: techniqueIds.get(code)! } });
    }
  }

  // Use cases, rules, deployments.
  console.log('[demo-seed] use cases and rules...');
  const ruleIds: Record<string, string> = {};
  for (const [index, u] of USE_CASES.entries()) {
    const created = daysAgo(200 - index * 9);
    const useCase = await prisma.useCases.create({
      data: {
        name: u.name,
        description: u.description,
        classification: u.tactic,
        severity: u.severity,
        riskScore: u.riskScore,
        createdAt: created,
        ...by(engineer),
        useCaseCategories: categories.has(u.category) ? { connect: [{ id: categories.get(u.category)! }] } : undefined,
        techniques: { connect: knownTechniques(u.techniques).map((code) => ({ code })) }
      }
    });
    const detection = yaral(u);
    const rule = await prisma.rules.create({ data: { useCaseId: useCase.id, toolId: gso.id, detection, createdAt: created, ...by(engineer) } });
    ruleIds[u.key] = rule.id;
    for (const [code, state] of Object.entries(u.deploy) as [string, 'on' | 'pending' | 'off'][]) {
      await prisma.detailRules.create({
        data: {
          ruleId: rule.id,
          customerId: clientIds[code],
          detection: state === 'pending' ? null : detection,
          detectionDraft: state === 'pending' ? detection : null,
          isPendingDeployment: state === 'pending',
          jiraTicketKey: state === 'pending' ? `${code}-DE-${between(20, 60)}` : null,
          chronicleResourceName: state === 'pending' ? null : `projects/demo/locations/asia-southeast2/instances/demo-${code.toLowerCase()}/rules/ru_${sha256(u.rule + code).slice(0, 12)}`,
          chronicleLiveStatus: state === 'on',
          chronicleAlerting: state === 'on',
          chronicleArchive: false,
          createdAt: minutesAfter(created, 60 * 24 * 3),
          ...by(engineer)
        }
      });
    }
  }

  // Threat intel keywords and articles.
  console.log('[demo-seed] threat intel...');
  const keywordRows: { type: string; value: string; clients: string[] }[] = [
    { type: 'technology', value: 'Fortinet', clients: ['NSB'] },
    { type: 'technology', value: 'Palo Alto Networks', clients: ['GRT'] },
    { type: 'technology', value: 'Microsoft 365', clients: [] },
    { type: 'technology', value: 'CrowdStrike', clients: ['NSB'] },
    { type: 'technology', value: 'Nginx', clients: ['GRT'] },
    { type: 'technology', value: 'AWS', clients: ['GRT'] },
    { type: 'sector', value: 'Banking', clients: ['NSB'] },
    { type: 'sector', value: 'Retail', clients: ['GRT'] },
    { type: 'region', value: 'Indonesia', clients: [] },
    { type: 'region', value: 'Southeast Asia', clients: [] },
    { type: 'watch', value: 'ransomware', clients: [] },
    { type: 'watch', value: 'Lazarus', clients: ['NSB'] }
  ];
  for (const k of keywordRows) {
    await prisma.tiKeywords.create({ data: { type: k.type, value: k.value, customerIds: json(k.clients.map((c) => clientIds[c])), isActive: true, createdById: analyst } });
  }
  const articleIds: Record<string, string> = {};
  const iocIds: Record<string, { type: string; value: string }[]> = {};
  for (const a of ARTICLES) {
    const published = hoursAgo(a.daysAgo * 24 + between(1, 10));
    const link = `https://intel.demc-demo.example/articles/${a.slug}`;
    const article = await prisma.tiArticles.create({
      data: {
        link,
        linkHash: sha256(link),
        title: a.title,
        source: a.source,
        summary: a.summary,
        content: `${a.summary}\n\n${a.analysis.whatHappened}\n\n(Sample article for the AgenticSOC demo environment.)`,
        origin: 'feed',
        publishedAt: published,
        matchedKeywords: json(a.keywords),
        matchedCustomerIds: json(a.clients.map((c) => clientIds[c])),
        analysisStatus: 'done',
        priority: a.priority,
        analysis: json({
          summary: { whatHappened: a.analysis.whatHappened, whoIsAtRisk: a.analysis.whoIsAtRisk, whatToCheck: a.analysis.whatToCheck, priority: a.priority, priorityReason: a.analysis.priorityReason },
          techniques: a.analysis.techniques.map(([id, name]) => ({ id, name })),
          tools: a.analysis.tools,
          products: a.analysis.products.map(([vendor, product, versions]) => ({ vendor, product, versions })),
          cves: a.analysis.cves
        }),
        analysisStart: minutesAfter(published, 20),
        analyzedAt: minutesAfter(published, 21),
        createdAt: minutesAfter(published, 15)
      }
    });
    articleIds[a.slug] = article.id;
    iocIds[a.slug] = [];
    for (const [type, value, note] of a.iocs) {
      await prisma.tiIocs.create({ data: { articleId: article.id, type, value, note: note ?? null, source: 'ai', createdAt: minutesAfter(published, 21) } });
      iocIds[a.slug].push({ type, value });
    }
  }

  // Threat hunts with results.
  console.log('[demo-seed] hunts...');
  const hunt = async (input: {
    article?: string;
    type: 'ioc' | 'hypothesis';
    title: string;
    hypothesis?: string;
    client: string | null;
    status: string;
    query: string;
    notes: string;
    created: Date;
    logs: { client: string; result: 'no_hits' | 'hits' | 'inconclusive'; hits: number | null; notes: string; hoursAgo: number; source?: string; sample?: IDemoEvent[] }[];
  }): Promise<void> => {
    const row = await prisma.tiHunts.create({
      data: {
        type: input.type,
        title: input.title,
        hypothesis: input.hypothesis ?? null,
        customerId: input.client ? clientIds[input.client] : null,
        status: input.status,
        secopsQuery: input.query,
        queryNotes: input.notes,
        queryStatus: 'done',
        articleId: input.article ? articleIds[input.article] : null,
        createdAt: input.created,
        createdById: analyst
      }
    });
    for (const log of input.logs) {
      await prisma.tiHuntLogs.create({
        data: {
          huntId: row.id,
          customerId: clientIds[log.client],
          platform: 'secops',
          result: log.result,
          hitCount: log.hits,
          timeRange: 'Last 14 days',
          notes: log.notes,
          ranAt: hoursAgo(log.hoursAgo),
          source: log.source ?? 'manual',
          status: 'done',
          query: input.query,
          sample: log.sample ? json(huntSample(log.sample)) : null,
          createdById: analyst
        }
      });
    }
  };
  await hunt({
    article: 'fortios-sslvpn-ransomware-sea-banks', type: 'ioc', title: 'FortiOS SSL-VPN exploitation IOCs', client: 'NSB', status: 'closed', created: hoursAgo(20),
    query: 'principal.ip = "203.0.113.45" or target.ip = "198.51.100.77" or network.dns.questions.name = "update-fortinet-cdn.example"',
    notes: 'Searches firewall, proxy and DNS logs for the article IOCs.',
    logs: [{ client: 'NSB', result: 'no_hits', hits: 0, notes: 'No traffic to or from the IOCs in 14 days. FortiOS confirmed on 7.4.3 (patched).', hoursAgo: 18, source: 'secops_mcp' }]
  });
  await hunt({
    article: 'panos-globalprotect-exploited', type: 'ioc', title: 'PAN-OS CVE-2024-3400 exploitation', client: 'GRT', status: 'ready', created: hoursAgo(60),
    query: 'metadata.log_type = "PAN_FIREWALL" and (principal.ip = "203.0.113.150" or target.ip = "192.0.2.88")',
    notes: 'Firewall logs are missing for the last 9 hours: rerun after ingestion is restored.',
    logs: [
      {
        client: 'GRT', result: 'hits', hits: 3, notes: '3 connections from 203.0.113.150 to the GlobalProtect portal 52 hours ago, all denied. No traffic to 192.0.2.88.', hoursAgo: 40, source: 'secops_mcp',
        sample: [0, 4, 9].map((m) => ({
          time: minutesAfter(hoursAgo(52), m), eventType: 'NETWORK_CONNECTION', logType: 'PAN_FIREWALL', product: 'Palo Alto Networks PAN-OS',
          principal: { ip: '203.0.113.150', port: 51_000 + m }, target: { ip: '172.16.0.1', port: 443, hostname: 'GRT-PA-HQ-01' },
          action: 'BLOCK', detail: 'GlobalProtect portal: POST /ssl-vpn/hipreport.esp denied by threat prevention (CVE-2024-3400 signature)'
        }))
      },
      { client: 'GRT', result: 'inconclusive', hits: null, notes: 'Firewall log source down since 9 hours ago: the last hours could not be checked.', hoursAgo: 2 }
    ]
  });
  await hunt({
    article: 'phishing-kit-indonesian-ecommerce', type: 'ioc', title: 'Garuda Retail brand phishing domains', client: 'GRT', status: 'ready', created: hoursAgo(44),
    query: 'network.dns.questions.name = /garudaretail|garuda-retail-promo/ nocase or target.hostname = /checkout-garudaretail/ nocase',
    notes: 'DNS and proxy logs for lookups of the phishing domains.',
    logs: [
      {
        client: 'GRT', result: 'hits', hits: 12, notes: '12 lookups of checkout-garudaretail.example from 4 back-office PCs (staff searching for the online shop). Users warned; domains blocked.', hoursAgo: 30, source: 'secops_mcp',
        sample: [
          ['GRT-BO-0231', '10.60.4.31', 'r.wijaya', 70],
          ['GRT-BO-0102', '10.60.1.102', 'm.hasan', 66],
          ['GRT-BO-0231', '10.60.4.31', 'r.wijaya', 61],
          ['GRT-BO-0417', '10.60.7.17', 's.putri', 48],
          ['GRT-BO-0088', '10.60.0.88', 'd.saputra', 39]
        ].map(([host, ip, user, h]) => ({
          time: hoursAgo(h as number), eventType: 'NETWORK_DNS', logType: 'WINDOWS_SYSMON', product: 'Microsoft Sysmon',
          principal: { hostname: host as string, ip: ip as string, user: user as string }, target: { hostname: 'checkout-garudaretail.example', ip: '198.51.100.23' },
          action: 'ALLOW', detail: 'DNS query checkout-garudaretail.example -> 198.51.100.23 (Sysmon event 22, chrome.exe)'
        }))
      }
    ]
  });
  await hunt({
    type: 'hypothesis', title: 'MFA fatigue against privileged accounts', client: null, status: 'ready', created: daysAgo(4),
    hypothesis: 'If attackers hold a valid password for an admin, we expect bursts of denied MFA pushes followed by an approval from a new location.',
    query: 'metadata.log_type = "AZURE_AD" and security_result.description = /MFA/ nocase and target.user.email_addresses = /admin/ nocase',
    notes: 'Run per client over 14 days; look for more than 5 denials in 15 minutes.',
    logs: [
      { client: 'NSB', result: 'no_hits', hits: 0, notes: 'No bursts.', hoursAgo: 90 },
      { client: 'GRT', result: 'inconclusive', hits: 2, notes: 'Two bursts on 2 admin accounts, but Entra ID logs had a 5 hour gap 3 days ago.', hoursAgo: 88 }
    ]
  });
  await hunt({
    article: 'm365-aitm-mfa-bypass', type: 'ioc', title: 'AiTM proxy sign-ins', client: null, status: 'draft', created: daysAgo(5),
    query: 'metadata.log_type = "AZURE_AD" and principal.ip = /^203\\.0\\.113\\.20[12]$/',
    notes: 'Sign-ins from the replay IPs.',
    logs: []
  });

  // Threat model (Cyber Threat Profile) for Garuda Retail: version 1 of the
  // demo sample, with its attack map, so it can be refined live (rev 3 diagram).
  console.log('[demo-seed] threat profile...');
  const grtLogTypes = CLIENTS[1].assets.map((a) => a.logType);
  const grtClient = { id: clientIds.GRT, name: 'Garuda Retail', logTypes: [...new Set(grtLogTypes)].sort() };
  const sampleDiagram = fs.readFileSync(path.join(process.cwd(), 'public/samples/threat-model', DIAGRAM_V1));
  const profile = await buildDemoProfile(PROFILE_V1, {
    company: 'Garuda Retail',
    client: grtClient,
    attackMap: ATTACK_MAP_V1,
    author: 'Andi Pratama (demo)',
    files: [DIAGRAM_V1],
    notes: demoPresets(clientIds.GRT)[0].notes,
    date: daysAgo(3)
  });
  const model = await prisma.tiThreatModels.create({
    data: {
      company: 'Garuda Retail',
      website: 'https://garudaretail.example',
      sector: 'Retail and e-commerce',
      countries: 'Indonesia',
      notes: demoPresets(clientIds.GRT)[0].notes,
      searchWeb: false,
      compareLogs: true,
      customerId: clientIds.GRT,
      files: json([{ name: DIAGRAM_V1, type: 'image/png', size: sampleDiagram.length, data: sampleDiagram.toString('base64') }]),
      demoPreset: DEMO_PRESET_KEY,
      status: 'done',
      result: json(profile),
      startedAt: daysAgo(3),
      finishedAt: minutesAfter(daysAgo(3), 4),
      createdAt: daysAgo(3),
      createdById: analyst
    }
  });

  // Rule drafts.
  await prisma.ruleDrafts.create({
    data: {
      name: 'Checkout JavaScript file changed',
      description: 'A JavaScript file under the storefront checkout folder is created or modified outside a deployment window.',
      techniques: json(['T1059.007', 'T1505.003']),
      toolId: gso.id,
      severity: 'high',
      detection: `rule demc_checkout_js_changed {
  meta:
    author = "AgenticSOC demo"
    description = "Checkout JavaScript changed outside a deployment"
    severity = "HIGH"

  events:
    $e.metadata.event_type = /FILE_CREATION|FILE_MODIFICATION/
    $e.target.file.full_path = /\\/var\\/www\\/shop\\/checkout\\/.*\\.js$/
    not $e.principal.user.userid = "deploy"

  outcome:
    $risk_score = 80

  condition:
    $e
}
`,
      notes: json({ howItWorks: 'Watches file writes in the checkout folder by any user other than the deploy account.', logSources: ['LINUX (auditd file watch)'], falsePositives: 'Manual hotfixes by developers.', tuning: 'Exclude the CI/CD runner account.', testing: 'Touch a .js file in the checkout folder as a normal user.' }),
      status: 'draft',
      aiStatus: 'done',
      source: 'threat-model',
      threatModelId: model.id,
      customerId: clientIds.GRT,
      createdAt: daysAgo(2),
      createdById: engineer
    }
  });
  await prisma.ruleDrafts.create({
    data: {
      name: 'Mass file rename by one process',
      description: 'One process renames more than 200 files in 5 minutes (ransomware encryption).',
      techniques: json(['T1486']),
      toolId: gso.id,
      severity: 'critical',
      detection: `rule demc_mass_file_rename {
  meta:
    author = "AgenticSOC demo"
    severity = "CRITICAL"

  events:
    $e.metadata.event_type = "FILE_MOVE"
    $e.principal.process.pid = $pid
    $e.principal.hostname = $host

  match:
    $host, $pid over 5m

  outcome:
    $risk_score = 95

  condition:
    #e > 200
}
`,
      notes: json({ howItWorks: 'Counts file renames per process per host.', logSources: ['WINDOWS_SYSMON', 'MICROSOFT_DEFENDER_ENDPOINT'], falsePositives: 'Backup and sync software.', tuning: 'Exclude backup agents by path.', testing: 'Rename 250 test files with a script.' }),
      status: 'approved',
      aiStatus: 'done',
      verify: json({ isValid: true, diagnostics: [], customerName: 'Garuda Retail', at: daysAgo(1).toISOString() }),
      source: 'coverage',
      customerId: clientIds.GRT,
      createdAt: daysAgo(6),
      createdById: engineer
    }
  });

  // Detection Validation: one finished run for Nusantara Bank.
  console.log('[demo-seed] detection validation run...');
  const expectedFor = async (customerId: string, code: string) =>
    (
      await prisma.detailRules.findMany({
        select: { id: true, detection: true, rule: { select: { detection: true, useCase: { select: { name: true } } } } },
        where: { customerId, deletedAt: null, rule: { useCase: { techniques: { some: { code: { in: [code, code.split('.')[0]] } } } } } }
      })
    ).map((row) => ({
      detailRuleId: row.id,
      useCaseName: row.rule.useCase.name,
      ruleName: /\brule\s+([A-Za-z_]\w*)\s*\{/.exec(row.detection || row.rule.detection || '')?.[1] ?? null,
      chronicleRuleId: null,
      live: true,
      alerting: true
    }));
  const runAt = daysAgo(2);
  const basTests = [
    {
      techniqueCode: 'T1059.001', techniqueName: 'Command and Scripting Interpreter: PowerShell', tactic: 'execution',
      atomicName: 'Obfuscation Tests', executor: 'powershell', minutes: 0, result: 'validated', latency: 210,
      command: "powershell.exe -EncodedCommand VwByAGkAdABlAC0ASABvAHMAdAAgACIASABlAGwAbABvACIA", cleanup: null
    },
    {
      techniqueCode: 'T1003.001', techniqueName: 'OS Credential Dumping: LSASS Memory', tactic: 'credential-access',
      atomicName: 'Dump LSASS.exe Memory using comsvcs.dll', executor: 'powershell', minutes: 6, result: 'validated', latency: 95,
      command: 'C:\\Windows\\System32\\rundll32.exe C:\\windows\\System32\\comsvcs.dll, MiniDump (Get-Process lsass).id $env:TEMP\\lsass-comsvcs.dmp full',
      cleanup: 'Remove-Item $env:TEMP\\lsass-comsvcs.dmp -ErrorAction Ignore'
    },
    {
      techniqueCode: 'T1053.005', techniqueName: 'Scheduled Task/Job: Scheduled Task', tactic: 'persistence',
      atomicName: 'Scheduled Task Startup Script', executor: 'command_prompt', minutes: 12, result: 'missed', latency: null,
      command: 'schtasks /create /tn "T1053_005_OnLogon" /sc onlogon /tr "cmd.exe /c calc.exe"',
      cleanup: 'schtasks /delete /tn "T1053_005_OnLogon" /f >nul 2>&1'
    },
    {
      techniqueCode: 'T1087.001', techniqueName: 'Account Discovery: Local Account', tactic: 'discovery',
      atomicName: 'Enumerate all accounts on Windows (Local)', executor: 'command_prompt', minutes: 18, result: 'gap', latency: null,
      command: 'net user\nget-localuser\nget-localgroupmember -group Users\ncmdkey.exe /list',
      cleanup: null
    }
  ];
  await prisma.basRuns.create({
    data: {
      name: 'Monthly endpoint validation (sample)',
      customerId: clientIds.NSB,
      hostName: 'NSB-LAB-WIN01',
      platform: 'windows',
      status: 'completed',
      windowMinutes: 30,
      notes: 'Lab workstation joined to the test OU. SOC team informed before the run.',
      verifiedAt: hoursAgo(46),
      verifyMessage: 'Checked 7 SecOps alert(s) for 4 test(s): 2 validated, 1 missed, 1 gap.',
      createdAt: daysAgo(2),
      createdById: analyst,
      tests: {
        create: await Promise.all(
          basTests.map(async (test, index) => {
            const executedAt = new Date(runAt.getTime() + test.minutes * 60_000);
            const expected = await expectedFor(clientIds.NSB, test.techniqueCode);
            const rule = expected[0];
            return {
              sortOrder: index,
              techniqueCode: test.techniqueCode,
              techniqueName: test.techniqueName,
              tactic: test.tactic,
              atomicGuid: `00000000-0000-4000-8000-00000000000${index + 1}`,
              atomicName: test.atomicName,
              description: 'Sample Atomic Red Team test (demo data).',
              executor: test.executor,
              elevationRequired: test.techniqueCode === 'T1003.001',
              command: test.command,
              cleanupCommand: test.cleanup,
              prereqs: json([]),
              warnings: json(test.techniqueCode === 'T1003.001' ? ['Needs administrator / root rights.', 'Touches credentials: run it only on a lab host with test accounts.'] : []),
              expectedRules: json(expected),
              status: 'executed',
              executedAt,
              result: test.result,
              resultSource: 'auto',
              matchedAlerts: json(
                test.result === 'validated' && rule
                  ? [{ id: `de_demo_${index}`, title: rule.ruleName ?? rule.useCaseName, time: new Date(executedAt.getTime() + (test.latency ?? 0) * 1000).toISOString(), severity: 'HIGH', kind: 'rule', hostConfirmed: true }]
                  : []
              ),
              latencySec: test.latency,
              verifiedAt: hoursAgo(46)
            };
          })
        )
      }
    }
  });

  // A second validation run, for Garuda Retail (feeds the threat model's
  // inside-out evidence).
  {
    const grtRunAt = daysAgo(6);
    const grtTests = [
      ['T1505.003', 'Server Software Component: Web Shell', 'persistence', 'Web Shell Written to Disk', 'command_prompt', 'validated', 95],
      ['T1490', 'Inhibit System Recovery', 'impact', 'Windows - Delete Volume Shadow Copies', 'command_prompt', 'validated', 140],
      ['T1003.001', 'OS Credential Dumping: LSASS Memory', 'credential-access', 'Dump LSASS.exe Memory using comsvcs.dll', 'powershell', 'missed', null],
      ['T1219', 'Remote Access Software', 'command-and-control', 'AnyDesk Files Detected Test on Windows', 'powershell', 'gap', null]
    ] as const;
    await prisma.basRuns.create({
      data: {
        name: 'Back-office endpoint validation (sample)',
        customerId: clientIds.GRT,
        hostName: 'GRT-LAB-BO01',
        platform: 'windows',
        status: 'completed',
        windowMinutes: 30,
        notes: 'Spare back-office PC in the Bandung test OU. SOC team informed before the run.',
        verifiedAt: daysAgo(6),
        verifyMessage: 'Checked SecOps alerts for 4 test(s): 2 validated, 1 missed, 1 gap.',
        createdAt: daysAgo(7),
        createdById: analyst,
        tests: {
          create: grtTests.map(([code, name, tactic, atomic, executor, result, latency], index) => ({
            sortOrder: index,
            techniqueCode: code,
            techniqueName: name,
            tactic,
            atomicGuid: `00000000-0000-4000-8000-0000000001${index + 1}0`,
            atomicName: atomic,
            description: 'Sample Atomic Red Team test (demo data).',
            executor,
            elevationRequired: code === 'T1003.001',
            command: 'echo sample test (demo data)',
            status: 'executed',
            executedAt: new Date(grtRunAt.getTime() + index * 5 * 60_000),
            result,
            resultSource: 'auto',
            latencySec: latency,
            verifiedAt: daysAgo(6)
          }))
        }
      }
    });
  }

  // SOC Metrics > Rule health: rule catalog (custom + curated) and detections
  // per rule and WIB day, as the read-only SecOps sync would store them.
  console.log('[demo-seed] rule health...');
  {
    const categoryNames = new Map((await prisma.useCaseCategories.findMany()).map((c) => [c.identifier, c.name]));
    const wib = (d: number): string => new Date(NOW - d * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10);
    const title = (v: string): string => v.charAt(0).toUpperCase() + v.slice(1);
    const tacticName = (v: string): string => v.split('-').map(title).join(' ').replace(' And ', ' and ');
    const SEV_RISK: Record<string, number> = { Critical: 90, High: 70, Medium: 50, Low: 25 };
    // [name, severity, tactic, log type, detections per day (0 = silent)]
    const CURATED: { set: string; clients: string[]; alerting: boolean; rules: [string, string, string, string, number][] }[] = [
      { set: 'Windows Threats', clients: ['NSB', 'GRT'], alerting: true, rules: [
        ['Suspicious Encoded PowerShell Command', 'High', 'Execution', 'WINDOWS_SYSMON', 14],
        ['Rundll32 Spawning Network Connection', 'Medium', 'Defense Evasion', 'WINDOWS_SYSMON', 22],
        ['Certutil Used to Download File', 'Medium', 'Command and Control', 'WINDOWS_SYSMON', 3],
        ['Mimikatz Command Line Arguments', 'Critical', 'Credential Access', 'WINDOWS_SYSMON', 0],
        ['Windows Event Log Cleared', 'High', 'Defense Evasion', 'WINDOWS_AD', 0.4]
      ] },
      { set: 'Cloud Threats: Microsoft Entra ID', clients: ['NSB', 'GRT'], alerting: true, rules: [
        ['Sign-in From Anonymizing Proxy', 'Medium', 'Initial Access', 'AZURE_AD', 9],
        ['MFA Method Removed for Privileged User', 'High', 'Persistence', 'AZURE_AD', 0.6],
        ['New Federated Domain Added', 'Critical', 'Persistence', 'AZURE_AD', 0]
      ] },
      { set: 'Microsoft 365 Threats', clients: ['NSB', 'GRT'], alerting: false, rules: [
        ['Inbox Rule Forwarding to External Address', 'High', 'Collection', 'OFFICE_365', 2],
        ['Mass File Download From SharePoint', 'Medium', 'Exfiltration', 'OFFICE_365', 5],
        ['Consent Granted to Risky OAuth App', 'High', 'Persistence', 'OFFICE_365', 0.3]
      ] },
      { set: 'Applied Threat Intelligence: Active Breach Priority', clients: ['NSB', 'GRT'], alerting: true, rules: [
        ['Network Connection to Active Breach IOC', 'High', 'Command and Control', 'FORTINET_FIREWALL', 4],
        ['DNS Query for Active Breach Domain', 'High', 'Command and Control', 'INFOBLOX_DNS', 2.5]
      ] },
      { set: 'Applied Threat Intelligence: Fusion Feed', clients: ['NSB', 'GRT'], alerting: false, rules: [
        ['Inbound Traffic From Known Scanner', 'Low', 'Reconnaissance', 'FORTINET_FIREWALL', 95],
        ['Outbound Connection to Low-Reputation IP', 'Low', 'Command and Control', 'ZSCALER_WEBPROXY', 41]
      ] },
      { set: 'Linux Threats', clients: ['NSB'], alerting: true, rules: [
        ['Reverse Shell via Bash', 'Critical', 'Execution', 'LINUX', 0],
        ['Crontab Modified by Non-Root User', 'Medium', 'Persistence', 'LINUX', 1.2],
        ['SSH Authorized Keys Modified', 'High', 'Persistence', 'LINUX', 0.2]
      ] },
      { set: 'Cloud Threats: AWS', clients: ['GRT'], alerting: true, rules: [
        ['Root Account Console Login', 'Critical', 'Privilege Escalation', 'AWS_CLOUDTRAIL', 0],
        ['S3 Bucket Policy Made Public', 'High', 'Exfiltration', 'AWS_CLOUDTRAIL', 0.3],
        ['GuardDuty Disabled', 'High', 'Defense Evasion', 'AWS_CLOUDTRAIL', 0],
        ['Unusual EC2 Instance Launch Volume', 'Medium', 'Impact', 'AWS_CLOUDTRAIL', 1.5]
      ] },
      { set: 'Web Server Threats', clients: ['GRT'], alerting: true, rules: [
        ['Web Shell Request Pattern', 'Critical', 'Persistence', 'NGINX', 0.5],
        ['SQL Injection Attempt Against Storefront', 'Medium', 'Initial Access', 'NGINX', 33]
      ] }
    ];
    // Custom rules: how noisy each demo rule is (detections per day).
    const CUSTOM_RATE: Record<string, number> = {
      bruteforce: 18, travel: 6, mfa: 11, powershell: 9, lsass: 0.2, shadow: 0, newadmin: 0.7, schtask: 4,
      c2: 1.5, exfil: 0.8, webshell: 0, forward: 1.1, cloudtrail: 0, dga: 7, phishclick: 3, kerberoast: 0.4
    };
    for (const client of CLIENTS) {
      const customerId = clientIds[client.code];
      const catalog: { ruleId: string; kind: string; name: string; ruleSet: string; logTypes: string; severity: string; riskScore: number | null; tactics: string; active: boolean; alerting: boolean; rate: number }[] = [];
      for (const u of USE_CASES) {
        const state = u.deploy[client.code as 'NSB' | 'GRT'];
        if (!state || state === 'pending') continue;
        catalog.push({
          ruleId: `ru_${sha256(u.rule + client.code).slice(0, 12)}`,
          kind: 'custom',
          name: u.rule,
          ruleSet: categoryNames.get(u.category) ?? '',
          logTypes: u.logSource,
          severity: title(u.severity),
          riskScore: u.riskScore,
          tactics: tacticName(u.tactic),
          active: state === 'on',
          alerting: state === 'on',
          rate: (CUSTOM_RATE[u.key] ?? 1) * (client.code === 'GRT' ? 1.3 : 1)
        });
      }
      for (const set of CURATED.filter((c) => c.clients.includes(client.code))) {
        for (const [name, severity, tactic, logType, rate] of set.rules) {
          catalog.push({
            ruleId: `ur_${sha256(name).slice(0, 16)}`,
            kind: 'curated',
            name,
            ruleSet: set.set,
            logTypes: logType,
            severity,
            riskScore: SEV_RISK[severity] ?? null,
            tactics: tactic,
            active: true,
            alerting: set.alerting,
            rate
          });
        }
      }
      await prisma.socRuleCatalog.createMany({ data: catalog.map(({ rate: _rate, ...r }) => ({ customerId, ...r })) });
      const rows = [];
      for (const r of catalog) {
        if (!r.active || !r.rate) continue;
        for (let d = 0; d < 60; d++) {
          // Bursty: most days near the rate, some quiet, the odd spike.
          const spike = rand() < 0.05 ? 3 + rand() * 4 : 1;
          const n = Math.round(r.rate * (0.4 + rand() * 1.2) * spike - (r.rate < 1 ? rand() * 0.6 : 0));
          if (n <= 0) continue;
          rows.push({
            customerId,
            ruleId: r.ruleId,
            day: wib(d),
            ruleName: r.name,
            ruleSet: r.kind === 'curated' ? r.ruleSet : '',
            severity: r.severity,
            riskScore: r.riskScore,
            logTypes: r.logTypes,
            detections: n,
            alerts: r.alerting ? Math.max(1, Math.round(n * (r.kind === 'custom' ? 0.6 : 0.35))) : 0
          });
        }
      }
      await prisma.socRuleDetections.createMany({ data: rows });
    }
  }

  // SOC Metrics incidents (60 days) and ticket records.
  console.log('[demo-seed] SOC incidents and tickets...');
  await prisma.socMetricSettings.create({
    data: {
      id: 'default',
      targets: json(DEFAULT_TARGETS),
      jiraEnabled: false,
      secopsEnabled: false,
      ticketEnabled: false,
      ingestionEnabled: true,
      rulesEnabled: true,
      syncMinutes: 60,
      syncStatus: json({
        ingestion: { at: new Date(NOW - 20 * 60_000).toISOString(), ok: true, message: 'Demo data: log type-day rows of 2 client(s).', count: 2 },
        rules: { at: new Date(NOW - 20 * 60_000).toISOString(), ok: true, message: 'Demo data: rule catalog and detections per rule and day of 2 client(s).', count: 2 }
      })
    }
  });
  const analysts = ['Andi Pratama', 'Siti Rahmawati', 'Budi Santoso', 'Dewi Lestari', 'Rizky Hidayat'];
  const tickets: { code: string; key: string; title: string; created: Date; closed: boolean; status: string; assignee: string; ttd: number; ttr: number }[] = [];
  for (const client of CLIENTS) {
    const slow = client.code === 'GRT';
    const deployed = USE_CASES.filter((u) => u.deploy[client.code as 'NSB' | 'GRT'] === 'on');
    const count = slow ? 46 : 32;
    for (let i = 0; i < count; i++) {
      const u = pick(deployed);
      const priority = u.severity === 'critical' ? pick(['P1', 'P1', 'P2']) : u.severity === 'high' ? pick(['P2', 'P2', 'P3']) : pick(['P3', 'P4']);
      const day = Math.floor(rand() * 60);
      const detected = hoursAgo(day * 24 + between(1, 23));
      const target = DEFAULT_TARGETS[priority as 'P1'];
      const factor = slow ? 0.6 + rand() * 1.4 : 0.3 + rand() * 0.8; // GRT breaches more often
      const firstEvent = minutesAfter(detected, -between(2, 25));
      const ack = minutesAfter(detected, Math.max(1, Math.round(target.acknowledge * factor)));
      const notify = minutesAfter(detected, Math.round(target.notify * factor));
      const open = day < 2 && rand() < 0.6;
      const remediate = open ? null : minutesAfter(detected, Math.round(target.remediate * factor));
      const verdict = open ? null : pick(['true_positive', 'false_positive', 'false_positive', 'benign', 'true_positive']);
      const key = `${client.code}-${1000 + i}`;
      const title = `[${client.code}] ${u.name}`;
      // Jira SLA fields as Jira measures them (goal = the default targets).
      const closedAt = remediate ? minutesAfter(remediate, between(5, 120)) : null;
      const slaOf = (end: Date | null, goal: number) => {
        const elapsed = Math.round(((end ?? new Date(NOW)).getTime() - detected.getTime()) / 60_000);
        return { breached: elapsed > goal, done: !!end, elapsedMins: elapsed, goalMins: goal };
      };
      const jiraSla = {
        acknowledge: slaOf(ack, target.acknowledge),
        notify: slaOf(notify, target.notify),
        remediate: slaOf(remediate, target.remediate),
        close: slaOf(closedAt, target.close)
      };
      await prisma.socIncidents.create({
        data: {
          source: 'jira',
          externalId: key,
          caseId: String(48_000 + (client.code === 'NSB' ? 0 : 500) + i),
          customerId: clientIds[client.code],
          clientLabel: client.name,
          title,
          priority,
          status: open ? pick(['Open', 'In Progress', 'Waiting for customer']) : 'Closed',
          isClosed: !open,
          verdict,
          useCase: u.name,
          ruleName: u.rule,
          logSource: u.logSource,
          tactic: u.tactic,
          assignee: pick(analysts),
          firstEventAt: firstEvent,
          detectedAt: detected,
          acknowledgedAt: ack,
          notifiedAt: notify,
          containedAt: remediate ? minutesAfter(detected, Math.round(target.remediate * factor * 0.5)) : null,
          remediatedAt: remediate,
          closedAt,
          jiraSla: json(jiraSla),
          createdAt: detected
        }
      });
      if (day < 20) tickets.push({ code: client.code, key, title, created: detected, closed: !open, status: open ? 'In Progress' : 'Closed', assignee: pick(analysts), ttd: Math.round((detected.getTime() - firstEvent.getTime()) / 60_000), ttr: Math.round((ack.getTime() - detected.getTime()) / 60_000) });
    }
  }
  const fmtMinutes = (m: number): string => `${Math.floor(m / 60)}h ${m % 60}m`;
  for (const [i, t] of tickets.slice(0, 24).entries()) {
    await prisma.ticketRecords.create({
      data: {
        soarCaseId: String(48_000 + i),
        soarCaseName: t.title,
        soarTags: t.code,
        soarEnvironment: t.code === 'NSB' ? 'Nusantara Bank' : 'Garuda Retail',
        soarAssignee: t.assignee,
        soarCreatedAt: t.created,
        jiraTicketKey: t.key,
        jiraSummary: t.title,
        jiraCaseId: String(48_000 + i),
        jiraStatus: t.status,
        jiraAssignee: t.assignee,
        jiraTTD: fmtMinutes(t.ttd),
        jiraTTR: fmtMinutes(t.ttr),
        jiraFirstEvent: minutesAfter(t.created, -t.ttd),
        jiraFirstAlert: t.created,
        jiraCreatedAt: minutesAfter(t.created, 2),
        isSync: true,
        isSyncCompletely: t.closed,
        emailSent: true,
        emailSentAt: minutesAfter(t.created, 10),
        isClosed: t.closed,
        createdAt: t.created
      }
    });
  }

  // Log Health: a finished 30-day analysis per client, built from synthetic
  // aggregates by the same code the real (read-only SecOps) analysis uses.
  console.log('[demo-seed] Log Health...');
  // Typical event mix per log type: [event_type, product_event_type, share].
  const MIX: Record<string, [string, string, number][]> = {
    WINDOWS_AD: [['USER_LOGIN', '4624', 0.34], ['STATUS_UPDATE', '4662', 0.22], ['NETWORK_CONNECTION', '5156', 0.18], ['USER_LOGIN', '4625', 0.02], ['USER_UNCATEGORIZED', '4768', 0.12], ['GROUP_MODIFICATION', '4728', 0.002], ['GENERIC_EVENT', '5158', 0.118]],
    WINDOWS_SYSMON: [['PROCESS_LAUNCH', '1', 0.16], ['NETWORK_CONNECTION', '3', 0.31], ['PROCESS_MODULE_LOAD', '7', 0.36], ['REGISTRY_MODIFICATION', '13', 0.1], ['FILE_CREATION', '11', 0.07]],
    FORTINET_FIREWALL: [['NETWORK_CONNECTION', 'traffic:forward:accept', 0.71], ['NETWORK_CONNECTION', 'traffic:forward:deny', 0.12], ['NETWORK_CONNECTION', 'traffic:local:accept', 0.13], ['SCAN_HOST', 'utm:ips', 0.01], ['STATUS_UPDATE', 'event:system', 0.03]],
    PAN_FIREWALL: [['NETWORK_CONNECTION', 'TRAFFIC:end', 0.68], ['NETWORK_CONNECTION', 'TRAFFIC:deny', 0.14], ['NETWORK_CONNECTION', 'TRAFFIC:start', 0.12], ['SCAN_HOST', 'THREAT:vulnerability', 0.01], ['STATUS_UPDATE', 'SYSTEM:general', 0.05]],
    OFFICE_365: [['USER_RESOURCE_ACCESS', 'FileAccessed', 0.44], ['USER_LOGIN', 'UserLoggedIn', 0.18], ['EMAIL_TRANSACTION', 'Send', 0.2], ['USER_RESOURCE_UPDATE_CONTENT', 'FileModified', 0.15], ['USER_CHANGE_PERMISSIONS', 'Add member to role.', 0.03]],
    AZURE_AD: [['USER_LOGIN', 'Sign-in activity', 0.82], ['USER_CHANGE_PERMISSIONS', 'Add member to role', 0.03], ['USER_UNCATEGORIZED', 'Update user', 0.15]],
    CS_EDR: [['PROCESS_LAUNCH', 'ProcessRollup2', 0.38], ['NETWORK_CONNECTION', 'NetworkConnectIP4', 0.4], ['FILE_CREATION', 'NewExecutableWritten', 0.06], ['STATUS_HEARTBEAT', 'SensorHeartbeat', 0.16]],
    MICROSOFT_DEFENDER_ENDPOINT: [['PROCESS_LAUNCH', 'ProcessCreated', 0.35], ['NETWORK_CONNECTION', 'ConnectionSuccess', 0.45], ['FILE_CREATION', 'FileCreated', 0.12], ['SCAN_FILE', 'AntivirusDetection', 0.08]],
    LINUX: [['PROCESS_LAUNCH', 'EXECVE', 0.3], ['USER_LOGIN', 'USER_LOGIN', 0.05], ['STATUS_UPDATE', 'CRED_REFR', 0.25], ['GENERIC_EVENT', 'PROCTITLE', 0.4]],
    ZSCALER_WEBPROXY: [['NETWORK_HTTP', 'Allowed', 0.93], ['NETWORK_HTTP', 'Blocked', 0.07]],
    INFOBLOX_DNS: [['NETWORK_DNS', 'query', 0.98], ['NETWORK_DNS', 'NXDOMAIN', 0.02]],
    NGINX: [['NETWORK_HTTP', '200', 0.86], ['NETWORK_HTTP', '404', 0.1], ['NETWORK_HTTP', '500', 0.04]],
    AWS_CLOUDTRAIL: [['USER_RESOURCE_ACCESS', 'DescribeInstances', 0.52], ['USER_RESOURCE_ACCESS', 'GetObject', 0.3], ['USER_LOGIN', 'ConsoleLogin', 0.01], ['USER_RESOURCE_UPDATE_PERMISSIONS', 'AttachRolePolicy', 0.002], ['STATUS_UPDATE', 'AssumeRole', 0.168]],
    WINDOWS_DEFENDER_AV: [['SCAN_FILE', '1116', 0.05], ['STATUS_UPDATE', '1150', 0.95]]
  };
  // Events per day and bytes per event per log type.
  const SIZE: Record<string, [number, number]> = {
    WINDOWS_AD: [1_400_000, 1100], WINDOWS_SYSMON: [5_200_000, 900], FORTINET_FIREWALL: [9_500_000, 650], PAN_FIREWALL: [6_100_000, 700],
    OFFICE_365: [420_000, 1800], AZURE_AD: [160_000, 2400], CS_EDR: [3_800_000, 1200], MICROSOFT_DEFENDER_ENDPOINT: [1_900_000, 1300],
    LINUX: [700_000, 450], ZSCALER_WEBPROXY: [4_300_000, 800], INFOBLOX_DNS: [7_800_000, 260], NGINX: [1_100_000, 380], AWS_CLOUDTRAIL: [520_000, 1500],
    WINDOWS_DEFENDER_AV: [90_000, 600]
  };
  // Where the demo shows a problem: [client, log type] -> what goes wrong.
  const PROBLEM: Record<string, { drop?: boolean; silentDays?: number; delay?: number; generic?: number; weak?: Record<string, number> }> = {
    'NSB:ZSCALER_WEBPROXY': { generic: 0.11, weak: { 'principal.user.userid': 48 } },
    'NSB:LINUX': { generic: 0.4, weak: { 'principal.hostname': 72 } },
    'NSB:AZURE_AD': { delay: 2700 },
    'GRT:PAN_FIREWALL': { weak: { 'principal.user.userid': 35 } },
    'GRT:LINUX': { drop: true },
    'GRT:AZURE_AD': { delay: 2100 },
    'GRT:NGINX': { silentDays: 2 }
  };
  const periodDays = 30;
  const dayKey = (i: number): string => new Date(NOW + 7 * 3_600_000 - i * 86_400_000).toISOString().slice(0, 10);
  for (const client of CLIENTS) {
    const customerId = clientIds[client.code];
    await prisma.logHealthSettings.create({
      data: { customerId, collector: 'bindplane', retentionDays: 365, maxDelayMinutes: 30, periodDays, protectedLogTypes: json(client.code === 'NSB' ? ['WINDOWS_AD', 'AZURE_AD'] : ['AZURE_AD']), lastUpdatedById: analyst }
    });
    const rules = await clientRules(customerId);
    const logTypes = [...new Set(client.assets.map((a) => a.logType))].filter((lt) => SIZE[lt]);
    const profiles: Record<string, IProfile> = {};
    for (const lt of logTypes) profiles[lt] = await profileFor(lt);
    const volume: StatsRow[] = [];
    const quality: StatsRow[] = [];
    const breakdown: StatsRow[] = [];
    const fieldTotals: Record<string, number> = {};
    const fieldCounts: Record<string, Record<string, number>> = {};
    const bytes: Record<string, { day: string; events: number; bytes: number }[]> = {};
    for (const lt of logTypes) {
      const [perDay, perEvent] = SIZE[lt];
      const problem = PROBLEM[`${client.code}:${lt}`] ?? {};
      const scale = client.code === 'GRT' ? 0.45 : 1;
      let total = 0;
      let last7 = 0;
      bytes[lt] = [];
      for (let i = periodDays - 1; i >= 0; i--) {
        let events = Math.round(perDay * scale * (0.85 + rand() * 0.3) * ([0, 6].includes(new Date(NOW - i * 86_400_000).getDay()) ? 0.55 : 1));
        if (problem.drop && i < 6) events = Math.round(events * 0.25);
        if (problem.silentDays && i < problem.silentDays) events = 0;
        volume.push({ log_type: lt, day: dayKey(i), events });
        bytes[lt].push({ day: dayKey(i), events, bytes: events * perEvent });
        total += events;
        if (i < 7) last7 += events;
      }
      const avgDelay = problem.delay ?? between(40, 420);
      quality.push({
        log_type: lt,
        events: total,
        last_event: Math.round((NOW - (problem.silentDays ? problem.silentDays * 86_400_000 + 3_600_000 : between(1, 9) * 60_000)) / 1000),
        avg_delay: avgDelay,
        max_delay: avgDelay * between(3, 8),
        late: Math.round(total * (problem.delay ? 0.31 : rand() * 0.004)),
        generic: Math.round(total * (problem.generic ?? rand() * 0.003))
      });
      for (const [eventType, productEvent, share] of MIX[lt] ?? []) {
        breakdown.push({ log_type: lt, event_type: eventType, product_event: productEvent, events: Math.round(total * share) });
      }
      fieldTotals[lt] = last7;
      for (const field of expectedFields(profiles[lt], rules)) {
        const rate = problem.weak?.[field.path] ?? (field.required ? 96 + rand() * 4 : 55 + rand() * 45);
        (fieldCounts[field.path] ??= {})[lt] = Math.round((last7 * Math.min(100, rate)) / 100);
      }
    }
    const createdAt = hoursAgo(5);
    const run = await prisma.logHealthRuns.create({
      data: { customerId, status: 'running', periodDays, createdById: analyst, createdAt }
    });
    const analysis = buildAnalysis({
      now: new Date(NOW),
      periodDays,
      maxDelayMinutes: 30,
      protectedLogTypes: client.code === 'NSB' ? ['WINDOWS_AD', 'AZURE_AD'] : ['AZURE_AD'],
      rules,
      profiles,
      volume,
      quality,
      fieldTotals,
      fieldCounts,
      breakdown,
      bytes
    });
    await saveAnalysis(run.id, customerId, analysis, true, []);
    // SOC Metrics > Log ingestion: the same days as SecOps ingestion metrics rows.
    for (const [lt, points] of Object.entries(bytes)) {
      const failedRate = PROBLEM[`${client.code}:${lt}`]?.generic ? 0.02 : rand() * 0.002;
      await prisma.socLogIngestion.createMany({
        data: points.map((p) => ({
          customerId,
          logType: lt,
          day: p.day,
          logs: BigInt(Math.round(p.events * 1.01)),
          events: BigInt(p.events),
          bytes: BigInt(Math.round(p.bytes ?? 0)),
          failed: BigInt(Math.round(p.events * failedRate)),
          drops: BigInt(lt === 'BINDPLANE_AGENT' ? Math.round(p.events * 0.001) : 0)
        }))
      });
    }
    await prisma.logHealthRuns.update({ where: { id: run.id }, data: { finishedAt: minutesAfter(createdAt, 4) } });
    // A few decisions already taken.
    const candidates = await prisma.logFilterRecs.findMany({ where: { runId: run.id, label: 'candidate' }, orderBy: { events: 'desc' }, take: 3 });
    if (candidates[0]) await prisma.logFilterRecs.update({ where: { id: candidates[0].id }, data: { status: 'accepted', decidedById: analyst, decidedAt: hoursAgo(2) } });
    if (candidates[2]) {
      await prisma.logFilterRecs.update({
        where: { id: candidates[2].id },
        data: { status: 'rejected', rejectReason: 'investigation', note: 'Kept for threat hunting.', decidedById: analyst, decidedAt: hoursAgo(1) }
      });
    }
  }

  // IOC check history: real public lookups (never AbuseIPDB or MISP).
  console.log('[demo-seed] IOC check history...');
  for (const value of ['185.220.101.1', 'CVE-2024-3400', 'CVE-2024-21762']) {
    try {
      await saveIocCheck(await runIocCheck(value, 'deep', { skip: ['abuseipdb', 'misp'] }), analyst);
    } catch (error) {
      console.warn(`[demo-seed] IOC check of ${value} skipped:`, error instanceof Error ? error.message : error);
    }
  }

  const counts = {
    clients: await prisma.customers.count(),
    assets: await prisma.assets.count(),
    openLogAlerts: await prisma.logAbsenceAlerts.count({ where: { status: 'open' } }),
    dataSources: await prisma.dataSources.count(),
    useCases: await prisma.useCases.count(),
    deployments: await prisma.detailRules.count(),
    articles: await prisma.tiArticles.count(),
    iocs: await prisma.tiIocs.count(),
    hunts: await prisma.tiHunts.count(),
    incidents: await prisma.socIncidents.count(),
    tickets: await prisma.ticketRecords.count(),
    iocChecks: await prisma.tiIocChecks.count(),
    logHealthResults: await prisma.logHealthResults.count(),
    logFilterRecs: await prisma.logFilterRecs.count(),
    aiProviders: await prisma.aiProviders.count(),
    techniques: await prisma.techniques.count()
  };
  // The sample threat profile's inside-out evidence, now that incidents, rule
  // and log health exist.
  profile.evidence = await gatherInsideOut({ customerId: clientIds.GRT, fileNames: [DIAGRAM_V1], notes: demoPresets(clientIds.GRT)[0].notes });
  await prisma.tiThreatModels.update({ where: { id: model.id }, data: { result: json(profile) } });

  console.log('[demo-seed] done:', JSON.stringify(counts));
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('[demo-seed] failed:', error);
    process.exit(1);
  });
