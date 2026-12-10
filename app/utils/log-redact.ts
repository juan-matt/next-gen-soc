// Keeps secrets out of container logs. HTTP client errors (axios, gaxios,
// fetch wrappers) carry the request config, including Authorization / AppKey
// / API key headers; printing the object would write them to the log. Every
// console.* argument that looks like such an error is replaced by a short
// summary (message, method, URL without query, status), and header-like
// "key: value" text is masked. Installed once in the Next.js server
// (instrumentation.ts) and in the express service (demc-express/main.ts).

const SECRET_TEXT =
  /((?:authorization|appkey|x-api-key|api[-_]?key|x-xdr-auth-id|apitoken|private_key|client_secret|password|token)["']?\s*[:=]\s*["']?)(?:bearer\s+|apitoken\s+|basic\s+)?[^\s"',}]{6,}/gi;

const maskText = (text: string): string => text.replace(SECRET_TEXT, '$1[redacted]');

const urlNoQuery = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  try {
    const u = new URL(raw);
    return `${u.origin}${u.pathname}`;
  } catch {
    return raw.split('?')[0];
  }
};

type AnyRecord = Record<string, unknown>;

const summarise = (value: unknown, depth = 0): unknown => {
  if (typeof value === 'string') return maskText(value);
  if (!value || typeof value !== 'object' || depth > 2) return value;
  const v = value as AnyRecord;
  const config = v.config as AnyRecord | undefined;
  const response = v.response as AnyRecord | undefined;
  if (config && typeof config === 'object' && ('headers' in config || 'url' in config)) {
    const method = String(config.method ?? '').toUpperCase();
    const url = urlNoQuery(config.baseURL && config.url && !String(config.url).startsWith('http') ? `${String(config.baseURL).replace(/\/+$/, '')}/${String(config.url).replace(/^\/+/, '')}` : config.url);
    const status = response?.status ?? v.status ?? '';
    const data = response?.data;
    const detail = data && typeof data === 'object' ? JSON.stringify(data).slice(0, 300) : typeof data === 'string' ? data.slice(0, 300) : '';
    return `${String(v.name ?? 'HttpError')}: ${maskText(String(v.message ?? ''))} [${method} ${url}${status ? ` -> ${status}` : ''}]${detail ? ` ${maskText(detail)}` : ''}`;
  }
  if (value instanceof Error) {
    const out = `${value.name}: ${maskText(value.message)}`;
    const cause = (value as Error & { cause?: unknown }).cause;
    return cause ? `${out} (cause: ${String(summarise(cause, depth + 1))})` : `${out}\n${maskText(value.stack?.split('\n').slice(1, 6).join('\n') ?? '')}`;
  }
  return value;
};

let installed = false;
export const installLogRedaction = (): void => {
  if (installed) return;
  installed = true;
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]): void => original(...args.map((a) => summarise(a)));
  }
};
