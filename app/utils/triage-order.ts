// Which entities of a case the AI triage searches first (Playbook settings).
// Shared by the server and the settings page: no server-only imports here.

// Entity kinds in a priority list. Public and internal IPs are separate.
export type EntityOrderKey = 'sha256' | 'sha1' | 'md5' | 'url' | 'domain' | 'ip' | 'email' | 'user' | 'hostname' | 'ip_internal';

export const ENTITY_ORDER_LABEL: Record<EntityOrderKey, string> = {
  sha256: 'SHA256 hash',
  sha1: 'SHA1 hash',
  md5: 'MD5 hash',
  url: 'URL',
  domain: 'Domain',
  ip: 'Public IP',
  email: 'Email address',
  user: 'User',
  hostname: 'Hostname',
  ip_internal: 'Internal IP'
};

// The order used before this setting existed.
export const DEFAULT_ENTITY_ORDER: EntityOrderKey[] = ['sha256', 'sha1', 'md5', 'url', 'domain', 'ip', 'email', 'user', 'hostname', 'ip_internal'];

const KEYS = new Set<string>(DEFAULT_ENTITY_ORDER);

// Known keys only, no duplicates; missing keys are added at the end in the default order.
export const cleanEntityOrder = (value: unknown): EntityOrderKey[] => {
  const given = (Array.isArray(value) ? value : []).filter((k): k is EntityOrderKey => typeof k === 'string' && KEYS.has(k));
  const unique = [...new Set(given)];
  return [...unique, ...DEFAULT_ENTITY_ORDER.filter((k) => !unique.includes(k))];
};

// 'custom': the order set in Playbook settings. 'by-alert': the order of the
// alert type (matched on the rule name, description and product), else the custom order.
export type EntityOrderMode = 'custom' | 'by-alert';

export interface IAlertTypeProfile {
  id: string;
  name: string;
  match: RegExp;
  keywords: string; // shown in the settings page
  order: EntityOrderKey[];
}

// First match wins, so the more specific types come first.
export const ALERT_TYPE_PROFILES: IAlertTypeProfile[] = [
  {
    id: 'phishing',
    name: 'Phishing / email',
    match: /phish|spoof|\bbec\b|spam|mail|o365_mail|exchange|attachment|sender|recipient/i,
    keywords: 'phish, spoof, BEC, spam, mail, Exchange, attachment, sender',
    order: ['email', 'user', 'url', 'domain', 'ip', 'sha256', 'sha1', 'md5', 'hostname', 'ip_internal']
  },
  {
    id: 'identity',
    name: 'Identity / sign-in',
    match: /login|logon|sign[-_ ]?in|brute|password|credential|\bmfa\b|2fa|impossible[-_ ]travel|account|privilege|kerberos|okta|azure[-_ ]?ad|entra/i,
    keywords: 'login, sign-in, brute force, password, credential, MFA, impossible travel, account, privilege, Kerberos',
    order: ['user', 'email', 'ip', 'hostname', 'ip_internal', 'domain', 'url', 'sha256', 'sha1', 'md5']
  },
  {
    id: 'malware',
    name: 'Malware / endpoint',
    match: /malware|ransom|trojan|virus|worm|backdoor|\bedr\b|defender|crowdstrike|sentinelone|process|powershell|cmd\.exe|execution|payload|dropper|persistence|lsass|mimikatz/i,
    keywords: 'malware, ransomware, trojan, EDR, Defender, process, PowerShell, execution, payload, persistence',
    order: ['sha256', 'sha1', 'md5', 'hostname', 'user', 'url', 'domain', 'ip', 'ip_internal', 'email']
  },
  {
    id: 'network',
    name: 'Network / C2',
    match: /\bc2\b|command[-_ ]and[-_ ]control|beacon|\bdns\b|tunnel|firewall|traffic|port[-_ ]?scan|scan|exfil|proxy|\bids\b|\bips\b|tor\b|botnet|lateral/i,
    keywords: 'C2, beacon, DNS, tunnel, firewall, traffic, scan, exfiltration, proxy, IDS/IPS, Tor, botnet, lateral',
    order: ['ip', 'domain', 'url', 'hostname', 'ip_internal', 'user', 'sha256', 'sha1', 'md5', 'email']
  },
  {
    id: 'web',
    name: 'Web attack',
    match: /\bweb\b|\bwaf\b|sql[-_ ]?i|injection|\bxss\b|http|exploit|webshell|path[-_ ]traversal|\brce\b/i,
    keywords: 'web, WAF, SQL injection, XSS, HTTP, exploit, webshell, path traversal, RCE',
    order: ['ip', 'url', 'domain', 'hostname', 'ip_internal', 'user', 'sha256', 'sha1', 'md5', 'email']
  }
];

export const alertTypeOf = (text: string): IAlertTypeProfile | null =>
  ALERT_TYPE_PROFILES.find((p) => p.match.test(text)) ?? null;

// How the AI triage checks external IPs, domains and URLs with the IOC check
// (Other > IOC Check). 'quick': sources AgenticSOC already holds (downloaded
// feeds, AgenticSOC threat intel). 'deep': also public services that receive the value.
export type IocCheckMode = 'quick' | 'deep';
