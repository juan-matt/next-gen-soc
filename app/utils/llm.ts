import { AiProviderType } from '@/utils/ai';
import { decrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import Anthropic from '@anthropic-ai/sdk';
import 'server-only';

// Thin LLM layer for the Threat Intel features. Uses the provider marked as
// default in Admin > AI Provider. Anthropic goes through the official SDK;
// every other provider through its OpenAI-compatible chat completions API.

export interface ILlmConfig {
  id: string;
  name: string;
  provider: AiProviderType;
  baseUrl: string | null;
  apiKey: string | null;
  model: string;
}

export type LlmContent =
  | { type: 'text'; text: string }
  | { type: 'pdf'; name: string; data: string } // base64
  | { type: 'image'; name: string; mediaType: string; data: string }; // base64

export class LlmError extends Error {}

// Filled by generateJson when files had to be downgraded for the provider.
export interface IGenerateReport {
  skippedFiles: string[];
  pdfAsText: string[];
}

const REQUEST_TIMEOUT_MS = 10 * 60 * 1000;

// Models that accept the server-side refusal fallback (`fallbacks: "default"`).
const FALLBACK_MODELS = [
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5'
];
// Models that accept output_config.effort and the newest web search tool.
const isModernClaude = (model: string): boolean =>
  /^claude-(fable|mythos|opus-5|opus-4-[6-8]|sonnet-5|sonnet-4-6|haiku-5)/.test(
    model
  );

const toConfig = (row: {
  id: string;
  name: string;
  provider: string;
  baseUrl: string | null;
  apiKey: string | null;
  model: string;
}): ILlmConfig => ({
  id: row.id,
  name: row.name,
  provider: row.provider as AiProviderType,
  baseUrl: row.baseUrl,
  apiKey: row.apiKey ? decrypt(row.apiKey) : null,
  model: row.model
});

const PROVIDER_SELECT = {
  id: true,
  name: true,
  provider: true,
  baseUrl: true,
  apiKey: true,
  model: true
} as const;

// Default active provider, else the oldest active one.
export const getActiveLlm = async (): Promise<ILlmConfig | null> => {
  const row =
    (await prisma.aiProviders.findFirst({
      select: PROVIDER_SELECT,
      where: { deletedAt: null, isActive: true, isDefault: true }
    })) ??
    (await prisma.aiProviders.findFirst({
      select: PROVIDER_SELECT,
      where: { deletedAt: null, isActive: true },
      orderBy: { createdAt: 'asc' }
    }));
  return row ? toConfig(row) : null;
};

// Providers with a built-in web search tool: Anthropic, Gemini, OpenRouter
// (an "openai-compatible" provider whose base URL is openrouter.ai) and
// OpenAI itself (api.openai.com, Responses API). Gateways that only look
// like OpenAI usually drop the tool, so they use AgenticSOC's own search instead
// (see web-search.ts).
export const isOpenAiOfficial = (llm: { provider: string; baseUrl: string | null }): boolean => {
  if (llm.provider !== 'openai') return false;
  if (!llm.baseUrl) return true;
  try {
    return new URL(llm.baseUrl).hostname === 'api.openai.com';
  } catch {
    return false;
  }
};

export const supportsNativeWebSearch = (llm: { provider: string; baseUrl: string | null }): boolean =>
  llm.provider === 'anthropic' || llm.provider === 'gemini' || isOpenRouter(llm) || isOpenAiOfficial(llm);

export const nativeWebSearchLabel = (llm: { provider: string; baseUrl: string | null }): string =>
  llm.provider === 'anthropic'
    ? "Anthropic's web search"
    : llm.provider === 'gemini'
      ? 'Google Search (Gemini grounding)'
      : isOpenRouter(llm)
        ? 'OpenRouter web search'
        : isOpenAiOfficial(llm)
          ? "OpenAI's web search"
          : llm.provider;

export const listActiveLlms = async (): Promise<ILlmConfig[]> =>
  (
    await prisma.aiProviders.findMany({
      select: PROVIDER_SELECT,
      where: { deletedAt: null, isActive: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }]
    })
  ).map(toConfig);

export const requireLlm = async (): Promise<ILlmConfig> => {
  const llm = await getActiveLlm();
  if (!llm) {
    throw new LlmError(
      'No active AI provider. Add one in Admin > AI Provider and mark it as default.'
    );
  }
  return llm;
};

const anthropicClient = (llm: ILlmConfig): Anthropic =>
  new Anthropic({
    apiKey: llm.apiKey ?? undefined,
    ...(llm.baseUrl && { baseURL: llm.baseUrl.replace(/\/+$/, '') }),
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 2
  });

const describeError = (error: unknown): string => {
  if (error instanceof Anthropic.AuthenticationError) {
    return 'The AI provider rejected the API key.';
  }
  if (error instanceof Anthropic.RateLimitError) {
    return 'The AI provider rate limit was hit. Try again in a minute.';
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return 'Could not reach the AI provider.';
  }
  if (error instanceof Anthropic.APIError) {
    return `AI provider error ${error.status ?? ''}: ${error.message}`.trim();
  }
  return error instanceof Error ? error.message : 'AI request failed.';
};

const stripFences = (text: string): string =>
  text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

const parseJson = <T>(text: string): T => {
  const cleaned = stripFences(text);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Fall back to the outermost JSON object in the text.
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new LlmError('The AI returned a response that was not valid JSON.');
  }
};

// ===== Structured JSON generation =====

export const generateJson = async <T>(
  llm: ILlmConfig,
  options: {
    system: string;
    content: LlmContent[];
    schema: Record<string, unknown>;
    maxTokens?: number;
    report?: IGenerateReport;
    // false: OpenAI-compatible servers get plain JSON mode (schema in the
    // prompt) instead of strict json_schema, which some servers decode with
    // the keys in alphabetical order.
    strictSchema?: boolean;
  }
): Promise<T> => {
  try {
    if (llm.provider === 'anthropic') {
      return await generateJsonAnthropic<T>(llm, options);
    }
    if (llm.provider === 'gemini') {
      return await generateJsonGemini<T>(llm, options);
    }
    return await generateJsonOpenAi<T>(llm, options);
  } catch (error) {
    if (error instanceof LlmError) throw error;
    throw new LlmError(describeError(error));
  }
};

const generateJsonAnthropic = async <T>(
  llm: ILlmConfig,
  options: {
    system: string;
    content: LlmContent[];
    schema: Record<string, unknown>;
    maxTokens?: number;
  }
): Promise<T> => {
  const client = anthropicClient(llm);
  const useFallback = FALLBACK_MODELS.includes(llm.model);

  const content: Anthropic.Beta.BetaContentBlockParam[] = options.content.map(
    (block): Anthropic.Beta.BetaContentBlockParam => {
      if (block.type === 'pdf') {
        return {
          type: 'document',
          title: block.name,
          source: {
            type: 'base64',
            media_type: 'application/pdf',
            data: block.data
          }
        };
      }
      if (block.type === 'image') {
        return {
          type: 'image',
          source: {
            type: 'base64',
            media_type: block.mediaType as
              | 'image/png'
              | 'image/jpeg'
              | 'image/gif'
              | 'image/webp',
            data: block.data
          }
        };
      }
      return { type: 'text', text: block.text };
    }
  );

  const stream = client.beta.messages.stream({
    model: llm.model,
    max_tokens: options.maxTokens ?? 32000,
    ...(useFallback && {
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default'
    }),
    system: options.system,
    messages: [{ role: 'user', content }],
    output_config: {
      ...(isModernClaude(llm.model) && { effort: 'high' }),
      format: { type: 'json_schema', schema: options.schema }
    }
  });
  const message = await stream.finalMessage();

  if (message.stop_reason === 'refusal') {
    throw new LlmError('The AI declined this request.');
  }
  if (message.stop_reason === 'max_tokens') {
    throw new LlmError('The AI response was cut off (output limit reached).');
  }
  const text = message.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('');
  return parseJson<T>(text);
};

// OpenAI, Azure OpenAI, OpenRouter, other OpenAI-compatible servers and
// Ollama all expose an OpenAI-style chat completions endpoint.
const chatCompletionsUrl = (llm: ILlmConfig): string => {
  const base = llm.baseUrl?.replace(/\/+$/, '') ?? null;
  switch (llm.provider) {
    case 'openai':
      return `${base ?? 'https://api.openai.com/v1'}/chat/completions`;
    case 'gemini':
      return `${base ?? 'https://generativelanguage.googleapis.com/v1beta'}/openai/chat/completions`;
    case 'azure-openai':
      return `${base}/openai/deployments/${encodeURIComponent(llm.model)}/chat/completions?api-version=2024-10-21`;
    case 'ollama':
      return `${base}/v1/chat/completions`;
    default:
      return `${base}/chat/completions`;
  }
};

export const isOpenRouter = (llm: { provider: string; baseUrl: string | null }): boolean => {
  if (llm.provider !== 'openai-compatible' || !llm.baseUrl) return false;
  try {
    const host = new URL(llm.baseUrl).hostname;
    return host === 'openrouter.ai' || host.endsWith('.openrouter.ai');
  } catch {
    return false;
  }
};

// Server messages meaning "this model cannot take images / files".
const UNSUPPORTED_INPUT = /multimodal|image(_url)? (input|content)?.*not (supported|enabled)|not support(ed)? .*(image|vision|file)|does not support (image|vision)|vision.*not (supported|enabled)/i;

class OpenAiHttpError extends LlmError {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

interface IChatResult {
  text: string;
  citations: IWebSource[];
}

// Streams one chat completion and collects the text and any URL citations
// (OpenRouter web search). Streaming keeps long generations from hitting the
// HTTP client's 5-minute header timeout.
const chatStream = async (
  llm: ILlmConfig,
  body: Record<string, unknown>
): Promise<IChatResult> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream'
  };
  if (llm.apiKey) {
    if (llm.provider === 'azure-openai') headers['api-key'] = llm.apiKey;
    else headers.Authorization = `Bearer ${llm.apiKey}`;
  }
  if (isOpenRouter(llm)) headers['X-Title'] = 'AgenticSOC';

  let response: Response;
  try {
    response = await fetch(chatCompletionsUrl(llm), {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: llm.model, ...body, stream: true }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch {
    throw new LlmError('Could not reach the AI provider.');
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let detail = raw.slice(0, 300);
    try {
      const json = JSON.parse(raw);
      detail = json?.error?.message ?? json?.message ?? detail;
    } catch {}
    if (response.status === 401 || response.status === 403) {
      throw new OpenAiHttpError(response.status, 'The AI provider rejected the API key.');
    }
    if (response.status === 402) {
      throw new OpenAiHttpError(402, 'The AI provider account has no credit left.');
    }
    if (response.status === 429) {
      throw new OpenAiHttpError(429, 'The AI provider rate limit was hit. Try again in a minute.');
    }
    throw new OpenAiHttpError(response.status, `AI provider error ${response.status}: ${detail}`);
  }

  const raw = await response.text();
  // A server that ignored stream:true answers with plain JSON.
  if (!raw.trimStart().startsWith('data:') && raw.trimStart().startsWith('{')) {
    const json = JSON.parse(raw) as {
      choices?: {
        message?: { content?: string; annotations?: unknown[] };
        finish_reason?: string;
      }[];
    };
    const choice = json.choices?.[0];
    if (choice?.finish_reason === 'length') {
      throw new LlmError('The AI response was cut off (output limit reached).');
    }
    return {
      text: choice?.message?.content ?? '',
      citations: readCitations(choice?.message?.annotations)
    };
  }

  let text = '';
  let finish: string | null = null;
  const citations: IWebSource[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') continue;
    let chunk: {
      error?: { message?: string };
      choices?: {
        delta?: { content?: string | null; annotations?: unknown[] };
        message?: { annotations?: unknown[] };
        finish_reason?: string | null;
      }[];
    };
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    if (chunk.error) {
      const message = `AI provider error: ${chunk.error.message ?? 'unknown'}`;
      // Some servers (vLLM, SGLang...) refuse images or files inside the
      // stream instead of with an HTTP 400: treat it as a 400 so the caller
      // retries with PDFs as text and images left out.
      if (UNSUPPORTED_INPUT.test(message)) throw new OpenAiHttpError(400, message);
      throw new LlmError(message);
    }
    const choice = chunk.choices?.[0];
    if (!choice) continue;
    if (choice.delta?.content) text += choice.delta.content;
    citations.push(
      ...readCitations(choice.delta?.annotations),
      ...readCitations(choice.message?.annotations)
    );
    if (choice.finish_reason) finish = choice.finish_reason;
  }
  if (finish === 'length') {
    throw new LlmError('The AI response was cut off (output limit reached).');
  }
  if (finish === 'content_filter') {
    throw new LlmError('The AI provider filtered the response.');
  }
  return { text, citations };
};

const readCitations = (annotations: unknown[] | undefined): IWebSource[] =>
  (annotations ?? []).flatMap((item) => {
    const citation = (item as { type?: string; url_citation?: { url?: string; title?: string } })
      .url_citation;
    return citation?.url && /^https?:\/\//i.test(citation.url)
      ? [{ url: citation.url, title: citation.title || citation.url }]
      : [];
  });

// Text of a PDF, for servers that cannot take the PDF itself.
const pdfToText = async (data: string): Promise<string> => {
  try {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(Buffer.from(data, 'base64')));
    const { text } = await extractText(pdf, { mergePages: true });
    return text.trim();
  } catch {
    return '';
  }
};

type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'file'; file: { filename: string; file_data: string } };

// Level 0: files as they are + strict JSON schema.
// Level 1: files as they are + plain JSON mode.
// Level 2: PDFs as extracted text, images skipped, plain JSON mode.
const buildChatContent = async (
  content: LlmContent[],
  level: number,
  report: IGenerateReport | undefined
): Promise<ChatPart[]> => {
  const parts: ChatPart[] = [];
  for (const block of content) {
    if (block.type === 'text') {
      parts.push({ type: 'text', text: block.text });
    } else if (level < 2) {
      parts.push(
        block.type === 'pdf'
          ? {
              type: 'file',
              file: { filename: block.name, file_data: `data:application/pdf;base64,${block.data}` }
            }
          : { type: 'image_url', image_url: { url: `data:${block.mediaType};base64,${block.data}` } }
      );
    } else if (block.type === 'pdf') {
      const text = await pdfToText(block.data);
      if (text) {
        parts.push({ type: 'text', text: `<file name="${block.name}">\n${text.slice(0, 200_000)}\n</file>` });
        report?.pdfAsText.push(block.name);
      } else {
        report?.skippedFiles.push(block.name);
      }
    } else {
      report?.skippedFiles.push(block.name);
    }
  }
  return parts;
};

const generateJsonOpenAi = async <T>(
  llm: ILlmConfig,
  options: {
    system: string;
    content: LlmContent[];
    schema: Record<string, unknown>;
    maxTokens?: number;
    report?: IGenerateReport;
    strictSchema?: boolean;
  }
): Promise<T> => {
  const hasFiles = options.content.some((block) => block.type !== 'text');
  // Ollama cannot take PDFs, so start there with extracted text.
  const startLevel = llm.provider === 'ollama' && hasFiles ? 2 : 0;
  const system = `${options.system}\n\nRespond with a single JSON object only, matching this JSON Schema:\n${JSON.stringify(options.schema)}`;

  let lastError: unknown = null;
  for (let level = startLevel; level <= 2; level++) {
    if (level === 2 && !hasFiles && lastError) break;
    const scratch: IGenerateReport = { skippedFiles: [], pdfAsText: [] };
    const content = await buildChatContent(options.content, level, scratch);
    try {
      const { text } = await chatStream(llm, {
        max_tokens: options.maxTokens ?? 16000,
        response_format:
          level === 0 && options.strictSchema !== false
            ? { type: 'json_schema', json_schema: { name: 'result', strict: true, schema: options.schema } }
            : { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          {
            role: 'user',
            content: content.every((part) => part.type === 'text')
              ? content.map((part) => (part as { text: string }).text).join('\n\n')
              : content
          }
        ]
      });
      if (options.report) {
        options.report.skippedFiles.push(...scratch.skippedFiles);
        options.report.pdfAsText.push(...scratch.pdfAsText);
      }
      return parseJson<T>(text);
    } catch (error) {
      // Step down only when the server rejected the request shape.
      if (error instanceof OpenAiHttpError && [400, 404, 415, 422].includes(error.status)) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new LlmError('AI request failed.');
};

// OpenRouter web search (the "web" plugin). It uses the model's own search
// where the model has one, otherwise OpenRouter's search engine.
const webResearchOpenRouter = async (
  llm: ILlmConfig,
  prompt: string,
  maxResults: number
): Promise<{ text: string; sources: IWebSource[] }> => {
  const { text, citations } = await chatStream(llm, {
    max_tokens: 16000,
    plugins: [{ id: 'web', max_results: Math.min(Math.max(maxResults, 3), 10) }],
    messages: [{ role: 'user', content: prompt }]
  });
  const sources = new Map<string, IWebSource>();
  for (const citation of citations) sources.set(citation.url, citation);
  return { text: text.trim(), sources: [...sources.values()] };
};

// ===== Web research =====

export interface IWebSource {
  title: string;
  url: string;
}

export const webResearchNative = async (
  llm: ILlmConfig,
  prompt: string,
  maxSearches = 5
): Promise<{ text: string; sources: IWebSource[] }> => {
  if (llm.provider === 'gemini') return webResearchGemini(llm, prompt);
  if (isOpenAiOfficial(llm)) {
    try {
      return await webResearchOpenAi(llm, prompt);
    } catch (error) {
      if (error instanceof LlmError) throw error;
      throw new LlmError(describeError(error));
    }
  }
  if (isOpenRouter(llm)) {
    try {
      return await webResearchOpenRouter(llm, prompt, maxSearches);
    } catch (error) {
      if (error instanceof LlmError) throw error;
      throw new LlmError(describeError(error));
    }
  }
  if (llm.provider !== 'anthropic') {
    throw new LlmError('This provider has no built-in web search.');
  }
  try {
    const client = anthropicClient(llm);
    const useFallback = FALLBACK_MODELS.includes(llm.model);
    const tool = isModernClaude(llm.model)
      ? ({
          type: 'web_search_20260209',
          name: 'web_search',
          max_uses: maxSearches
        } as const)
      : ({
          type: 'web_search_20250305',
          name: 'web_search',
          max_uses: maxSearches
        } as const);

    const messages: Anthropic.Beta.BetaMessageParam[] = [
      { role: 'user', content: prompt }
    ];
    const texts: string[] = [];
    const sources = new Map<string, IWebSource>();

    // A long server-tool turn can stop with pause_turn; resume it by sending
    // the assistant content back (at most 3 times).
    for (let attempt = 0; attempt < 4; attempt++) {
      const message = await client.beta.messages
        .stream({
          model: llm.model,
          max_tokens: 16000,
          ...(useFallback && {
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default'
          }),
          tools: [tool],
          messages
        })
        .finalMessage();

      for (const block of message.content) {
        if (block.type === 'text') texts.push(block.text);
        if (
          block.type === 'web_search_tool_result' &&
          Array.isArray(block.content)
        ) {
          for (const result of block.content) {
            if (result.type === 'web_search_result' && result.url) {
              sources.set(result.url, {
                title: result.title || result.url,
                url: result.url
              });
            }
          }
        }
      }

      if (message.stop_reason === 'refusal') {
        throw new LlmError('The AI declined the web search request.');
      }
      if (message.stop_reason !== 'pause_turn') break;
      messages.splice(1, messages.length - 1, {
        role: 'assistant',
        content: message.content as Anthropic.Beta.BetaContentBlockParam[]
      });
    }

    return { text: texts.join('').trim(), sources: [...sources.values()] };
  } catch (error) {
    if (error instanceof LlmError) throw error;
    throw new LlmError(describeError(error));
  }
};

// ===== OpenAI Responses API web search =====
// Streamed so a long search does not hit the 5-minute header timeout; the
// final response arrives in the response.completed event.

interface IOpenAiResponse {
  status?: string;
  error?: { message?: string } | null;
  incomplete_details?: { reason?: string } | null;
  output?: {
    type: string;
    content?: {
      type: string;
      text?: string;
      refusal?: string;
      annotations?: { type?: string; url?: string; title?: string }[];
    }[];
  }[];
}

const webResearchOpenAi = async (
  llm: ILlmConfig,
  prompt: string
): Promise<{ text: string; sources: IWebSource[] }> => {
  const base = (llm.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  let response: Response;
  try {
    response = await fetch(`${base}/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${llm.apiKey ?? ''}`
      },
      body: JSON.stringify({
        model: llm.model,
        input: prompt,
        tools: [{ type: 'web_search' }],
        max_output_tokens: 16000,
        stream: true
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch {
    throw new LlmError('Could not reach the OpenAI API.');
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let detail = raw.slice(0, 300);
    try {
      detail = JSON.parse(raw)?.error?.message ?? detail;
    } catch {}
    if (response.status === 401 || response.status === 403) {
      throw new LlmError('OpenAI rejected the API key.');
    }
    if (response.status === 429) {
      throw new LlmError('The OpenAI rate limit or quota was hit. Try again later.');
    }
    throw new LlmError(`OpenAI error ${response.status}: ${detail}`);
  }

  let final: IOpenAiResponse | null = null;
  for (const line of (await response.text()).split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    let event: { type?: string; response?: IOpenAiResponse; message?: string };
    try {
      event = JSON.parse(line.slice(5).trim());
    } catch {
      continue;
    }
    if (event.type === 'error') throw new LlmError(`OpenAI error: ${event.message ?? 'unknown'}`);
    if (event.response && /^response\.(completed|incomplete|failed)$/.test(event.type ?? '')) {
      final = event.response;
    }
  }
  if (!final) throw new LlmError('OpenAI returned no response.');
  if (final.status === 'failed') {
    throw new LlmError(`OpenAI error: ${final.error?.message ?? 'the request failed'}`);
  }
  if (final.status === 'incomplete' && final.incomplete_details?.reason === 'max_output_tokens') {
    throw new LlmError('The AI response was cut off (output limit reached).');
  }

  let text = '';
  const sources = new Map<string, IWebSource>();
  for (const item of final.output ?? []) {
    if (item.type !== 'message') continue;
    for (const part of item.content ?? []) {
      if (part.type === 'refusal') throw new LlmError('The AI declined the web search request.');
      if (part.type !== 'output_text') continue;
      text += part.text ?? '';
      for (const note of part.annotations ?? []) {
        if (note.type === 'url_citation' && note.url && /^https?:\/\//i.test(note.url)) {
          sources.set(note.url, { url: note.url, title: note.title || note.url });
        }
      }
    }
  }
  return { text: text.trim(), sources: [...sources.values()] };
};

// ===== Google Gemini (native API) =====
// The native generateContent API is used (not the OpenAI-compatible one) so
// Gemini can read PDFs and images, follow a JSON schema, and use Google
// Search grounding. Streaming keeps long requests from hitting the HTTP
// client's 5-minute header timeout.

interface IGeminiChunk {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
    groundingMetadata?: {
      groundingChunks?: { web?: { uri?: string; title?: string } }[];
    };
  }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
}

const geminiBase = (llm: ILlmConfig): string =>
  (llm.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');

const geminiModel = (llm: ILlmConfig): string =>
  encodeURIComponent(llm.model.replace(/^models\//, ''));

class GeminiHttpError extends LlmError {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

const geminiStream = async (
  llm: ILlmConfig,
  body: Record<string, unknown>
): Promise<{ text: string; chunks: IGeminiChunk[] }> => {
  let response: Response;
  try {
    response = await fetch(
      `${geminiBase(llm)}/models/${geminiModel(llm)}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': llm.apiKey ?? ''
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      }
    );
  } catch {
    throw new LlmError('Could not reach the Gemini API.');
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let detail = raw.slice(0, 300);
    try {
      detail = (JSON.parse(raw) as IGeminiChunk).error?.message ?? detail;
    } catch {}
    if (response.status === 401 || response.status === 403) {
      throw new GeminiHttpError(response.status, 'Gemini rejected the API key.');
    }
    if (response.status === 429) {
      throw new GeminiHttpError(429, 'The Gemini rate limit or quota was hit. Try again later.');
    }
    throw new GeminiHttpError(response.status, `Gemini error ${response.status}: ${detail}`);
  }

  const chunks: IGeminiChunk[] = [];
  for (const line of (await response.text()).split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    try {
      chunks.push(JSON.parse(line.slice(5).trim()) as IGeminiChunk);
    } catch {}
  }
  const failed = chunks.find((chunk) => chunk.error);
  if (failed) throw new LlmError(`Gemini error: ${failed.error?.message ?? 'unknown'}`);

  const blocked = chunks.find((chunk) => chunk.promptFeedback?.blockReason);
  if (blocked) {
    throw new LlmError(`Gemini blocked the request (${blocked.promptFeedback!.blockReason}).`);
  }
  const finish = chunks
    .map((chunk) => chunk.candidates?.[0]?.finishReason)
    .filter((reason): reason is string => !!reason)
    .pop();
  if (finish === 'MAX_TOKENS') {
    throw new LlmError('The AI response was cut off (output limit reached).');
  }
  if (finish && !['STOP', 'FINISH_REASON_UNSPECIFIED'].includes(finish)) {
    throw new LlmError(`Gemini stopped the response (${finish}).`);
  }
  const text = chunks
    .flatMap((chunk) => chunk.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought && part.text)
    .map((part) => part.text)
    .join('');
  return { text, chunks };
};

const geminiParts = (content: LlmContent[]) =>
  content.map((block) => {
    if (block.type === 'pdf') {
      return { inline_data: { mime_type: 'application/pdf', data: block.data } };
    }
    if (block.type === 'image') {
      return { inline_data: { mime_type: block.mediaType, data: block.data } };
    }
    return { text: block.text };
  });

const generateJsonGemini = async <T>(
  llm: ILlmConfig,
  options: {
    system: string;
    content: LlmContent[];
    schema: Record<string, unknown>;
  }
): Promise<T> => {
  const request = (withSchema: boolean) => ({
    systemInstruction: {
      parts: [
        {
          text: withSchema
            ? options.system
            : `${options.system}\n\nRespond with a single JSON object only, matching this JSON Schema:\n${JSON.stringify(options.schema)}`
        }
      ]
    },
    contents: [{ role: 'user', parts: geminiParts(options.content) }],
    generationConfig: {
      responseMimeType: 'application/json',
      ...(withSchema && { responseJsonSchema: options.schema })
    }
  });
  try {
    return parseJson<T>((await geminiStream(llm, request(true))).text);
  } catch (error) {
    // Older Gemini models reject responseJsonSchema: retry with the schema
    // in the instructions instead.
    if (error instanceof GeminiHttpError && error.status === 400) {
      return parseJson<T>((await geminiStream(llm, request(false))).text);
    }
    throw error;
  }
};

// Grounding sources point at a Google redirect; resolve it to the real page.
const GROUNDING_REDIRECT_HOST = 'vertexaisearch.cloud.google.com';

const resolveGroundingUrl = async (uri: string): Promise<string> => {
  try {
    if (new URL(uri).hostname !== GROUNDING_REDIRECT_HOST) return uri;
    const response = await fetch(uri, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(8_000)
    });
    const location = response.headers.get('location');
    return location && /^https?:\/\//i.test(location) ? location : uri;
  } catch {
    return uri;
  }
};

const webResearchGemini = async (
  llm: ILlmConfig,
  prompt: string
): Promise<{ text: string; sources: IWebSource[] }> => {
  const { text, chunks } = await geminiStream(llm, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }]
  });
  const raw = new Map<string, string>();
  for (const chunk of chunks) {
    for (const item of chunk.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []) {
      if (item.web?.uri) raw.set(item.web.uri, item.web.title || item.web.uri);
    }
  }
  const sources = new Map<string, IWebSource>();
  const resolved = await Promise.all(
    [...raw.entries()].slice(0, 30).map(async ([uri, title]) => ({
      url: await resolveGroundingUrl(uri),
      title
    }))
  );
  for (const source of resolved) sources.set(source.url, source);
  return { text: text.trim(), sources: [...sources.values()] };
};
