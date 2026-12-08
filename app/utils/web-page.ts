import { toPlainText } from '@/utils/news';
import 'server-only';

// Fetching public web pages (articles, search results) as plain text.

const PRIVATE_HOST =
  /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?f[cd][0-9a-f]{2}:)/i;

// Only public http(s) hosts: blocks localhost, private ranges and
// single-label hostnames such as Docker service names.
export const isPublicHttpUrl = (raw: string): boolean => {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname;
    if (!host.includes('.') && !host.includes(':')) return false;
    return !PRIVATE_HOST.test(host);
  } catch {
    return false;
  }
};

export const fetchArticleText = async (link: string): Promise<string | null> => {
  if (!isPublicHttpUrl(link)) return null;
  try {
    const response = await fetch(link, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000)
    });
    if (!response.ok) return null;
    if (!isPublicHttpUrl(response.url || link)) return null;
    const html = (await response.text()).slice(0, 3_000_000);
    const body =
      html.match(/<article[\s\S]*?<\/article>/i)?.[0] ??
      html.match(/<main[\s\S]*?<\/main>/i)?.[0] ??
      html.match(/<body[\s\S]*?<\/body>/i)?.[0] ??
      html;
    const text = toPlainText(
      body
        .replace(/<(nav|header|footer|aside|form|svg|noscript)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<\/(p|div|li|h[1-6]|tr|pre|code|br)>/gi, '\n')
    );
    return text.length > 200 ? text.slice(0, 60_000) : null;
  } catch {
    return null;
  }
};
