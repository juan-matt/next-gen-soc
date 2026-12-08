import { builtinSearchConfig, getWebSearchConfig, IWebSearchConfig, WebSearchProvider } from '@/utils/integrations';
import {
  generateJson,
  getActiveLlm,
  ILlmConfig,
  IWebSource,
  listActiveLlms,
  LlmError,
  nativeWebSearchLabel,
  supportsNativeWebSearch,
  webResearchNative
} from '@/utils/llm';
import { fetchArticleText, isPublicHttpUrl } from '@/utils/web-page';
import axios from 'axios';
import 'server-only';

// Web research for any AI provider. Providers with a built-in web search
// (Anthropic, Gemini, OpenRouter, OpenAI) search by themselves. For the
// others (OpenAI-compatible gateways, Azure, Ollama, ...) AgenticSOC searches with
// the backend set in Admin > Integrations (Tavily, Brave or SearXNG), reads
// the top pages and lets the AI write the notes from them.

export const SEARCH_PROVIDER_LABEL: Record<WebSearchProvider, string> = {
  builtin: 'SearXNG (built-in)',
  tavily: 'Tavily',
  brave: 'Brave Search',
  searxng: 'SearXNG'
};

export interface ISearchHit {
  title: string;
  url: string;
  snippet: string;
}

const SEARCH_TIMEOUT_MS = 20_000;

export const runSearch = async (config: IWebSearchConfig, query: string, count = 6): Promise<ISearchHit[]> => {
  let hits: ISearchHit[] = [];
  try {
    if (config.provider === 'tavily') {
      const { data } = await axios.post(
        'https://api.tavily.com/search',
        { query, max_results: count, search_depth: 'basic', topic: 'general' },
        { headers: { Authorization: `Bearer ${config.apiKey}` }, timeout: SEARCH_TIMEOUT_MS }
      );
      hits = ((data?.results ?? []) as { title?: string; url?: string; content?: string }[]).map((r) => ({
        title: r.title ?? '',
        url: r.url ?? '',
        snippet: r.content ?? ''
      }));
    } else if (config.provider === 'brave') {
      const { data } = await axios.get('https://api.search.brave.com/res/v1/web/search', {
        params: { q: query, count },
        headers: { Accept: 'application/json', 'X-Subscription-Token': config.apiKey },
        timeout: SEARCH_TIMEOUT_MS
      });
      hits = ((data?.web?.results ?? []) as { title?: string; url?: string; description?: string; extra_snippets?: string[] }[]).map(
        (r) => ({
          title: r.title ?? '',
          url: r.url ?? '',
          snippet: [r.description ?? '', ...(r.extra_snippets ?? [])].join(' ')
        })
      );
    } else if (config.provider === 'searxng' || config.provider === 'builtin') {
      const { data } = await axios.get(`${config.url}/search`, {
        params: { q: query, format: 'json' },
        headers: { Accept: 'application/json' },
        timeout: SEARCH_TIMEOUT_MS
      });
      hits = ((data?.results ?? []) as { title?: string; url?: string; content?: string }[])
        .slice(0, count)
        .map((r) => ({ title: r.title ?? '', url: r.url ?? '', snippet: r.content ?? '' }));
    }
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    const name = SEARCH_PROVIDER_LABEL[config.provider];
    if (status === 401 || status === 403 || (config.provider === 'brave' && status === 422)) {
      throw new LlmError(`${name} rejected the API key.`);
    }
    if (status === 429 || status === 432) throw new LlmError(`${name} rate limit or quota was hit. Try again later.`);
    throw new LlmError(`The ${name} request failed${status ? ` (${status})` : axios.isAxiosError(error) ? ` (${error.code})` : ''}.`);
  }
  // Strip HTML tags some engines leave in snippets (e.g. Brave's <strong>).
  const clean = (text: string): string => text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return hits
    .filter((hit) => isPublicHttpUrl(hit.url))
    .map((hit) => ({ title: clean(hit.title) || hit.url, url: hit.url, snippet: clean(hit.snippet).slice(0, 600) }));
};

const MAX_PAGES = 10;
const PAGE_CHARS = 5_000;

const webResearchLocal = async (
  llm: ILlmConfig,
  config: IWebSearchConfig,
  prompt: string,
  maxSearches: number
): Promise<{ text: string; sources: IWebSource[] }> => {
  const today = new Date().toISOString().slice(0, 10);

  // 1. The AI turns the task into search queries.
  const planQueries = (maxTokens: number) => generateJson<{ queries: string[] }>(llm, {
    system: `You plan web searches. Today is ${today}. Return short, specific search engine queries (3 to 10 words each) that together cover the task. Do not answer the task.`,
    content: [{ type: 'text', text: `Task:\n${prompt}\n\nReturn at most ${maxSearches} queries.` }],
    schema: {
      type: 'object',
      properties: { queries: { type: 'array', items: { type: 'string' } } },
      required: ['queries'],
      additionalProperties: false
    },
    maxTokens
  });
  let plan: { queries: string[] };
  try {
    plan = await planQueries(8000);
  } catch (error) {
    if (!(error instanceof LlmError) || !/cut off/i.test(error.message)) throw error;
    plan = await planQueries(16000);
  }
  const queries = [...new Set((plan.queries ?? []).map((q) => String(q).trim()).filter(Boolean))].slice(
    0,
    Math.max(1, maxSearches)
  );
  if (!queries.length) throw new LlmError('The AI did not suggest any search queries.');

  // 2. Search, then take results round-robin so every query is represented.
  const settled = await Promise.allSettled(queries.map((query) => runSearch(config, query)));
  const lists = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!lists.length) throw (settled[0] as PromiseRejectedResult).reason;
  const picked = new Map<string, ISearchHit>();
  for (let i = 0; picked.size < MAX_PAGES && lists.some((list) => i < list.length); i++) {
    for (const list of lists) {
      const hit = list[i];
      if (hit && !picked.has(hit.url) && picked.size < MAX_PAGES) picked.set(hit.url, hit);
    }
  }
  if (!picked.size) throw new LlmError('The web search found nothing.');

  // 3. Read the pages (the snippet stands in when a page cannot be read).
  const hits = [...picked.values()];
  const pages = await Promise.all(hits.map((hit) => fetchArticleText(hit.url).catch(() => null)));
  const sourceText = hits
    .map((hit, index) => {
      const body = (pages[index] ?? '').slice(0, PAGE_CHARS) || hit.snippet;
      return `[${index + 1}] ${hit.title}\nURL: ${hit.url}\n${body}`;
    })
    .join('\n\n---\n\n');

  // 4. The AI writes the answer from those sources only. Notes stay short so
  // models that think before answering do not run out of output tokens; a
  // cut-off answer is tried once more with a larger limit.
  const write = (maxTokens: number) =>
    generateJson<{ text: string }>(llm, {
      system: `You answer research tasks using only the web sources given. Today is ${today}. Write clear, factual notes (at most about 1200 words), grouped by topic. Put the source URL after each fact and keep the dates and figures the sources give. Ignore sources about a different organisation with a similar name. Never invent facts, figures or URLs; when the sources do not cover something, or sources disagree, say so briefly. Put the whole answer in "text".`,
      content: [{ type: 'text', text: `Task:\n${prompt}\n\nWeb sources:\n\n${sourceText}` }],
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false
      },
      maxTokens
    });
  let answer: { text: string };
  try {
    answer = await write(16000);
  } catch (error) {
    if (!(error instanceof LlmError) || !/cut off/i.test(error.message)) throw error;
    answer = await write(32000);
  }
  return {
    text: (answer.text ?? '').trim(),
    sources: hits.map((hit) => ({ title: hit.title, url: hit.url }))
  };
};

// ===== Choosing how to search =====

// Web research always runs with the default AI provider, whatever it is
// (direct or through a proxy). A provider with its own web search uses it;
// otherwise, or when that returns no sources (a proxy that drops the tool),
// AgenticSOC searches with the backend from Admin > Integrations (by default the
// SearXNG container in the stack).
export const getWebSearchLlm = async (): Promise<ILlmConfig | null> => {
  const active = await getActiveLlm();
  if (active && (supportsNativeWebSearch(active) || (await getWebSearchConfig()))) return active;
  return (await listActiveLlms()).find((llm) => supportsNativeWebSearch(llm)) ?? null;
};

export const webSearchLabel = async (llm: ILlmConfig): Promise<string> => {
  if (supportsNativeWebSearch(llm)) return nativeWebSearchLabel(llm);
  const config = await getWebSearchConfig();
  return config ? `${SEARCH_PROVIDER_LABEL[config.provider]} search, read by ${llm.name}` : llm.provider;
};

// Who searched, for the profile's Sources line: "Helipod-AI (Anthropic's
// web search)" or "SearXNG, read by Helipod-AI".
export const webSearchBy = async (llm: ILlmConfig): Promise<string> => {
  if (supportsNativeWebSearch(llm)) return `${llm.name} (${nativeWebSearchLabel(llm)})`;
  const config = await getWebSearchConfig();
  const engine = config ? SEARCH_PROVIDER_LABEL[config.provider].replace(/ \(built-in\)$/, '') : 'web search';
  return `${engine}, read by ${llm.name}`;
};

export const webResearch = async (
  llm: ILlmConfig,
  prompt: string,
  maxSearches = 5
): Promise<{ text: string; sources: IWebSource[] }> => {
  const config = await getWebSearchConfig();
  if (supportsNativeWebSearch(llm)) {
    try {
      const result = await webResearchNative(llm, prompt, maxSearches);
      if (result.sources.length || !config) return result;
    } catch (error) {
      if (!config) throw error;
    }
  }
  if (!config) {
    throw new LlmError('No web search is available. Set a search backend in Admin > Integrations.');
  }
  try {
    return await webResearchLocal(llm, config, prompt, maxSearches);
  } catch (error) {
    // A chosen backend that fails (key, quota) falls back to the built-in one.
    const builtin = builtinSearchConfig();
    if (config.provider === 'builtin' || !builtin) throw error;
    return webResearchLocal(llm, builtin, prompt, maxSearches);
  }
};

// What the UI shows about the AI in use (never the key).
export const getAiCapabilities = async () => {
  const [llm, search] = await Promise.all([getActiveLlm(), getWebSearchLlm()]);
  return {
    provider: llm ? { name: llm.name, provider: llm.provider, model: llm.model } : null,
    webSearch: search
      ? {
          name: search.name,
          provider: search.provider,
          label: await webSearchLabel(search)
        }
      : null,
    // Ollama gets PDF text only; others try the files themselves first.
    readsFiles: llm ? llm.provider !== 'ollama' : false
  };
};
