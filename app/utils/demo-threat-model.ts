// Demo workspace only: a sample company whose threat model "runs" from
// prepared data in about half a minute, without AI or web search, so it can be
// shown to customers. Refining it with the prepared diagram and note gives a
// prepared version 2. Anything else (other files, another refinement) uses the
// real AI path. All names, addresses and figures are fictional.

import prisma from '@/utils/prisma';
import { computeCoverage, computeUseCaseStatus } from '@/utils/threat-profile';
import { gatherInsideOut } from '@/utils/threat-inside-out';
import { IAttackMap, INSIDE_OUT_SOURCES as IO, IThreatProfile, IThreatProfileDraft } from '@/utils/threat-profile-types';
import 'server-only';

// ===================== Preset =====================

export const DEMO_PRESET_KEY = 'garuda-retail';
const COMPANY = 'Garuda Retail';
export const DIAGRAM_V1 = 'garuda-retail-network-rev2.png';
export const DIAGRAM_V2 = 'garuda-retail-network-rev3-cikarang-dc.png';
const SAMPLE_PATH = '/samples/threat-model';

export const REFINE_NOTE =
  'The new Cikarang distribution centre went live on 1 December 2026: warehouse management system (WMS) and its database, cold-storage controllers on an OT VLAN, and a FortiGate 100F that the cold-storage vendor reaches over SSL-VPN. Admin HTTPS (port 8443) on that FortiGate is open to the internet for the vendor, and its logs are not yet sent to the SOC. Detections we already run: brute force, impossible travel, MFA fatigue, LSASS access, shadow copy deletion and web shell rules.';

export const demoPresets = (customerId: string | null) => [
  {
    key: DEMO_PRESET_KEY,
    label: 'Garuda Retail (retail and e-commerce, Indonesia)',
    company: COMPANY,
    website: 'https://garudaretail.example',
    sector: 'Retail and e-commerce',
    countries: 'Indonesia',
    notes:
      '120 stores in Java and Bali, online shop on AWS (about 40% of revenue). Card payments in stores and online. Small IT team (9 people) in Bandung; POS vendor supports the stores remotely. Peak season around Ramadan and 12.12. The network diagram (rev 2) is attached.',
    searchWeb: false,
    compareLogs: !!customerId,
    customerId: customerId ?? '',
    files: [{ name: DIAGRAM_V1, url: `${SAMPLE_PATH}/${DIAGRAM_V1}` }],
    refine: { note: REFINE_NOTE, files: [{ name: DIAGRAM_V2, url: `${SAMPLE_PATH}/${DIAGRAM_V2}` }] }
  }
];

// ===================== Version 1 =====================

const S = {
  kev: 'CISA Known Exploited Vulnerabilities Catalog',
  pan: 'Palo Alto Networks: CVE-2024-3400 PAN-OS GlobalProtect',
  t1190: 'MITRE ATT&CK T1190 Exploit Public-Facing Application',
  skim: 'MITRE ATT&CK T1059.007 JavaScript',
  aitm: 'MITRE ATT&CK T1557 Adversary-in-the-Middle'
};

export const PROFILE_V1: IThreatProfileDraft = {
  summary: {
    threatLevel: 'high',
    overview:
      'Garuda Retail sells through 120 stores in Java and Bali and an online shop on AWS that brings about 40% of revenue. Card data, customer accounts and store operations are what attackers want. The highest risks are skimming code injected into the online checkout, ransomware entering through the GlobalProtect VPN or the POS vendor’s remote access, and takeover of the finance mailboxes for invoice fraud. The SOC sees most of the Windows and cloud identity activity, but the storefront servers and the store firewalls are only partly monitored, so the two most likely attacks would be seen late.',
    topThreats: [
      { title: 'Checkout skimming on the online shop', scenarioIds: ['TS1'], rating: 'critical', description: 'A web shell on the storefront lets attackers add JavaScript that copies card data at checkout, unnoticed for weeks.' },
      { title: 'Ransomware through the VPN or the POS vendor', scenarioIds: ['TS2', 'TS5'], rating: 'critical', description: 'Stolen VPN or vendor credentials lead to domain admin, deleted backups, and encrypted ERP and POS management: stores stop selling.' },
      { title: 'Finance mailbox takeover and invoice fraud', scenarioIds: ['TS3'], rating: 'high', description: 'Adversary-in-the-middle phishing steals a session token and changes supplier bank details.' },
      { title: 'Leaked AWS keys', scenarioIds: ['TS4'], rating: 'high', description: 'A developer key found in a public repository is used to turn off logging and copy the customer database.' }
    ],
    monitoringPriorities: [
      'Onboard the storefront NGINX and Linux audit logs and file integrity monitoring for the checkout files (TS1).',
      'Alert on GlobalProtect logins from new countries and on the POS vendor’s AnyDesk sessions outside the change window (TS2, TS5).',
      'Switch on the LSASS access and shadow copy deletion rules for the Bandung servers, where they are still pending.',
      'Add detections for new inbox rules and MFA method changes on finance mailboxes (TS3).',
      'Alert on CloudTrail being stopped and on access keys used from outside Indonesia (TS4).'
    ]
  },
  organisation: {
    intro: 'Garuda Retail is a privately held Indonesian retailer of household goods and groceries, founded in 2009 and headquartered in Bandung.',
    attributes: [
      { attribute: 'Sector', detail: 'Retail and e-commerce (household goods, groceries)', sources: [] },
      { attribute: 'Footprint', detail: '120 stores in Java and Bali; head office and data room in Bandung', sources: [] },
      { attribute: 'Online channel', detail: 'garudaretail.example on AWS ap-southeast-3 (Jakarta), about 40% of revenue', sources: [] },
      { attribute: 'Workforce', detail: 'About 3,800 staff; IT team of 9; no in-house security team (MSSP-monitored)', sources: [] },
      { attribute: 'Payments', detail: 'Card payments in store (480 POS terminals) and online (hosted checkout by a payment gateway)', sources: [] },
      { attribute: 'Key systems', detail: 'SAP Business One ERP, POS management server, Microsoft 365, Active Directory, Veeam backups', sources: [] },
      { attribute: 'Third parties', detail: 'POS vendor (remote support over AnyDesk), payment gateway, logistics partners on the supplier SFTP', sources: [] }
    ],
    traits: [
      { title: 'Seasonal peaks', description: 'Ramadan and 12.12 sales multiply online transactions and make outages very costly, so attackers time attacks for them.' },
      { title: 'Distributed stores', description: 'Store back-office PCs are managed remotely, patched monthly, and reachable from the POS vendor.' },
      { title: 'Small IT team', description: 'Nine people run IT for 120 stores; security relies on the MSSP and a few controls.' }
    ],
    incidentNote: 'No public cyber incident is known for this (fictional) company.'
  },
  crownJewels: {
    intro: 'The systems and data whose loss would hurt Garuda Retail most, from the network diagram rev 2 and the notes.',
    items: [
      { id: 'CJ1', asset: 'Online storefront and checkout', whyItMatters: '40% of revenue; card data passes through the checkout page', impact: 'Card data theft, PCI DSS breach, loss of the online channel during peak season', location: 'AWS ap-southeast-3 (NGINX + PHP behind ALB and AWS WAF)', sources: [] },
      { id: 'CJ2', asset: 'Customer and order database', whyItMatters: '2.1 million customer accounts and order history', impact: 'Personal data breach under Indonesia’s PDP Law, account takeover', location: 'AWS RDS (MySQL)', sources: [] },
      { id: 'CJ3', asset: 'Active Directory', whyItMatters: 'Controls every HQ and store PC and server', impact: 'Domain-wide ransomware', location: 'DC01, DC02 in Server VLAN 20, Bandung', sources: [] },
      { id: 'CJ4', asset: 'ERP and POS management', whyItMatters: 'Prices, stock and POS configuration for all stores', impact: 'Stores cannot sell or restock', location: 'SAP Business One and POS management server, Bandung', sources: [] },
      { id: 'CJ5', asset: 'Finance mailboxes', whyItMatters: 'Approve supplier payments', impact: 'Invoice fraud', location: 'Microsoft 365', sources: [] },
      { id: 'CJ6', asset: 'Backups', whyItMatters: 'The only way back after ransomware', impact: 'No recovery', location: 'Veeam backup server, Bandung', sources: [] }
    ]
  },
  attackSurface: {
    intro: 'What attackers can reach from the internet or through third parties.',
    items: [
      { area: 'GlobalProtect VPN on the PA-3220 pair', exposure: 'Portal and gateway open to the internet for 60 remote staff', whyItMatters: 'PAN-OS GlobalProtect flaws have been exploited in the wild; password-only accounts can be guessed', sources: [S.pan, S.kev] },
      { area: 'Online storefront', exposure: 'Public PHP application with account login and image upload', whyItMatters: 'Upload and plugin flaws lead to web shells and skimmers', sources: [S.t1190] },
      { area: 'POS vendor remote access', exposure: 'AnyDesk on store back-office PCs and the POS management server', whyItMatters: 'A compromised vendor account reaches every store', sources: [] },
      { area: 'AWS access keys', exposure: 'Developers use long-lived access keys from laptops and Jenkins', whyItMatters: 'Leaked keys are abused within minutes of being published', sources: [] },
      { area: 'Microsoft 365 sign-in', exposure: 'All staff mailboxes; MFA by push notification', whyItMatters: 'AiTM phishing kits steal session tokens and bypass push MFA', sources: [S.aitm] },
      { area: 'Supplier SFTP and B2B portal', exposure: 'In the HQ DMZ, open to 35 suppliers', whyItMatters: 'Shared supplier accounts are rarely rotated', sources: [] },
      { area: 'Store SD-WAN firewalls', exposure: '120 FortiGate 40F with local internet breakout', whyItMatters: 'Not all store firewalls send logs to the SOC', sources: [] }
    ]
  },
  landscape: {
    intro: 'Threats seen against retail in Indonesia and Southeast Asia (sample text for the demo).',
    sector: [
      { text: 'Checkout skimming (Magecart-style JavaScript injection) remains one of the most common attacks on online retailers.', sources: [S.skim] },
      { text: 'Ransomware groups hit retailers before and during peak sales, when downtime costs most.', sources: [] },
      { text: 'Credential stuffing against loyalty and shop accounts rises sharply around big sale days.', sources: [] }
    ],
    region: [
      { text: 'Edge devices (VPN gateways and firewalls) are the most common way into Indonesian companies in recent ransomware cases.', sources: [S.kev] },
      { text: 'Business email compromise using AiTM phishing kits targets finance teams in the region.', sources: [S.aitm] }
    ],
    peerIncidents: [{ text: 'Several regional retailers reported card data stolen by injected checkout scripts in the past year (sample).', sources: [] }]
  },
  actors: {
    intro: 'The groups most likely to target Garuda Retail, by what they want and how they get in.',
    items: [
      { name: 'Magecart-style skimming groups', motivation: 'Financial: card data', relevance: 'Target PHP storefronts and checkout pages', ttps: 'T1190, T1505.003, T1059.007, T1041', priority: 'high', sources: [S.skim] },
      { name: 'Ransomware affiliates (LockBit / Akira style)', motivation: 'Financial: extortion', relevance: 'Enter through VPN gateways and remote-access tools', ttps: 'T1133, T1078, T1003.001, T1021.001, T1490, T1486', priority: 'high', sources: [S.kev] },
      { name: 'Initial access brokers', motivation: 'Financial: sell access', relevance: 'Harvest VPN and AnyDesk credentials from infostealer logs', ttps: 'T1078, T1219, T1133', priority: 'high', sources: [] },
      { name: 'AiTM phishing / BEC operators', motivation: 'Financial: invoice fraud', relevance: 'Target Microsoft 365 finance users', ttps: 'T1566.002, T1557, T1078.004, T1114.003', priority: 'medium', sources: [S.aitm] },
      { name: 'Credential stuffing crews', motivation: 'Financial: loyalty points, resale', relevance: 'Target shop and loyalty accounts', ttps: 'T1110.004, T1078', priority: 'medium', sources: [] },
      { name: 'Cloud key hunters', motivation: 'Financial: data theft, crypto-mining', relevance: 'Scan public repositories for AWS keys', ttps: 'T1552.001, T1078.004, T1562.008, T1530', priority: 'medium', sources: [] }
    ]
  },
  scenarios: {
    intro: 'How attacks on the crown jewels would most likely unfold, rated by likelihood and impact.',
    items: [
      { id: 'TS1', scenario: 'A skimming group exploits a storefront plugin, plants a web shell, and injects JavaScript that copies card data from the checkout page to its own server.', crownJewels: ['CJ1', 'CJ2'], techniques: [{ id: 'T1190', logsToOnboard: 'NGINX, AWS WAF' }, { id: 'T1505.003', logsToOnboard: 'Linux auditd, file integrity' }, { id: 'T1059.007', logsToOnboard: 'File integrity monitoring' }, { id: 'T1041', logsToOnboard: 'NGINX, VPC flow logs' }], likelihood: 'H', impact: 'H', rating: 'critical' },
      { id: 'TS2', scenario: 'A ransomware affiliate logs in to GlobalProtect with stolen credentials, takes over Active Directory, deletes the Veeam backups, and encrypts the ERP, POS management and file servers.', crownJewels: ['CJ3', 'CJ4', 'CJ6'], techniques: [{ id: 'T1133', logsToOnboard: 'Palo Alto GlobalProtect' }, { id: 'T1078', logsToOnboard: 'Windows AD' }, { id: 'T1003.001', logsToOnboard: 'Sysmon / Defender for Endpoint' }, { id: 'T1021.001', logsToOnboard: 'Windows AD, Sysmon' }, { id: 'T1490', logsToOnboard: 'Sysmon, Veeam' }, { id: 'T1486', logsToOnboard: 'Defender for Endpoint' }], likelihood: 'M', impact: 'H', rating: 'critical' },
      { id: 'TS3', scenario: 'An AiTM phishing page steals a finance user’s Microsoft 365 session; the attacker adds an inbox rule and sends fake supplier bank-change emails.', crownJewels: ['CJ5'], techniques: [{ id: 'T1566.002', logsToOnboard: 'Microsoft 365' }, { id: 'T1557', logsToOnboard: 'Entra ID' }, { id: 'T1078.004', logsToOnboard: 'Entra ID' }, { id: 'T1114.003', logsToOnboard: 'Microsoft 365' }], likelihood: 'H', impact: 'M', rating: 'high' },
      { id: 'TS4', scenario: 'An AWS access key leaked in a public repository is used to stop CloudTrail, snapshot the customer database and copy it out.', crownJewels: ['CJ2'], techniques: [{ id: 'T1552.001', logsToOnboard: 'GitHub audit' }, { id: 'T1078.004', logsToOnboard: 'AWS CloudTrail' }, { id: 'T1562.008', logsToOnboard: 'AWS CloudTrail' }, { id: 'T1530', logsToOnboard: 'AWS CloudTrail data events' }], likelihood: 'M', impact: 'H', rating: 'high' },
      { id: 'TS5', scenario: 'The POS vendor’s AnyDesk account is taken over; the attacker reaches the POS management server and pushes malware that scrapes card data from store terminals.', crownJewels: ['CJ4'], techniques: [{ id: 'T1199', logsToOnboard: 'AnyDesk, Windows AD' }, { id: 'T1219', logsToOnboard: 'Sysmon' }, { id: 'T1570', logsToOnboard: 'Sysmon' }, { id: 'T1005', logsToOnboard: 'Defender for Endpoint' }], likelihood: 'M', impact: 'H', rating: 'high' },
      { id: 'TS6', scenario: 'Credential stuffing against shop accounts during a sale steals loyalty points and saved addresses.', crownJewels: ['CJ2'], techniques: [{ id: 'T1110.004', logsToOnboard: 'AWS WAF, NGINX' }, { id: 'T1078', logsToOnboard: 'Application logs' }], likelihood: 'H', impact: 'L', rating: 'medium' },
      { id: 'TS7', scenario: 'A supplier’s shared SFTP account is used to read price lists and upload a malicious invoice file that a buyer opens.', crownJewels: ['CJ4'], techniques: [{ id: 'T1078', logsToOnboard: 'SFTP server' }, { id: 'T1204.002', logsToOnboard: 'Defender for Endpoint' }, { id: 'T1048', logsToOnboard: 'Palo Alto firewall' }], likelihood: 'L', impact: 'M', rating: 'medium' },
      { id: 'TS8', scenario: 'A compromised Jenkins plugin changes the storefront build so every deployment ships the skimmer.', crownJewels: ['CJ1'], techniques: [{ id: 'T1195.002', logsToOnboard: 'Jenkins audit' }, { id: 'T1552.001', logsToOnboard: 'Jenkins audit' }, { id: 'T1059.007', logsToOnboard: 'File integrity monitoring' }], likelihood: 'L', impact: 'H', rating: 'high' }
    ]
  },
  useCases: {
    intro: 'Detection use cases to build or switch on, in onboarding waves.',
    items: [
      { id: 'UC1', useCase: 'Storefront web shell and checkout file change', scenarios: ['TS1', 'TS8'], primaryLogSources: 'NGINX, Linux auditd, file integrity', logsReceived: ['NGINX', 'LINUX'], logsToOnboard: 'File integrity monitoring', wave: 1 },
      { id: 'UC2', useCase: 'VPN login anomalies and edge exploitation', scenarios: ['TS2'], primaryLogSources: 'Palo Alto GlobalProtect', logsReceived: ['PAN_FIREWALL'], logsToOnboard: '', wave: 1 },
      { id: 'UC3', useCase: 'Credential dumping and lateral movement', scenarios: ['TS2', 'TS5'], primaryLogSources: 'Sysmon, Defender for Endpoint, Windows AD', logsReceived: ['WINDOWS_SYSMON', 'MICROSOFT_DEFENDER_ENDPOINT', 'WINDOWS_AD'], logsToOnboard: '', wave: 1 },
      { id: 'UC4', useCase: 'Backup deletion and mass encryption', scenarios: ['TS2'], primaryLogSources: 'Sysmon, Veeam', logsReceived: ['WINDOWS_SYSMON'], logsToOnboard: 'Veeam', wave: 1 },
      { id: 'UC5', useCase: 'Remote access tool outside the change window', scenarios: ['TS5'], primaryLogSources: 'Sysmon, AnyDesk', logsReceived: ['WINDOWS_SYSMON'], logsToOnboard: 'AnyDesk', wave: 2 },
      { id: 'UC6', useCase: 'Microsoft 365 account takeover and inbox rules', scenarios: ['TS3'], primaryLogSources: 'Entra ID, Microsoft 365', logsReceived: ['AZURE_AD', 'OFFICE_365'], logsToOnboard: '', wave: 2 },
      { id: 'UC7', useCase: 'AWS logging tampering and data copy', scenarios: ['TS4'], primaryLogSources: 'AWS CloudTrail', logsReceived: ['AWS_CLOUDTRAIL'], logsToOnboard: 'CloudTrail data events, GuardDuty', wave: 2 },
      { id: 'UC8', useCase: 'Credential stuffing on shop accounts', scenarios: ['TS6'], primaryLogSources: 'AWS WAF, NGINX', logsReceived: ['NGINX'], logsToOnboard: 'AWS WAF', wave: 3 }
    ]
  },
  workshop: {
    intro: 'Questions to confirm with Garuda Retail in the onboarding workshop.',
    questions: [
      'Who can change the checkout JavaScript, and is every change reviewed and deployed only by Jenkins?',
      'Do all GlobalProtect users have MFA, and can the portal be limited to Indonesian IP addresses?',
      'When and how does the POS vendor connect with AnyDesk, and is each session approved?',
      'Are the Veeam backups immutable or offline, and when was a restore last tested?',
      'Which mailboxes can approve supplier payments, and is a call-back required for bank changes?',
      'Which developers still use long-lived AWS access keys?',
      'Which store firewalls send logs to the SOC today?'
    ]
  },
  sources: [
    { title: S.kev, url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog' },
    { title: S.pan, url: 'https://security.paloaltonetworks.com/CVE-2024-3400' },
    { title: S.t1190, url: 'https://attack.mitre.org/techniques/T1190/' },
    { title: S.skim, url: 'https://attack.mitre.org/techniques/T1059/007/' },
    { title: S.aitm, url: 'https://attack.mitre.org/techniques/T1557/' }
  ]
};

// Inside-out: what the sample client's data in the demo workspace shows
// (assets, incidents, rule and log health, detection tests, the diagram).
PROFILE_V1.insideOut = {
  intro:
    'What Garuda Retail’s own environment shows, from the data our SOC holds (asset inventory, incidents of the last 90 days, rule and log health, detection tests) and the network diagram rev 2. It confirms several outside-in threats and shows where the SOC is blind.',
  items: [
    { finding: 'Web shell alerts on the storefront servers are the most frequent incident type of the last 90 days, and many were confirmed true positives.', implication: 'Storefront compromise (TS1) is not only likely from sector research, it is being attempted now: its likelihood stays High.', sources: [IO.incidents] },
    { finding: 'The storefront NGINX logs stopped arriving in the last log health check, Linux logs are dropping, and "no logs received" alerts are open for the Palo Alto firewall and Linux.', implication: 'The SOC is partly blind to TS1 and to VPN abuse in TS2 right now. Restoring these logs comes before any new use case.', sources: [IO.logs] },
    { finding: 'Encoded PowerShell and shadow copy deletion incidents were seen on back-office machines.', implication: 'These are common ransomware precursors and support the ransomware scenario (TS2).', sources: [IO.incidents] },
    { finding: 'CloudTrail logging was stopped several times in the AWS account.', implication: 'Tampering with cloud logging, the first step of TS4, is happening; every stop must be explained.', sources: [IO.incidents] },
    { finding: 'The asset inventory has no AnyDesk, Veeam or store FortiGate log sources, although the diagram shows all three.', implication: 'The POS vendor path (TS5), backup deletion (TS2) and the stores cannot be watched until these are onboarded.', sources: [IO.assets, IO.documents] },
    { finding: 'Detection validation on a back-office PC detected the web shell and shadow copy deletion tests but missed LSASS credential dumping, and found no rule for remote access software.', implication: 'Credential theft in TS2 and the vendor tool in TS5 would go unseen; both use cases move to wave 1 checks.', sources: [IO.validation] },
    { finding: 'Rule health shows active rules that did not fire in the last 30 days.', implication: 'Silent rules may depend on the logs that stopped; recheck them once NGINX and Linux logs are back.', sources: [IO.rules] }
  ]
};
{
  const add = <T extends { sources?: string[] }>(items: T[], key: (item: T) => string, extra: Record<string, string[]>): void => {
    for (const item of items) if (extra[key(item)]) item.sources = [...(item.sources ?? []), ...extra[key(item)]];
  };
  add(PROFILE_V1.crownJewels.items, (c) => c.id, { CJ1: [IO.documents, IO.assets], CJ2: [IO.documents], CJ3: [IO.assets], CJ4: [IO.documents], CJ6: [IO.documents] });
  add(PROFILE_V1.attackSurface.items, (a) => a.area, {
    'GlobalProtect VPN on the PA-3220 pair': [IO.assets],
    'Online storefront': [IO.incidents],
    'POS vendor remote access': [IO.documents, IO.validation],
    'Store SD-WAN firewalls': [IO.documents, IO.assets]
  });
  add(PROFILE_V1.scenarios.items, (x) => x.id, {
    TS1: [S.skim, IO.incidents, IO.logs],
    TS2: [S.kev, IO.incidents, IO.validation],
    TS3: [S.aitm],
    TS4: [IO.incidents],
    TS5: [IO.assets, IO.validation],
    TS6: [],
    TS8: [IO.documents]
  });
  add(PROFILE_V1.useCases.items, (u) => u.id, {
    UC1: [IO.incidents, IO.logs],
    UC2: [IO.logs],
    UC3: [IO.validation],
    UC4: [IO.incidents],
    UC5: [IO.assets, IO.validation],
    UC6: [S.aitm],
    UC7: [IO.incidents]
  });
}

// The environment from the rev 2 diagram.
const ZONES_V1: IAttackMap['zones'] = [
  { id: 'outside', name: 'Outside world', kind: 'outside' },
  { id: 'internet', name: 'Internet edge', kind: 'internet' },
  { id: 'aws', name: 'AWS ap-southeast-3 (online shop)', kind: 'cloud' },
  { id: 'm365', name: 'Microsoft 365 / Entra ID', kind: 'cloud' },
  { id: 'hq-edge', name: 'Bandung HQ firewall edge', kind: 'edge' },
  { id: 'hq-dmz', name: 'HQ DMZ 172.20.5.0/24', kind: 'dmz' },
  { id: 'hq-servers', name: 'Server VLAN 20 (Bandung)', kind: 'internal' },
  { id: 'hq-users', name: 'User VLAN 10 (Bandung)', kind: 'internal' },
  { id: 'store-edge', name: 'Store SD-WAN edge (x120)', kind: 'edge' },
  { id: 'stores', name: 'Store network (120 stores)', kind: 'site' }
];

const node = (
  id: string,
  zone: string,
  name: string,
  detail: string,
  kind: IAttackMap['nodes'][number]['kind'],
  extra: Partial<IAttackMap['nodes'][number]> = {}
): IAttackMap['nodes'][number] => ({ id, zone, name, detail, kind, crownJewels: [], exposed: false, logsToSoc: 'yes', ...extra });

const NODES_V1: IAttackMap['nodes'] = [
  node('attacker', 'outside', 'Attacker', 'External threat actor', 'attacker', { exposed: true, logsToSoc: 'unknown' }),
  node('remote-staff', 'outside', 'Remote staff (60)', 'GlobalProtect client', 'users', { logsToSoc: 'unknown' }),
  node('pos-vendor', 'outside', 'POS vendor support', 'AnyDesk to stores and POS manager', 'partner', { logsToSoc: 'no' }),
  node('shoppers', 'outside', 'Online shoppers', 'garudaretail.example', 'users', { logsToSoc: 'unknown' }),
  node('suppliers', 'outside', 'Suppliers (35)', 'SFTP and B2B portal', 'partner', { logsToSoc: 'unknown' }),
  node('waf', 'internet', 'Cloudflare CDN / WAF', 'Fronts the online shop', 'network', { exposed: true, logsToSoc: 'no' }),
  node('alb', 'aws', 'ALB + AWS WAF', 'Public load balancer', 'web', { exposed: true, crownJewels: ['CJ1'], logsToSoc: 'no' }),
  node('web', 'aws', 'Storefront web (x4)', 'NGINX + PHP, auto scaling', 'web', { exposed: true, crownJewels: ['CJ1'], logsToSoc: 'yes' }),
  node('rds', 'aws', 'Customer and order DB', 'RDS MySQL, 2.1M accounts', 'database', { crownJewels: ['CJ2'], logsToSoc: 'no' }),
  node('jenkins', 'aws', 'Jenkins CI/CD', 'Builds and deploys the storefront', 'server', { logsToSoc: 'no' }),
  node('cloudtrail', 'aws', 'AWS account (IAM)', 'Developer access keys, CloudTrail', 'cloud', { logsToSoc: 'yes' }),
  node('entra', 'm365', 'Entra ID', 'Sign-in, push MFA', 'identity', { exposed: true, logsToSoc: 'yes' }),
  node('exo', 'm365', 'Finance mailboxes', 'Exchange Online', 'email', { exposed: true, crownJewels: ['CJ5'], logsToSoc: 'yes' }),
  node('pafw', 'hq-edge', 'PA-FW-01 / PA-FW-02', 'PA-3220 HA pair, GlobalProtect portal', 'vpn', { exposed: true, logsToSoc: 'yes' }),
  node('sftp', 'hq-dmz', 'Supplier SFTP', 'sftp.garudaretail.example', 'server', { exposed: true, logsToSoc: 'no' }),
  node('b2b', 'hq-dmz', 'B2B supplier portal', 'Orders and invoices', 'web', { exposed: true, logsToSoc: 'no' }),
  node('dc', 'hq-servers', 'DC01, DC02', 'Active Directory domain controllers', 'identity', { crownJewels: ['CJ3'] }),
  node('erp', 'hq-servers', 'SAP Business One', 'ERP: prices, stock, finance', 'server', { crownJewels: ['CJ4'] }),
  node('posmgr', 'hq-servers', 'POS management server', 'Pushes config and updates to 480 POS', 'server', { crownJewels: ['CJ4'] }),
  node('fs', 'hq-servers', 'File server FS01', 'Finance and buying shares', 'server'),
  node('veeam', 'hq-servers', 'Veeam backup server', 'Nightly VM backups to NAS', 'backup', { crownJewels: ['CJ6'], logsToSoc: 'no' }),
  node('hqpc', 'hq-users', 'Office PCs (x350)', 'Windows 11, domain joined', 'workstation'),
  node('sdwan', 'store-edge', 'FortiGate 40F (x120)', 'SD-WAN, IPsec to HQ, local breakout', 'firewall', { exposed: true, logsToSoc: 'unknown' }),
  node('pos', 'stores', 'POS terminals (x480)', 'Windows 10 IoT, card readers', 'pos', { crownJewels: ['CJ4'], logsToSoc: 'no' }),
  node('bo', 'stores', 'Back-office PCs (x120)', 'Windows 10, AnyDesk', 'workstation')
];

const LINKS_V1: IAttackMap['links'] = [
  { from: 'shoppers', to: 'waf', label: 'HTTPS' },
  { from: 'waf', to: 'alb', label: 'HTTPS' },
  { from: 'alb', to: 'web', label: '' },
  { from: 'web', to: 'rds', label: 'MySQL' },
  { from: 'jenkins', to: 'web', label: 'deploy' },
  { from: 'remote-staff', to: 'pafw', label: 'GlobalProtect' },
  { from: 'suppliers', to: 'sftp', label: 'SFTP' },
  { from: 'suppliers', to: 'b2b', label: 'HTTPS' },
  { from: 'pafw', to: 'hq-dmz-in', label: '' },
  { from: 'pafw', to: 'dc', label: '' },
  { from: 'pafw', to: 'hqpc', label: '' },
  { from: 'b2b', to: 'erp', label: 'API' },
  { from: 'dc', to: 'erp', label: '' },
  { from: 'dc', to: 'posmgr', label: '' },
  { from: 'dc', to: 'fs', label: '' },
  { from: 'dc', to: 'veeam', label: '' },
  { from: 'sdwan', to: 'pafw', label: 'IPsec' },
  { from: 'sdwan', to: 'pos', label: '' },
  { from: 'sdwan', to: 'bo', label: '' },
  { from: 'posmgr', to: 'pos', label: 'updates' },
  { from: 'pos-vendor', to: 'bo', label: 'AnyDesk' },
  { from: 'pos-vendor', to: 'posmgr', label: 'AnyDesk' },
  { from: 'hqpc', to: 'exo', label: '' },
  { from: 'entra', to: 'exo', label: 'SSO' }
].filter((l) => l.to !== 'hq-dmz-in');

const PATHS_V1: IAttackMap['paths'] = [
  {
    scenarioId: 'TS1',
    steps: [
      { from: 'attacker', to: 'web', action: 'Exploits a vulnerable storefront plugin through the CDN and load balancer.', techniques: ['T1190'] },
      { from: 'web', to: 'web', action: 'Uploads a PHP web shell into the image folder and keeps access to the storefront.', techniques: ['T1505.003'] },
      { from: 'web', to: 'web', action: 'Adds skimming JavaScript to the checkout page that copies card numbers as they are typed.', techniques: ['T1059.007'] },
      { from: 'web', to: 'rds', action: 'Reads customer records from the order database with the application’s credentials.', techniques: ['T1005'] },
      { from: 'web', to: 'attacker', action: 'Sends the card data to a look-alike domain over HTTPS.', techniques: ['T1041'] }
    ]
  },
  {
    scenarioId: 'TS2',
    steps: [
      { from: 'attacker', to: 'pafw', action: 'Logs in to GlobalProtect with a remote worker’s password bought from an infostealer log.', techniques: ['T1133', 'T1078'] },
      { from: 'pafw', to: 'dc', action: 'Moves to the domain controllers over RDP and dumps LSASS to get a domain admin password.', techniques: ['T1021.001', 'T1003.001'] },
      { from: 'dc', to: 'veeam', action: 'Signs in to the Veeam server as domain admin and deletes the backup chains.', techniques: ['T1490'] },
      { from: 'dc', to: 'fs', action: 'Copies finance and buying shares out before encrypting.', techniques: ['T1567.002'] },
      { from: 'dc', to: 'erp', action: 'Pushes the ransomware with a group policy to the ERP, POS management and file servers.', techniques: ['T1484.001', 'T1486'] }
    ]
  },
  {
    scenarioId: 'TS3',
    steps: [
      { from: 'attacker', to: 'hqpc', action: 'Sends a finance user a fake supplier invoice link to an AiTM phishing page.', techniques: ['T1566.002'] },
      { from: 'hqpc', to: 'entra', action: 'The proxy page relays the sign-in and push MFA, and steals the session cookie.', techniques: ['T1557'] },
      { from: 'attacker', to: 'exo', action: 'Replays the session, adds an inbox rule hiding supplier replies, and sends bank-change emails.', techniques: ['T1078.004', 'T1114.003'] }
    ]
  },
  {
    scenarioId: 'TS4',
    steps: [
      { from: 'attacker', to: 'cloudtrail', action: 'Uses an AWS access key found in a developer’s public repository.', techniques: ['T1552.001', 'T1078.004'] },
      { from: 'cloudtrail', to: 'cloudtrail', action: 'Stops the CloudTrail trail to hide what follows.', techniques: ['T1562.008'] },
      { from: 'cloudtrail', to: 'rds', action: 'Snapshots the customer database and shares the snapshot to its own account.', techniques: ['T1530', 'T1537'] }
    ]
  },
  {
    scenarioId: 'TS5',
    steps: [
      { from: 'attacker', to: 'pos-vendor', action: 'Takes over the POS vendor’s AnyDesk account (reused password).', techniques: ['T1078'] },
      { from: 'pos-vendor', to: 'posmgr', action: 'Connects to the POS management server with AnyDesk outside the change window.', techniques: ['T1199', 'T1219'] },
      { from: 'posmgr', to: 'pos', action: 'Pushes a memory-scraping implant to the store terminals as a POS update.', techniques: ['T1570'] },
      { from: 'pos', to: 'attacker', action: 'Collects card data from terminal memory and sends it out through the store internet breakout.', techniques: ['T1005', 'T1041'] }
    ]
  },
  {
    scenarioId: 'TS6',
    steps: [
      { from: 'attacker', to: 'web', action: 'Tries leaked email and password pairs against shop logins during a sale.', techniques: ['T1110.004'] },
      { from: 'web', to: 'rds', action: 'Uses the accounts that work to spend loyalty points and read saved addresses.', techniques: ['T1078'] }
    ]
  },
  {
    scenarioId: 'TS7',
    steps: [
      { from: 'attacker', to: 'sftp', action: 'Logs in to the supplier SFTP with a shared supplier account.', techniques: ['T1078'] },
      { from: 'sftp', to: 'hqpc', action: 'Leaves a malicious invoice that a buyer opens on an office PC.', techniques: ['T1204.002'] },
      { from: 'hqpc', to: 'erp', action: 'Reads price lists and supplier terms from the ERP and sends them out.', techniques: ['T1048'] }
    ]
  },
  {
    scenarioId: 'TS8',
    steps: [
      { from: 'attacker', to: 'jenkins', action: 'Publishes a poisoned update of a Jenkins plugin the team uses.', techniques: ['T1195.002'] },
      { from: 'jenkins', to: 'web', action: 'The build adds the skimmer to every storefront deployment.', techniques: ['T1059.007'] }
    ]
  }
];

export const ATTACK_MAP_V1: IAttackMap = {
  diagram: `${DIAGRAM_V1} (rev 2, 14 October 2026)`,
  note: 'Drawn from the rev 2 network diagram. The diagram does not show which of the 120 store firewalls send logs to the SOC, so they are marked unknown; Veeam, the supplier DMZ and the CDN send none.',
  zones: ZONES_V1,
  nodes: NODES_V1,
  links: LINKS_V1,
  paths: PATHS_V1
};

// ===================== Version 2 (Cikarang distribution centre) =====================

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const PROFILE_V2 = (): IThreatProfileDraft => {
  const p = clone(PROFILE_V1);
  p.summary.overview =
    'Garuda Retail sells through 120 stores in Java and Bali, an online shop on AWS that brings about 40% of revenue, and since December 2026 a distribution centre in Cikarang that supplies every store. Card data, customer accounts, store operations and now the cold chain are what attackers want. The highest risks are checkout skimming, ransomware entering through the GlobalProtect VPN, the POS vendor or the new Cikarang FortiGate whose admin page is open to the internet and unmonitored, and takeover of the finance mailboxes.';
  p.summary.topThreats.splice(2, 0, {
    title: 'Exposed, unmonitored firewall at the new distribution centre',
    scenarioIds: ['TS9'],
    rating: 'critical',
    description: 'The Cikarang FortiGate admin page (HTTPS 8443) faces the internet and sends no logs to the SOC: a known FortiOS flaw would give an attacker the WMS and the cold-storage controllers unseen.'
  });
  p.summary.topThreats[1].description = 'Stolen VPN or vendor credentials lead to domain admin, deleted backups, and encrypted ERP, POS management and WMS: stores stop selling and restocking.';
  p.summary.monitoringPriorities.unshift(
    'Close admin HTTPS 8443 on the Cikarang FortiGate to the internet and onboard its logs to the SOC (TS9).',
    'Alert on new admin accounts and configuration changes on all FortiGates, including the Cikarang pair (TS9).'
  );
  p.summary.monitoringPriorities = p.summary.monitoringPriorities.filter((x) => !x.startsWith('Switch on the LSASS'));

  p.organisation.attributes = p.organisation.attributes.map((a) =>
    a.attribute === 'Footprint' ? { ...a, detail: '120 stores in Java and Bali; head office and data room in Bandung; distribution centre in Cikarang (since 1 Dec 2026)' } : a.attribute === 'Key systems' ? { ...a, detail: `${a.detail}, warehouse management system (WMS), cold-storage controllers` } : a
  );
  p.organisation.attributes.push({ attribute: 'Logistics', detail: 'Cikarang distribution centre supplies all stores; frozen and chilled goods in vendor-managed cold rooms', sources: [] });
  p.organisation.traits.push({ title: 'New site, not yet monitored', description: 'The Cikarang distribution centre went live before its firewall logs were connected to the SOC.' });

  p.crownJewels.intro = 'The systems and data whose loss would hurt Garuda Retail most, from the network diagram rev 3 (with the Cikarang distribution centre) and the notes.';
  p.crownJewels.items = p.crownJewels.items.map((c) =>
    c.id === 'CJ4' ? { ...c, whyItMatters: 'Prices, stock, POS configuration and store replenishment', impact: 'Stores cannot sell or restock', location: 'SAP Business One and POS management server, Bandung; WMS interface to Cikarang' } : c
  );
  p.crownJewels.items.push({ id: 'CJ7', asset: 'Warehouse management and cold chain', whyItMatters: 'Every store is replenished from Cikarang; frozen and chilled stock depends on the cold-room controllers', impact: 'Empty shelves within days; spoiled stock and food-safety risk if temperatures are changed', location: 'WMS and controllers, Cikarang DC (Server VLAN 120, OT VLAN 130)', sources: [] });

  p.attackSurface.items.unshift({ area: 'Cikarang FortiGate 100F admin interface', exposure: 'HTTPS 8443 open to the internet for the cold-storage vendor; no logs to the SOC', whyItMatters: 'FortiOS admin and SSL-VPN flaws are regularly exploited; nobody would see the attack', sources: [S.kev] });
  p.attackSurface.items.push({ area: 'Cold-storage vendor SSL-VPN', exposure: 'Vendor account on the Cikarang FortiGate reaches the OT VLAN', whyItMatters: 'A compromised vendor reaches the cold-room controllers directly', sources: [] });
  p.attackSurface.items = p.attackSurface.items.map((a) => (a.area === 'Store SD-WAN firewalls' ? { ...a, whyItMatters: 'Not all store firewalls, and not the new Cikarang FortiGate, send logs to the SOC' } : a));

  p.scenarios.items = p.scenarios.items.map((s) =>
    s.id === 'TS2'
      ? { ...s, scenario: 'A ransomware affiliate logs in to GlobalProtect with stolen credentials, takes over Active Directory, deletes the Veeam backups, and encrypts the ERP, POS management, file servers and the Cikarang WMS.', crownJewels: ['CJ3', 'CJ4', 'CJ6', 'CJ7'] }
      : s
  );
  p.scenarios.items.push({
    id: 'TS9',
    scenario: 'An attacker exploits the internet-facing admin interface of the Cikarang FortiGate, which the SOC cannot see, adds an admin account, reaches the WMS and the cold-room controllers, and encrypts the WMS or changes cold-room temperatures.',
    crownJewels: ['CJ7'],
    techniques: [
      { id: 'T1190', logsToOnboard: 'FortiGate (Cikarang)' },
      { id: 'T1136.001', logsToOnboard: 'FortiGate (Cikarang)' },
      { id: 'T1021.001', logsToOnboard: 'Windows AD, Sysmon' },
      { id: 'T0831', logsToOnboard: 'OT / BMS' },
      { id: 'T1486', logsToOnboard: 'Defender for Endpoint' }
    ],
    likelihood: 'H',
    impact: 'H',
    rating: 'critical',
    sources: [S.kev, IO.documents, IO.assets]
  });

  p.useCases.items = p.useCases.items.map((u) => (u.id === 'UC2' ? { ...u, useCase: 'VPN and firewall login anomalies and edge exploitation', scenarios: ['TS2', 'TS9'], logsToOnboard: 'FortiGate (Cikarang)' } : u));
  p.useCases.items.splice(2, 0, { id: 'UC9', useCase: 'Internet access to firewall admin interfaces', scenarios: ['TS9'], primaryLogSources: 'FortiGate, Palo Alto', logsReceived: ['PAN_FIREWALL'], logsToOnboard: 'FortiGate (Cikarang)', wave: 1, sources: [IO.documents, IO.assets] });
  p.insideOut!.items.splice(1, 0, {
    finding: 'The rev 3 diagram shows the Cikarang FortiGate (FW-CKR-01) and the WMS, but neither is in the asset inventory and no log source is registered for the site.',
    implication: 'The new distribution centre is invisible to the SOC: TS9 has no detection until its firewall logs are onboarded.',
    sources: [IO.documents, IO.assets]
  });

  p.workshop.questions = p.workshop.questions.filter((q) => !q.startsWith('Which store firewalls'));
  p.workshop.questions.unshift(
    'Can admin HTTPS 8443 on the Cikarang FortiGate be closed to the internet and reached only over the HQ VPN?',
    'When will the Cikarang FortiGate send its logs to the SOC, and is a second unit (HA pair) planned?',
    'How does the cold-storage vendor connect, with which account, and can it reach anything but the cold-room controllers?',
    'Which firewalls, at stores and in Cikarang, send logs to the SOC today?'
  );
  return p;
};

export const V2_SUMMARIES: Record<string, string> = {
  summary: 'The top threats and monitoring priorities now include the Cikarang distribution centre and its exposed, unmonitored FortiGate admin interface shown in the rev 3 diagram.',
  insideOut: 'The rev 3 diagram shows a firewall and a WMS at Cikarang that are missing from the asset inventory, so the site is a new blind spot.',
  organisation: 'Network diagram rev 3 and the note add the Cikarang distribution centre (live 1 December 2026), so the footprint, key systems and traits are updated.',
  crownJewels: 'The rev 3 diagram shows the WMS and the cold-room controllers that replenish every store, so a new crown jewel is added and CJ4 now includes replenishment.',
  attackSurface: 'The rev 3 diagram and the note show a FortiGate 100F with admin HTTPS 8443 open to the internet and no logs to the SOC, plus a vendor SSL-VPN into the OT VLAN.',
  scenarios: 'The exposed, unmonitored Cikarang FortiGate adds a scenario (TS9), and ransomware (TS2) now also reaches the WMS.',
  useCases: 'Onboarding the Cikarang FortiGate logs joins wave 1, with a use case for internet access to firewall admin interfaces.',
  workshop: 'The new site raises questions on closing admin 8443 to the internet, when its logs will reach the SOC, and how the cold-storage vendor connects.',
  attackMap: 'Redrawn from the rev 3 diagram: the Cikarang edge, server and OT zones are added, with the TS9 path and TS2 now reaching the WMS.'
};

export const ATTACK_MAP_V2 = (): IAttackMap => {
  const m = clone(ATTACK_MAP_V1);
  m.diagram = `${DIAGRAM_V2} (rev 3, 2 December 2026)`;
  m.note = 'Drawn from the rev 3 network diagram with the Cikarang distribution centre. The Cikarang FortiGate (FW-CKR-01) sends no logs to the SOC yet and has admin HTTPS 8443 open to the internet; it is a single unit, not an HA pair.';
  const at = m.zones.findIndex((z) => z.id === 'store-edge');
  m.zones.splice(at, 0, { id: 'ckr-edge', name: 'Cikarang DC firewall edge', kind: 'edge' }, { id: 'ckr-servers', name: 'Cikarang Server VLAN 120', kind: 'site' }, { id: 'ckr-ot', name: 'Cikarang OT VLAN 130 (cold rooms)', kind: 'ot' });
  m.nodes.splice(5, 0, node('coldchain-vendor', 'outside', 'Cold-storage vendor', 'SSL-VPN to the OT VLAN', 'partner', { logsToSoc: 'no' }));
  m.nodes.push(
    node('ckrfw', 'ckr-edge', 'FW-CKR-01', 'FortiGate 100F, SSL-VPN, admin HTTPS 8443 open', 'firewall', { exposed: true, logsToSoc: 'no' }),
    node('wms', 'ckr-servers', 'WMS application and DB', 'Warehouse management for 120 stores', 'server', { crownJewels: ['CJ7'], logsToSoc: 'unknown' }),
    node('scanners', 'ckr-servers', 'Handheld scanners (x60)', 'Android, warehouse Wi-Fi', 'mobile', { logsToSoc: 'no' }),
    node('coldctl', 'ckr-ot', 'Cold-room controllers (x14)', 'Temperature and defrost control', 'ot', { crownJewels: ['CJ7'], logsToSoc: 'no' }),
    node('bms', 'ckr-ot', 'BMS workstation BMS-CKR-01', 'Windows 10, vendor software', 'workstation', { logsToSoc: 'no' })
  );
  m.links.push(
    { from: 'ckrfw', to: 'pafw', label: 'IPsec to HQ' },
    { from: 'ckrfw', to: 'wms', label: '' },
    { from: 'ckrfw', to: 'bms', label: '' },
    { from: 'wms', to: 'erp', label: 'stock API' },
    { from: 'bms', to: 'coldctl', label: 'Modbus' },
    { from: 'coldchain-vendor', to: 'ckrfw', label: 'SSL-VPN' },
    { from: 'scanners', to: 'wms', label: '' }
  );
  m.paths = m.paths.map((p) =>
    p.scenarioId === 'TS2'
      ? { ...p, steps: [...p.steps.slice(0, 4), { from: 'dc', to: 'erp', action: 'Pushes the ransomware with a group policy to the ERP, POS management and file servers.', techniques: ['T1484.001', 'T1486'] }, { from: 'dc', to: 'wms', action: 'Reaches the Cikarang WMS over the IPsec tunnel and encrypts it, stopping store replenishment.', techniques: ['T1021.001', 'T1486'] }] }
      : p
  );
  m.paths.push({
    scenarioId: 'TS9',
    steps: [
      { from: 'attacker', to: 'ckrfw', action: 'Exploits the FortiGate admin interface on HTTPS 8443 from the internet; no logs reach the SOC.', techniques: ['T1190'] },
      { from: 'ckrfw', to: 'ckrfw', action: 'Adds a local admin account and an SSL-VPN user to keep access.', techniques: ['T1136.001'] },
      { from: 'ckrfw', to: 'bms', action: 'Connects to the BMS workstation over RDP with the vendor’s shared password.', techniques: ['T1021.001', 'T1078'] },
      { from: 'bms', to: 'coldctl', action: 'Changes cold-room set points through the BMS software.', techniques: ['T0831'] },
      { from: 'ckrfw', to: 'wms', action: 'Reaches the WMS and encrypts it, stopping store replenishment.', techniques: ['T1486'] }
    ]
  });
  return m;
};

// ===================== Runs =====================

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Text of the preset with the company name the user typed.
const rename = <T>(value: T, company: string): T =>
  company && company !== COMPANY ? (JSON.parse(JSON.stringify(value).split(COMPANY).join(company.replace(/["\\]/g, ''))) as T) : value;

type ModelRow = Awaited<ReturnType<typeof prisma.tiThreatModels.findUniqueOrThrow>>;

const storedNames = (raw: string | null): string[] => {
  try {
    return (JSON.parse(raw ?? '[]') as { name: string }[]).map((f) => f.name);
  } catch {
    return [];
  }
};

const compareClient = async (model: ModelRow): Promise<{ id: string; name: string; logTypes: string[] } | null> => {
  if (!model.compareLogs || !model.customerId) return null;
  const customer = await prisma.customers.findFirst({ select: { id: true, name: true, assets: { select: { logType: true }, where: { deletedAt: null } } }, where: { id: model.customerId } });
  return customer ? { id: customer.id, name: customer.name, logTypes: [...new Set(customer.assets.map((a) => a.logType).filter((l): l is string => !!l))].sort() } : null;
};

const authorOf = async (userId: string | null): Promise<string | undefined> => {
  if (!userId) return undefined;
  const u = await prisma.users.findUnique({ where: { id: userId }, select: { name: true, username: true } });
  return u ? u.name?.trim() || u.username || undefined : undefined;
};

export const buildDemoProfile = async (
  draft: IThreatProfileDraft,
  options: {
    company: string;
    client: { id: string; name: string; logTypes: string[] } | null;
    attackMap?: IAttackMap;
    author?: string;
    files: string[];
    notes?: string | null;
    date?: Date;
  }
): Promise<IThreatProfile> => {
  const named = rename(draft, options.company);
  const received = new Map((options.client?.logTypes ?? []).map((l) => [l.toLowerCase(), l]));
  named.useCases.items = named.useCases.items.map((u) => ({
    ...u,
    logsReceived: options.client ? u.logsReceived.map((l) => received.get(l.toLowerCase())).filter((l): l is string => !!l) : []
  }));
  return {
    ...named,
    ...(options.attackMap ? { attackMap: rename(options.attackMap, options.company) } : { attackMapNote: 'No architecture or network diagram was uploaded, so no attack map was drawn. Refine the threat model with a diagram to get one.' }),
    evidence: await gatherInsideOut({ customerId: options.client?.id ?? null, fileNames: options.files, notes: options.notes ?? null }),
    version: 2,
    title: `Cyber Threat Profile — ${options.company}`,
    date: (options.date ?? new Date()).toISOString(),
    coverage: await computeCoverage(named, options.client),
    useCaseStatus: computeUseCaseStatus(named, options.client ? options.client.logTypes : null),
    meta: {
      provider: 'Demo',
      model: 'sample data',
      webSearch: 'skipped',
      webSearchNote: 'Sample run in the demo workspace: prepared data, no AI and no web search.',
      ...(options.author && { author: options.author }),
      ...(options.client && { comparedClient: options.client.name, clientLogTypes: options.client.logTypes }),
      ...(options.files.length && { filesUsed: options.files })
    }
  };
};

// First version. Returns false when the run is not the sample (then the real
// AI path runs).
export const runDemoThreatModel = async (model: ModelRow): Promise<boolean> => {
  if (model.demoPreset !== DEMO_PRESET_KEY) return false;
  const files = storedNames(model.files);
  // A file of the user's own: the real AI reads it.
  if (files.some((f) => f !== DIAGRAM_V1 && f !== DIAGRAM_V2)) return false;
  if (model.searchWeb) {
    await prisma.tiThreatModels.update({ where: { id: model.id }, data: { status: 'researching' } });
    await wait(8000);
  }
  await prisma.tiThreatModels.update({ where: { id: model.id }, data: { status: 'profiling' } });
  await wait(5000);
  await prisma.tiThreatModels.update({ where: { id: model.id }, data: { status: 'drafting' } });
  await wait(10000);
  const v2 = files.includes(DIAGRAM_V2) || (model.notes ?? '').includes('Cikarang');
  const profile = await buildDemoProfile(v2 ? PROFILE_V2() : PROFILE_V1, {
    company: model.company,
    client: await compareClient(model),
    attackMap: files.includes(DIAGRAM_V2) ? ATTACK_MAP_V2() : files.includes(DIAGRAM_V1) ? ATTACK_MAP_V1 : undefined,
    author: await authorOf(model.createdById),
    files,
    notes: model.notes
  });
  if (model.rootId && model.refineMode === 'full') {
    const { versionChanges } = await import('@/utils/threat-model-versions');
    const changes = await versionChanges(model, profile);
    if (changes) profile.changes = changes;
  }
  await prisma.tiThreatModels.update({ where: { id: model.id }, data: { status: 'done', result: JSON.stringify(profile), error: null, finishedAt: new Date() } });
  return true;
};

// Refinement of the sample with the prepared diagram and/or note. Returns false
// when it is something else (then the real AI path runs).
export const runDemoRefine = async (model: ModelRow, prev: IThreatProfile, prevVersion: number): Promise<boolean> => {
  const newFiles = (() => {
    try {
      return JSON.parse(model.newFiles ?? '[]') as string[];
    } catch {
      return [];
    }
  })();
  const prepared = newFiles.includes(DIAGRAM_V2) || (model.refineNote ?? '').includes('Cikarang');
  const others = newFiles.filter((n) => n !== DIAGRAM_V2);
  const alreadyV2 = prev.scenarios.items.some((s) => s.id === 'TS9');
  if (model.demoPreset !== DEMO_PRESET_KEY || !prepared || others.length || alreadyV2) return false;
  await prisma.tiThreatModels.update({ where: { id: model.id }, data: { status: 'profiling' } });
  await wait(4000);
  await prisma.tiThreatModels.update({ where: { id: model.id }, data: { status: 'drafting' } });
  await wait(9000);
  const { buildChanges } = await import('@/utils/threat-model-versions');
  const files = storedNames(model.files);
  const profile = await buildDemoProfile(PROFILE_V2(), {
    company: model.company,
    client: await compareClient(model),
    attackMap: newFiles.includes(DIAGRAM_V2) ? ATTACK_MAP_V2() : prev.attackMap,
    author: await authorOf(model.createdById),
    files,
    notes: model.notes
  });
  profile.title = prev.title;
  profile.changes = buildChanges(prev, profile, {
    fromVersion: prevVersion,
    mode: 'refine',
    summaries: rename(V2_SUMMARIES, model.company),
    addedFiles: newFiles,
    note: !!model.refineNote
  });
  await prisma.tiThreatModels.update({ where: { id: model.id }, data: { status: 'done', result: JSON.stringify(profile), error: null, finishedAt: new Date() } });
  return true;
};
