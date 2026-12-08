// Sample data for the demo environment (Other > Demo Environment).
// Runs in the init-demo container against the demo database only:
//   DEMO_MODE=true DATABASE_NAME=demc_demo NODE_OPTIONS=--conditions=react-server npx tsx prisma/demo-seed.ts
// It wipes the demo data and builds it again with dates relative to today.
// Clients, hosts, people, IOCs and links are made up; CVEs and MITRE ATT&CK
// techniques are real public references.
import { saveIocCheck, runIocCheck } from '@/utils/ioc-check';
import prisma from '@/utils/prisma';
import { DEFAULT_TARGETS } from '@/utils/soc-metrics';
import { computeCoverage, computeUseCaseStatus } from '@/utils/threat-profile';
import { IThreatProfile, IThreatProfileDraft } from '@/utils/threat-profile-types';
import { createHash } from 'node:crypto';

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
  'ai_chat_messages', 'ai_chats', 'api_request_logs', 'api_keys', 'audit_logs', 'ti_ioc_checks', 'ti_secops_analyses',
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

// ===== Threat profile (Garuda Retail) =====

const PROFILE_DRAFT: IThreatProfileDraft = {
  summary: {
    threatLevel: 'high',
    overview:
      'Garuda Retail is a fast-growing Indonesian retailer with 120 stores and a large e-commerce channel. Card data, customer accounts and the online storefront are the main targets. The highest risks are e-skimming of the storefront, ransomware entering through the edge firewall or remote access, and account takeover of Microsoft 365. Several log sources needed to see these attacks are missing or unreliable today.',
    topThreats: [
      { title: 'Storefront compromise and e-skimming', scenarioIds: ['TS1'], rating: 'critical', description: 'Web shells or injected JavaScript on the storefront steal card data at checkout.' },
      { title: 'Ransomware through the edge', scenarioIds: ['TS2'], rating: 'high', description: 'Exploitation of the PAN-OS gateway or stolen VPN credentials leads to ransomware across stores.' },
      { title: 'Microsoft 365 account takeover', scenarioIds: ['TS3'], rating: 'high', description: 'AiTM phishing steals sessions and is used for invoice fraud and internal phishing.' }
    ],
    monitoringPriorities: [
      'Restore and monitor the Palo Alto firewall and storefront server log feeds (both down today).',
      'Switch on LSASS access and phishing click rules that are pending deployment.',
      'Add mailbox forwarding and MFA fatigue detections for Microsoft 365.'
    ]
  },
  organisation: {
    intro: 'Profile built for the demo from the client record in AgenticSOC.',
    attributes: [
      { attribute: 'Sector', detail: 'Retail and e-commerce', sources: [] },
      { attribute: 'Footprint', detail: '120 stores in Java and Bali, online shop on AWS', sources: [] },
      { attribute: 'Payments', detail: 'Card payments in store (POS) and online (hosted checkout)', sources: [] }
    ],
    traits: [
      { title: 'High card volume', description: 'Peak seasons (Ramadan, 12.12) multiply transactions and attacker interest.' },
      { title: 'Distributed stores', description: 'Store back-office PCs are managed remotely and patched less often.' }
    ],
    incidentNote: 'No public incident is known for this (fictional) company.'
  },
  crownJewels: {
    intro: 'Assets whose loss would hurt the business most.',
    items: [
      { id: 'CJ1', asset: 'E-commerce storefront and checkout', whyItMatters: 'Revenue and card data', impact: 'Card data theft, PCI DSS breach, downtime', location: 'AWS ap-southeast-3', sources: [] },
      { id: 'CJ2', asset: 'Active Directory and store back office', whyItMatters: 'Runs stores and POS management', impact: 'Ransomware stops stores', location: 'Bandung HQ, stores', sources: [] },
      { id: 'CJ3', asset: 'Microsoft 365 mailboxes (finance)', whyItMatters: 'Supplier payments', impact: 'Invoice fraud', location: 'Cloud', sources: [] }
    ]
  },
  attackSurface: {
    intro: 'Internet-facing and third-party exposure.',
    items: [
      { area: 'GlobalProtect VPN gateway', exposure: 'PAN-OS on the internet', whyItMatters: 'Known exploited flaws (CVE-2024-3400)', sources: [] },
      { area: 'Storefront (NGINX + PHP)', exposure: 'Public website with upload features', whyItMatters: 'Web shells and skimmers', sources: [] },
      { area: 'AWS accounts', exposure: 'Access keys used by developers', whyItMatters: 'Leaked keys are abused within minutes', sources: [] }
    ]
  },
  landscape: {
    intro: 'Threats seen against retail in Indonesia and the region.',
    sector: [{ text: 'E-skimming and phishing kits cloning checkout pages are the most common retail threats in the region.', sources: [] }],
    region: [{ text: 'Ransomware groups continue to target Indonesian companies through exposed VPN and firewall appliances.', sources: [] }],
    peerIncidents: [{ text: 'Several regional retailers reported card data theft from injected checkout scripts in the last year.', sources: [] }]
  },
  actors: {
    intro: 'Groups most likely to target the client.',
    items: [
      { name: 'Magecart-style skimming groups', motivation: 'Financial (card data)', relevance: 'Target online checkouts', ttps: 'T1190, T1505.003, T1059.007', priority: 'high', sources: [] },
      { name: 'Ransomware affiliates', motivation: 'Financial (extortion)', relevance: 'Exploit edge devices in the region', ttps: 'T1190, T1078, T1003.001, T1486, T1490', priority: 'high', sources: [] },
      { name: 'AiTM phishing operators', motivation: 'Financial (BEC)', relevance: 'Target Microsoft 365 tenants', ttps: 'T1557, T1078.004, T1114.003', priority: 'medium', sources: [] }
    ]
  },
  scenarios: {
    intro: 'How an attack against the crown jewels would most likely unfold.',
    items: [
      { id: 'TS1', scenario: 'Web shell on the storefront, then skimmer injected into checkout', crownJewels: ['CJ1'], techniques: [{ id: 'T1190', logsToOnboard: 'NGINX, WAF' }, { id: 'T1505.003', logsToOnboard: 'Linux auditd' }, { id: 'T1059.007', logsToOnboard: 'File integrity monitoring', suggestedRules: ['Checkout JavaScript file changed'] }], likelihood: 'H', impact: 'H', rating: 'critical' },
      { id: 'TS2', scenario: 'PAN-OS exploitation, credential theft, ransomware on stores', crownJewels: ['CJ2'], techniques: [{ id: 'T1190', logsToOnboard: 'Palo Alto firewall' }, { id: 'T1003.001', logsToOnboard: 'Sysmon / MDE' }, { id: 'T1490', logsToOnboard: 'Sysmon / MDE' }, { id: 'T1486', logsToOnboard: 'Sysmon / MDE', suggestedRules: ['Mass file rename by one process'] }], likelihood: 'M', impact: 'H', rating: 'high' },
      { id: 'TS3', scenario: 'AiTM phishing, mailbox takeover, invoice fraud', crownJewels: ['CJ3'], techniques: [{ id: 'T1078.004', logsToOnboard: 'Entra ID' }, { id: 'T1114.003', logsToOnboard: 'Microsoft 365' }, { id: 'T1621', logsToOnboard: 'Entra ID' }], likelihood: 'H', impact: 'M', rating: 'high' },
      { id: 'TS4', scenario: 'Leaked AWS keys used to stop logging and abuse resources', crownJewels: ['CJ1'], techniques: [{ id: 'T1078.004', logsToOnboard: 'AWS CloudTrail' }, { id: 'T1562.008', logsToOnboard: 'AWS CloudTrail' }], likelihood: 'M', impact: 'M', rating: 'medium' }
    ]
  },
  useCases: {
    intro: 'Detection use cases to build or switch on, in waves.',
    items: [
      { id: 'UC1', useCase: 'Storefront web shell and file change detection', scenarios: ['TS1'], primaryLogSources: 'NGINX, Linux auditd', logsReceived: ['NGINX', 'LINUX'], logsToOnboard: 'File integrity monitoring', wave: 1 },
      { id: 'UC2', useCase: 'Edge exploitation and credential dumping', scenarios: ['TS2'], primaryLogSources: 'Palo Alto, Sysmon, MDE', logsReceived: ['PAN_FIREWALL', 'WINDOWS_SYSMON', 'MICROSOFT_DEFENDER_ENDPOINT'], logsToOnboard: '', wave: 1 },
      { id: 'UC3', useCase: 'Microsoft 365 account takeover', scenarios: ['TS3'], primaryLogSources: 'Entra ID, Microsoft 365', logsReceived: ['AZURE_AD', 'OFFICE_365'], logsToOnboard: '', wave: 2 },
      { id: 'UC4', useCase: 'Cloud logging tampering', scenarios: ['TS4'], primaryLogSources: 'AWS CloudTrail', logsReceived: ['AWS_CLOUDTRAIL'], logsToOnboard: 'AWS GuardDuty', wave: 2 }
    ]
  },
  workshop: {
    intro: 'Questions to confirm with the client.',
    questions: ['Who can change the checkout JavaScript, and is the change reviewed?', 'Is GlobalProtect still needed, or can access move to the zero trust client?', 'Which mailboxes approve supplier payments?']
  },
  sources: []
};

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

  // Threat model (Cyber Threat Profile) for Garuda Retail.
  console.log('[demo-seed] threat profile...');
  const grtLogTypes = CLIENTS[1].assets.map((a) => a.logType);
  const grtClient = { id: clientIds.GRT, name: 'Garuda Retail', logTypes: [...new Set(grtLogTypes)].sort() };
  const profile: IThreatProfile = {
    ...PROFILE_DRAFT,
    version: 2,
    title: 'Cyber Threat Profile — Garuda Retail',
    date: daysAgo(3).toISOString(),
    coverage: await computeCoverage(PROFILE_DRAFT, grtClient),
    useCaseStatus: computeUseCaseStatus(PROFILE_DRAFT, grtClient.logTypes),
    meta: { provider: 'Demo', model: 'sample data', webSearch: 'skipped', webSearchNote: 'Sample profile for the demo environment.', comparedClient: grtClient.name, clientLogTypes: grtClient.logTypes, author: 'Andi Pratama (demo)' }
  };
  const model = await prisma.tiThreatModels.create({
    data: {
      company: 'Garuda Retail',
      website: 'https://garudaretail.example',
      sector: 'Retail & e-commerce',
      countries: 'Indonesia',
      notes: 'Demo profile.',
      searchWeb: false,
      compareLogs: true,
      customerId: clientIds.GRT,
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

  // SOC Metrics incidents (60 days) and ticket records.
  console.log('[demo-seed] SOC incidents and tickets...');
  await prisma.socMetricSettings.create({
    data: { id: 'default', targets: json(DEFAULT_TARGETS), jiraEnabled: false, secopsEnabled: false, ticketEnabled: false, syncMinutes: 60 }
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
          closedAt: remediate ? minutesAfter(remediate, between(5, 120)) : null,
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
    aiProviders: await prisma.aiProviders.count(),
    techniques: await prisma.techniques.count()
  };
  console.log('[demo-seed] done:', JSON.stringify(counts));
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('[demo-seed] failed:', error);
    process.exit(1);
  });
