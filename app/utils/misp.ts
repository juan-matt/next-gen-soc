import { getMispConfig, IMispConfig, mispAxios } from '@/utils/integrations';
import axios from 'axios';
import 'server-only';

// Read-only calls to the MISP set in Admin > Integrations. DEMC never
// writes to MISP.

export interface IMispTag {
  name: string;
}

export interface IMispAttribute {
  type: string;
  value: string;
  category?: string;
  comment?: string;
  to_ids?: boolean;
  timestamp?: string;
  event_id?: string;
  Event?: {
    id?: string;
    info?: string;
    date?: string;
    threat_level_id?: string;
  };
  Tag?: IMispTag[];
}

export interface IMispEvent {
  id: string;
  uuid?: string;
  info: string;
  date?: string;
  threat_level_id?: string;
  publish_timestamp?: string;
  timestamp?: string;
  attribute_count?: string;
  Orgc?: { name?: string };
  Tag?: IMispTag[];
  EventTag?: { Tag?: IMispTag }[];
  Galaxy?: {
    name?: string;
    GalaxyCluster?: { value?: string; description?: string }[];
  }[];
  Attribute?: IMispAttribute[];
  Object?: { name?: string; Attribute?: IMispAttribute[] }[];
}

export const MISP_THREAT_LEVEL: Record<string, string> = {
  '1': 'High',
  '2': 'Medium',
  '3': 'Low',
  '4': 'Undefined'
};

export const mispEventUrl = (config: IMispConfig, id: string): string =>
  `${config.url}/events/view/${id}`;

// "misp-galaxy:threat-actor=\"APT28\"" -> "APT28"; "tlp:white" stays as is.
export const readableTag = (name: string): string => {
  const galaxy = /^misp-galaxy:[^=]+="(.+)"$/.exec(name);
  if (galaxy) return galaxy[1];
  const machine = /^[\w-]+:[\w-]+="(.+)"$/.exec(name);
  return machine ? machine[1] : name;
};

export const eventTags = (event: IMispEvent): string[] => [
  ...new Set([
    ...(event.Tag ?? []).map((t) => t.name),
    ...(event.EventTag ?? []).map((t) => t.Tag?.name ?? '').filter(Boolean)
  ])
];

export const mispErrorMessage = (error: unknown): string => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  const code = axios.isAxiosError(error) ? error.code : undefined;
  if (status === 401 || status === 403) return 'MISP rejected the API key.';
  if (code && /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(code))
    return `MISP's certificate is not trusted (${code}).`;
  return `The MISP request failed${status ? ` (${status})` : code ? ` (${code})` : ''}.`;
};

export const requireMisp = async (): Promise<IMispConfig> => {
  const config = await getMispConfig();
  if (!config)
    throw new Error(
      'MISP is not connected. Set it up in Admin > Integrations.'
    );
  return config;
};

// Attributes whose value is one of `values` (exact match, composite values included).
export const searchMispAttributes = async (
  config: IMispConfig,
  values: string[]
): Promise<IMispAttribute[]> => {
  const client = mispAxios(config, 60_000);
  const found: IMispAttribute[] = [];
  for (let i = 0; i < values.length; i += 100) {
    const { data } = await client.post('attributes/restSearch', {
      returnFormat: 'json',
      value: values.slice(i, i + 100),
      includeEventTags: true,
      includeContext: true,
      limit: 5000
    });
    found.push(...((data?.response?.Attribute ?? []) as IMispAttribute[]));
  }
  return found;
};

// Published events changed in the last `days` days (metadata only, no attributes).
export const listRecentMispEvents = async (
  config: IMispConfig,
  options: { days: number; tags: string[]; limit: number }
): Promise<IMispEvent[]> => {
  const { data } = await mispAxios(config, 60_000).post('events/restSearch', {
    returnFormat: 'json',
    metadata: true,
    published: true,
    publish_timestamp: `${Math.max(1, options.days)}d`,
    ...(options.tags.length && { tags: options.tags }),
    limit: options.limit,
    page: 1
  });
  const list = (Array.isArray(data) ? data : (data?.response ?? [])) as {
    Event?: IMispEvent;
  }[];
  return list
    .map((row) => row.Event)
    .filter((event): event is IMispEvent => !!event?.id);
};

export const getMispEvent = async (
  config: IMispConfig,
  id: string
): Promise<IMispEvent | null> => {
  const { data } = await mispAxios(config, 60_000).get(
    `events/view/${encodeURIComponent(id)}`
  );
  return (data?.Event ?? null) as IMispEvent | null;
};

// ===== MISP attribute types -> DEMC IOC types =====

const TYPE_MAP: Record<string, string> = {
  'ip-src': 'ip',
  'ip-dst': 'ip',
  domain: 'domain',
  hostname: 'domain',
  url: 'url',
  uri: 'url',
  link: 'url',
  md5: 'md5',
  sha1: 'sha1',
  sha256: 'sha256',
  'email-src': 'email',
  'email-dst': 'email',
  email: 'email',
  filename: 'filename'
};

// One MISP attribute as DEMC IOCs ("filename|sha256" gives a filename and a hash).
export const attributeToIocs = (
  attribute: IMispAttribute
): { type: string; value: string }[] => {
  const types = attribute.type.split('|');
  const values = attribute.value.split('|');
  const out: { type: string; value: string }[] = [];
  types.forEach((type, index) => {
    const mapped = TYPE_MAP[type];
    const value = values[index]?.trim();
    if (mapped && value && value.length <= 1000)
      out.push({
        type: mapped,
        value: mapped === 'ip' ? value.split('/')[0] : value
      });
  });
  return out;
};

// Readable text of a full event, for the AI analysis and the article view.
export const eventText = (event: IMispEvent): string => {
  const tags = eventTags(event).map(readableTag);
  const galaxies = (event.Galaxy ?? []).flatMap((g) =>
    (g.GalaxyCluster ?? []).map(
      (c) =>
        `${g.name ?? 'Galaxy'}: ${c.value ?? ''}${c.description ? ` - ${c.description.slice(0, 300)}` : ''}`
    )
  );
  const attributes = [
    ...(event.Attribute ?? []),
    ...(event.Object ?? []).flatMap((o) => o.Attribute ?? [])
  ].slice(0, 400);
  return [
    `MISP event ${event.id}: ${event.info}`,
    `Date: ${event.date ?? 'unknown'} · Threat level: ${MISP_THREAT_LEVEL[event.threat_level_id ?? ''] ?? 'unknown'} · Creator: ${event.Orgc?.name ?? 'unknown'}`,
    tags.length ? `Tags: ${tags.join(', ')}` : '',
    galaxies.length ? `Galaxies:\n${galaxies.join('\n')}` : '',
    attributes.length
      ? `Attributes:\n${attributes.map((a) => `- ${a.category ?? ''} ${a.type}: ${a.value}${a.comment ? ` (${a.comment.slice(0, 200)})` : ''}`).join('\n')}`
      : ''
  ]
    .filter(Boolean)
    .join('\n\n');
};

// Events for the import dialog: text searches the event title, a value with
// ":" is taken as a tag (e.g. misp-galaxy:ransomware="Akira").
export const searchMispEvents = async (
  config: IMispConfig,
  options: { query: string; days: number; limit: number }
): Promise<IMispEvent[]> => {
  const from = new Date(Date.now() - options.days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const filter = !options.query
    ? {}
    : options.query.includes(':')
      ? { tags: [options.query] }
      : { eventinfo: `%${options.query}%` };
  const { data } = await mispAxios(config, 60_000).post('events/restSearch', {
    returnFormat: 'json',
    metadata: true,
    date_from: from,
    ...filter,
    limit: options.limit,
    page: 1
  });
  const list = (Array.isArray(data) ? data : (data?.response ?? [])) as {
    Event?: IMispEvent;
  }[];
  return list
    .map((row) => row.Event)
    .filter((event): event is IMispEvent => !!event?.id)
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
};

// How often a threat actor shows up in MISP: events tagged with it as a
// galaxy cluster, or naming it in the title, since `days` ago.
export const countActorEvents = async (
  config: IMispConfig,
  name: string,
  days: number
): Promise<{ events: number; lastDate: string | null }> => {
  const from = new Date(Date.now() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const client = mispAxios(config, 30_000);
  const run = async (
    filter: Record<string, unknown>
  ): Promise<IMispEvent[]> => {
    const { data } = await client.post('events/restSearch', {
      returnFormat: 'json',
      metadata: true,
      date_from: from,
      limit: 500,
      ...filter
    });
    const list = (Array.isArray(data) ? data : (data?.response ?? [])) as {
      Event?: IMispEvent;
    }[];
    return list
      .map((row) => row.Event)
      .filter((event): event is IMispEvent => !!event?.id);
  };
  const galaxies = [
    'threat-actor',
    'ransomware',
    'mitre-intrusion-set',
    'malpedia',
    'tool'
  ];
  const [tagged, titled] = await Promise.all([
    run({ tags: galaxies.map((g) => `misp-galaxy:${g}="${name}"`) }),
    run({ eventinfo: `%${name}%` })
  ]);
  const byId = new Map(
    [...tagged, ...titled].map((event) => [event.id, event])
  );
  const dates = [...byId.values()]
    .map((event) => event.date ?? '')
    .filter(Boolean)
    .sort();
  return { events: byId.size, lastDate: dates.at(-1) ?? null };
};

// Events that mention an organisation: its name in the title, or its web
// domain as an attribute.
export const findOrganisationEvents = async (
  config: IMispConfig,
  company: string,
  domain: string | null,
  days: number
): Promise<IMispEvent[]> => {
  const from = new Date(Date.now() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const client = mispAxios(config, 30_000);
  const byTitle = client
    .post('events/restSearch', {
      returnFormat: 'json',
      metadata: true,
      date_from: from,
      eventinfo: `%${company}%`,
      limit: 50
    })
    .then(({ data }) =>
      (
        (Array.isArray(data) ? data : (data?.response ?? [])) as {
          Event?: IMispEvent;
        }[]
      ).map((r) => r.Event)
    );
  const byDomain = domain
    ? client
        .post('attributes/restSearch', {
          returnFormat: 'json',
          value: [domain, `www.${domain}`],
          date_from: from,
          limit: 200
        })
        .then(({ data }) =>
          ((data?.response?.Attribute ?? []) as IMispAttribute[]).map(
            (a) =>
              ({
                id: a.Event?.id ?? a.event_id ?? '',
                info: a.Event?.info ?? `Event ${a.event_id}`
              }) as IMispEvent
          )
        )
    : Promise.resolve([] as IMispEvent[]);
  const all = [...(await byTitle), ...(await byDomain)].filter(
    (e): e is IMispEvent => !!e?.id
  );
  return [...new Map(all.map((e) => [e.id, e])).values()].slice(0, 20);
};
