// Cyber Threat Profile (threat model) format, version 2. Shared by the server
// (AI schema, coverage, Word export) and the UI. The structure follows the
// MSSP's Cyber Threat Profile template.

export type Level = 'critical' | 'high' | 'medium' | 'low';
export type HML = 'H' | 'M' | 'L';

export interface ISourced {
  text: string;
  sources: string[]; // source titles, matching IThreatProfile.sources
}

// What the AI writes.
export interface IThreatProfileDraft {
  summary: {
    threatLevel: Level;
    overview: string;
    topThreats: { title: string; scenarioIds: string[]; rating: Level; description: string }[];
    monitoringPriorities: string[];
  };
  organisation: {
    intro: string;
    attributes: { attribute: string; detail: string; sources: string[] }[];
    traits: { title: string; description: string }[];
    incidentNote: string;
  };
  crownJewels: {
    intro: string;
    items: {
      id: string; // CJ1
      asset: string;
      whyItMatters: string;
      impact: string;
      location: string;
      sources: string[];
    }[];
  };
  attackSurface: {
    intro: string;
    items: { area: string; exposure: string; whyItMatters: string; sources: string[] }[];
  };
  landscape: {
    intro: string;
    sector: ISourced[];
    region: ISourced[];
    peerIncidents: ISourced[];
  };
  actors: {
    intro: string;
    items: {
      name: string;
      motivation: string;
      relevance: string;
      ttps: string;
      priority: 'high' | 'medium' | 'low';
      sources: string[];
    }[];
  };
  scenarios: {
    intro: string;
    items: {
      id: string; // TS1
      scenario: string;
      crownJewels: string[];
      techniques: { id: string; logsToOnboard: string; suggestedRules?: string[] }[];
      likelihood: HML;
      impact: HML;
      rating: Level;
    }[];
  };
  useCases: {
    intro: string;
    items: {
      id: string; // UC1
      useCase: string;
      scenarios: string[];
      primaryLogSources: string;
      logsReceived: string[];
      logsToOnboard: string;
      wave: number;
    }[];
  };
  workshop: { intro: string; questions: string[] };
  sources: { title: string; url: string }[];
}

// Worked out by AgenticSOC from the detection rule library, not by the AI.
export interface ITechniqueCoverage {
  id: string;
  name: string | null;
  usedIn: string[];
  status: 'covered' | 'partial' | 'not';
  rules: string[]; // rules switched on for the client that cover it
  switchOn: string[]; // library rules not yet switched on that would cover it
  extend: string[]; // rules on a related technique that could be extended
  action: string;
  suggestedRules?: string[]; // AI-suggested names of rules to add (no query)
  logsReceived: string[];
  logsToOnboard: string;
}

export interface IProfileCoverage {
  ruleCount: number;
  onCount: number;
  clientName: string | null;
  techniques: ITechniqueCoverage[];
  covered: number;
  partial: number;
  notCovered: number;
  switchOnRules: string[];
  switchOnTechniques: number;
  needRule: number;
  onboardFirst: string[];
}

export type UseCaseLogStatus = 'received' | 'partial' | 'onboard' | 'unknown';

export interface IThreatProfileMeta {
  provider: string;
  model: string;
  webSearch: 'used' | 'skipped' | 'unavailable' | 'failed';
  webSearchNote?: string;
  webSearchBy?: string;
  comparedClient?: string;
  clientLogTypes?: string[];
  skippedFiles?: string[];
  pdfAsText?: string[];
  filesUsed?: string[];
  author?: string; // the user who ran the research
}

// A point backed by no listed source (the AI's own sector knowledge). Older
// drafts wrote "To verify" in the sources; both show as this label.
export const NO_SOURCE_LABEL = 'Analyst assessment';
export const sourceLabels = (sources: string[]): string[] => {
  const labels = sources.map((s) => (/^\s*to verify\s*$/i.test(s) ? NO_SOURCE_LABEL : s));
  return labels.length ? [...new Set(labels)] : [NO_SOURCE_LABEL];
};

// Looked up by AgenticSOC in the MISP from Admin > Integrations (not by the AI,
// and never sent to it). Event titles stay in AgenticSOC; exports show counts only.
export interface IProfileMisp {
  days: number;
  orgEvents: { id: string; info: string; date: string | null; url: string }[];
  actors: Record<string, { events: number; lastDate: string | null }>; // by actor name
  error?: string;
}

// "Akira (ransomware gang)" -> "Akira": the name MISP knows.
export const actorSearchName = (name: string): string => name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

export const actorMispText = (misp: IProfileMisp | undefined, name: string): string | null => {
  const hit = misp?.actors[name];
  if (!misp || !hit) return null;
  return hit.events ? `${plural(hit.events, 'event')}${hit.lastDate ? `, last ${hit.lastDate}` : ''}` : 'None';
};

export interface IThreatProfile extends IThreatProfileDraft {
  version: 2;
  title: string;
  date: string; // ISO date the draft was made
  coverage: IProfileCoverage;
  useCaseStatus: Record<string, UseCaseLogStatus>; // by use case id
  meta: IThreatProfileMeta;
  misp?: IProfileMisp;
}

export const isProfileV2 = (value: unknown): value is IThreatProfile =>
  !!value && typeof value === 'object' && (value as { version?: number }).version === 2;

export const LEVEL_LABEL: Record<Level, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low'
};

export const USE_CASE_STATUS_LABEL: Record<UseCaseLogStatus, string> = {
  received: 'Received',
  partial: 'Partly received',
  onboard: 'To onboard',
  unknown: 'Not compared'
};

export const COVERAGE_LABEL: Record<ITechniqueCoverage['status'], string> = {
  covered: 'Covered',
  partial: 'Partly covered',
  not: 'Not covered'
};

export const plural = (count: number, word: string, many = `${word}s`): string =>
  `${count} ${count === 1 ? word : many}`;

// The coverage summary lines (UI and Word).
// Recommended action plus the suggested rule names, as plain text.
// Profiles made before suggestions said "write a rule"; they read "add a new rule".
export const actionLabel = (action: string): string =>
  action.replace(/,?\s*or write a rule\b/i, ', or add a new rule').replace(/^Write a rule\./i, 'Add a new rule.');
export const actionText = (t: ITechniqueCoverage): string =>
  t.suggestedRules?.length
    ? `${actionLabel(t.action)}\nSuggested rules:\n${t.suggestedRules.map((r) => `• ${r}`).join('\n')}`
    : actionLabel(t.action);

export const coverageLines = (c: IProfileCoverage): string[] => [
  `Of ${plural(c.techniques.length, 'technique')}, ${c.covered} ${c.covered === 1 ? 'is' : 'are'} covered, ${c.partial} partly, ${c.notCovered} not.`,
  ...(c.switchOnTechniques
    ? [
        `Switching on ${plural(c.switchOnRules.length, 'rule')} the library already has would cover ${c.switchOnTechniques} more ${c.switchOnTechniques === 1 ? 'technique' : 'techniques'}: ${shortList(c.switchOnRules)}.`
      ]
    : []),
  `${plural(c.needRule, 'technique')} ${c.needRule === 1 ? 'needs' : 'need'} a new or extended rule (suggested rule names are in the table).`,
  ...(c.onboardFirst.length ? [`Logs to onboard first: ${c.onboardFirst.join(', ')}.`] : [])
];

// "UC1, UC2 and 3 more" style list.
export const shortList = (items: string[], max = 6): string =>
  items.length <= max
    ? items.join(', ')
    : `${items.slice(0, max).join(', ')} and ${items.length - max} more`;

export const onboardingOrder = (profile: IThreatProfile): string => {
  const waves = [...new Set(profile.useCases.items.map((item) => item.wave))].sort((a, b) => a - b);
  const parts = waves.map(
    (wave) =>
      `wave ${wave} (${profile.useCases.items
        .filter((item) => item.wave === wave)
        .map((item) => item.id)
        .join(', ')})`
  );
  if (!parts.length) return '';
  if (parts.length === 1) return `Onboard the log sources of the use cases in ${parts[0]}.`;
  return `Onboard the log sources of the use cases in ${parts[0]} first, then ${parts.slice(1).join(', then ')}.`;
};
