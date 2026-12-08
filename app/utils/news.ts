import 'server-only';

// Cyber security news aggregated from public RSS feeds.
// Add or remove sources here; each must serve RSS 2.0 or Atom.
// kind 'rss' = RSS/Atom feed. 'cyfirma-html' = Cyfirma's research listing
// page (their RSS feed returns HTTP 500), parsed from its HTML.
export const NEWS_SOURCES: {
  id: string;
  name: string;
  url: string;
  kind?: 'rss' | 'cyfirma-html';
}[] = [
  {
    id: 'bleepingcomputer',
    name: 'BleepingComputer',
    url: 'https://www.bleepingcomputer.com/feed/'
  },
  {
    id: 'thehackernews',
    name: 'The Hacker News',
    url: 'https://feeds.feedburner.com/TheHackersNews'
  },
  {
    id: 'securityweek',
    name: 'SecurityWeek',
    url: 'https://www.securityweek.com/feed/'
  },
  {
    id: 'darkreading',
    name: 'Dark Reading',
    url: 'https://www.darkreading.com/rss.xml'
  },
  {
    id: 'krebsonsecurity',
    name: 'Krebs on Security',
    url: 'https://krebsonsecurity.com/feed/'
  },
  {
    id: 'unit42',
    name: 'Unit 42',
    url: 'https://unit42.paloaltonetworks.com/feed/'
  },
  {
    id: 'cyfirma',
    name: 'CYFIRMA Research',
    url: 'https://www.cyfirma.com/research/',
    kind: 'cyfirma-html'
  }
];

export interface INewsItem {
  id: string;
  sourceId: string;
  source: string;
  title: string;
  link: string;
  summary: string;
  author: string | null;
  image: string | null;
  categories: string[];
  publishedAt: string | null;
}

export interface INewsSourceStatus {
  id: string;
  name: string;
  isSuccess: boolean;
  count: number;
  error?: string;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_ITEMS_PER_SOURCE = 30;
const MAX_SUMMARY_LENGTH = 320;

interface INewsResult {
  fetchedAt: number;
  items: INewsItem[];
  sources: INewsSourceStatus[];
}

let cache: INewsResult | null = null;
let inflight: Promise<INewsResult> | null = null;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“'
};

const decodeEntities = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code =
        entity[1].toLowerCase() === 'x'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });

const stripCdata = (text: string): string =>
  text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

// Plain text only: tags removed, entities decoded, whitespace collapsed.
export const toPlainText = (raw: string): string =>
  decodeEntities(
    stripCdata(raw)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/<[^>]+>/g, ' ') // tags that were entity-encoded in the feed
    .replace(/\s+/g, ' ')
    .trim();

const getTag = (xml: string, tag: string): string | null => {
  const match = xml.match(
    new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i')
  );
  return match ? match[1] : null;
};

const getAllTags = (xml: string, tag: string): string[] =>
  Array.from(
    xml.matchAll(
      new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi')
    ),
    (match) => match[1]
  );

const getAttr = (xml: string, tag: string, attr: string): string | null => {
  const match = xml.match(
    new RegExp(`<${tag}\\s[^>]*?${attr}\\s*=\\s*["']([^"']+)["']`, 'i')
  );
  return match ? match[1] : null;
};

// Only http(s) URLs ever reach the browser.
const safeUrl = (raw: string | null): string | null => {
  if (!raw) return null;
  try {
    const url = new URL(decodeEntities(stripCdata(raw)).trim());
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
};

const toIsoDate = (raw: string | null): string | null => {
  if (!raw) return null;
  const date = new Date(toPlainText(raw));
  return isNaN(date.getTime()) ? null : date.toISOString();
};

const truncate = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text;

const parseFeed = (
  xml: string,
  source: (typeof NEWS_SOURCES)[number]
): INewsItem[] => {
  const isAtom = !/<item[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
  const blocks = getAllTags(xml, isAtom ? 'entry' : 'item').slice(
    0,
    MAX_ITEMS_PER_SOURCE
  );

  return blocks.flatMap((block): INewsItem[] => {
    const title = toPlainText(getTag(block, 'title') ?? '');
    const link = isAtom
      ? safeUrl(
          getAttr(block, 'link[^>]*rel=["\']alternate["\']', 'href') ??
            getAttr(block, 'link', 'href')
        )
      : safeUrl(getTag(block, 'link') ?? getTag(block, 'guid'));
    if (!title || !link) return [];

    const summaryRaw =
      getTag(block, 'description') ??
      getTag(block, 'summary') ??
      getTag(block, 'content') ??
      '';
    const author =
      toPlainText(
        getTag(block, 'dc:creator') ??
          getTag(getTag(block, 'author') ?? '', 'name') ??
          ''
      ) || null;

    const image =
      safeUrl(getAttr(block, 'media:thumbnail', 'url')) ??
      safeUrl(getAttr(block, 'media:content', 'url')) ??
      safeUrl(
        /<enclosure[^>]*type=["']image\//i.test(block)
          ? getAttr(block, 'enclosure', 'url')
          : null
      ) ??
      safeUrl(
        stripCdata(summaryRaw).match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ??
          null
      );

    return [
      {
        id: `${source.id}:${link}`,
        sourceId: source.id,
        source: source.name,
        title: title,
        link: link,
        summary: truncate(
          toPlainText(summaryRaw).replace(/\s*\[(…|\.\.\.)\]\s*$/, '…'),
          MAX_SUMMARY_LENGTH
        ),
        author: author,
        image: image,
        categories: getAllTags(block, 'category')
          .map(toPlainText)
          .filter(Boolean)
          .slice(0, 5),
        publishedAt: toIsoDate(
          getTag(block, 'pubDate') ??
            getTag(block, 'published') ??
            getTag(block, 'updated') ??
            getTag(block, 'dc:date')
        )
      }
    ];
  });
};

// Cyfirma research listing: <div class="blog-row"> blocks with <img>, <date>,
// <h6><a href=...>title</a></h6> and <p>excerpt.
const parseCyfirmaHtml = (
  html: string,
  source: (typeof NEWS_SOURCES)[number]
): INewsItem[] =>
  html
    .split(/<div class="blog-row">/i)
    .slice(1, MAX_ITEMS_PER_SOURCE + 1)
    .flatMap((block): INewsItem[] => {
      const anchor = block.match(
        /<h6>\s*<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i
      );
      const link = safeUrl(anchor?.[1] ?? null);
      const title = toPlainText(anchor?.[2] ?? '');
      if (!link || !title || !link.includes('/research/')) return [];
      return [
        {
          id: `${source.id}:${link}`,
          sourceId: source.id,
          source: source.name,
          title,
          link,
          summary: truncate(
            toPlainText(block.match(/<p>([\s\S]*?)(<\/p>|<\/div>)/i)?.[1] ?? ''),
            MAX_SUMMARY_LENGTH
          ),
          author: null,
          image: safeUrl(block.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? null),
          categories: ['Research'],
          publishedAt: toIsoDate(block.match(/<date>([^<]+)<\/date>/i)?.[1] ?? null)
        }
      ];
    });

const fetchSource = async (
  source: (typeof NEWS_SOURCES)[number]
): Promise<INewsItem[]> => {
  const response = await fetch(source.url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; AgenticSOC-News/1.0)',
      Accept:
        source.kind === 'cyfirma-html'
          ? 'text/html'
          : 'application/rss+xml, application/atom+xml, application/xml'
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await response.text();
  return source.kind === 'cyfirma-html'
    ? parseCyfirmaHtml(body, source)
    : parseFeed(body, source);
};

const fetchAll = async (): Promise<INewsResult> => {
  const results = await Promise.allSettled(NEWS_SOURCES.map(fetchSource));

  const sources: INewsSourceStatus[] = [];
  const seen = new Set<string>();
  const items: INewsItem[] = [];
  results.forEach((result, index) => {
    const source = NEWS_SOURCES[index];
    if (result.status === 'fulfilled') {
      sources.push({
        id: source.id,
        name: source.name,
        isSuccess: true,
        count: result.value.length
      });
      for (const item of result.value) {
        if (seen.has(item.link)) continue;
        seen.add(item.link);
        items.push(item);
      }
    } else {
      sources.push({
        id: source.id,
        name: source.name,
        isSuccess: false,
        count: 0,
        error:
          result.reason instanceof Error
            ? result.reason.message
            : 'Failed to fetch feed.'
      });
    }
  });

  items.sort(
    (a, b) =>
      (b.publishedAt ? Date.parse(b.publishedAt) : 0) -
      (a.publishedAt ? Date.parse(a.publishedAt) : 0)
  );

  return { fetchedAt: Date.now(), items, sources };
};

export const getNews = async (forceRefresh = false): Promise<INewsResult> => {
  if (!forceRefresh && cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return cache;
  }
  if (!inflight) {
    inflight = fetchAll()
      .then((result) => {
        // Keep the previous cache if every source failed this time.
        if (result.items.length > 0 || !cache) cache = result;
        return cache;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
};
