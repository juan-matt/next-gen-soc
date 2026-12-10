// Credentials must not travel in clear over the internet: a URL (or host) that
// receives an API key, token or password must use https / TLS. Plain http is
// accepted only for hosts on the same machine or private network (localhost,
// Docker service names, 10/8, 172.16/12, 192.168/16, *.internal / *.local).

export const isPrivateHost = (host: string): boolean => {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;
  if (!h.includes('.') && !h.includes(':')) return true; // single-label name: a Docker / LAN service
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return /^f[cd][0-9a-f]{2}:/.test(h); // IPv6 unique local
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
};

// null when the URL is fine to send a credential to, else the reason.
export const insecureUrlReason = (raw: string, label: string): string | null => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return `${label} must be a full https URL.`;
  }
  if (url.protocol === 'https:') return null;
  if (url.protocol === 'http:' && isPrivateHost(url.hostname)) return null;
  if (url.protocol === 'http:') return `${label} must use https: the API key / token would be sent unencrypted (http is only allowed for internal hosts).`;
  return `${label} must be a full https URL.`;
};
