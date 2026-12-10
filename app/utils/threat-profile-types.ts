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
  // What the client's own data shows (inside-out). Absent in older drafts.
  insideOut?: {
    intro: string;
    items: { finding: string; implication: string; sources: string[] }[];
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
      sources?: string[];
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
      sources?: string[];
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

// ===== Attack map: how each scenario moves through the client's network =====
// Drawn by the AI from the uploaded architecture / network diagrams.

export type MapZoneKind = 'outside' | 'internet' | 'cloud' | 'edge' | 'dmz' | 'internal' | 'site' | 'ot';
export type MapNodeKind =
  | 'attacker'
  | 'users'
  | 'partner'
  | 'firewall'
  | 'vpn'
  | 'web'
  | 'server'
  | 'database'
  | 'identity'
  | 'workstation'
  | 'backup'
  | 'saas'
  | 'cloud'
  | 'ot'
  | 'mobile'
  | 'network'
  | 'email'
  | 'pos';

export interface IAttackMapNode {
  id: string;
  zone: string; // zone id
  name: string;
  detail: string;
  kind: MapNodeKind;
  crownJewels: string[]; // CJ ids this node holds
  exposed: boolean; // reachable from the internet
  logsToSoc: 'yes' | 'no' | 'unknown';
}

export interface IAttackMapStep {
  from: string; // node id
  to: string; // node id
  action: string;
  techniques: string[]; // ATT&CK ids
}

export interface IAttackMap {
  diagram: string; // which file(s) it was drawn from
  note: string; // what the AI assumed or could not read
  zones: { id: string; name: string; kind: MapZoneKind }[];
  nodes: IAttackMapNode[];
  links: { from: string; to: string; label: string }[];
  paths: { scenarioId: string; steps: IAttackMapStep[] }[];
}

// ===== Versions: what a refinement changed =====

export const PROFILE_SECTIONS = [
  ['summary', 'Executive summary'],
  ['organisation', 'Organisation'],
  ['insideOut', 'Inside-out findings'],
  ['crownJewels', 'Crown jewels'],
  ['attackSurface', 'Attack surface'],
  ['landscape', 'Threat landscape'],
  ['actors', 'Threat actors'],
  ['scenarios', 'Scenarios'],
  ['useCases', 'Detection priorities'],
  ['workshop', 'Workshop questions']
] as const;
export type ProfileSectionKey = (typeof PROFILE_SECTIONS)[number][0];

export interface ISectionChange {
  key: ProfileSectionKey | 'attackMap';
  label: string;
  summary: string; // why it changed, written by the AI
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
}

export interface IProfileChanges {
  fromVersion: number;
  mode: 'refine' | 'full';
  sections: ISectionChange[]; // sections that changed
  unchanged: string[]; // labels of sections that did not change
  addedFiles: string[];
  note: boolean; // a "what is new" note was given
}

export interface IThreatProfile extends IThreatProfileDraft {
  version: 2;
  attackMap?: IAttackMap;
  attackMapNote?: string; // why there is no map (no diagram, AI failed...)
  changes?: IProfileChanges;
  title: string;
  date: string; // ISO date the draft was made
  coverage: IProfileCoverage;
  useCaseStatus: Record<string, UseCaseLogStatus>; // by use case id
  meta: IThreatProfileMeta;
  misp?: IProfileMisp;
  evidence?: IInsideOutEvidence;
}

// ===== Outside-in / inside-out =====
// The Threat Profiling Agent drafts from external sources (outside-in: web
// research, MISP, sector knowledge) and from the client's own data held in
// AgenticSOC (inside-out). Inside-out evidence is cited by these titles.

export type InsideOutKey = 'documents' | 'assets' | 'incidents' | 'rules' | 'logs' | 'validation';
export const INSIDE_OUT_SOURCES: Record<InsideOutKey, string> = {
  documents: 'Inside-out: documents and notes',
  assets: 'Inside-out: asset inventory',
  incidents: 'Inside-out: SOC incidents',
  rules: 'Inside-out: rule health',
  logs: 'Inside-out: log health',
  validation: 'Inside-out: detection validation'
};
export const INSIDE_OUT_LABEL: Record<InsideOutKey, string> = {
  documents: 'Documents and notes shared by the client',
  assets: 'Asset inventory',
  incidents: 'SOC incidents',
  rules: 'Rule health',
  logs: 'Log health',
  validation: 'Detection validation'
};

export interface IInsideOutArea {
  key: InsideOutKey;
  source: string; // the title the AI cites
  available: boolean;
  facts: string[];
}

export interface IInsideOutEvidence {
  customer: string | null;
  periodDays: number;
  areas: IInsideOutArea[];
  gatheredAt: string;
}

export const isInsideOutSource = (title: string): boolean => /^inside-out:/i.test(title.trim());

export type Basis = 'outside-in' | 'inside-out' | 'both' | 'assessment';
export const BASIS_LABEL: Record<Basis, string> = {
  'outside-in': 'Outside-in',
  'inside-out': 'Inside-out',
  both: 'Outside-in + inside-out',
  assessment: 'Analyst assessment'
};
export const basisOf = (sources: string[] | undefined): Basis => {
  const list = (sources ?? []).filter((s) => !/^\s*to verify\s*$/i.test(s));
  const inside = list.some(isInsideOutSource);
  const outside = list.some((s) => !isInsideOutSource(s));
  return inside && outside ? 'both' : inside ? 'inside-out' : outside ? 'outside-in' : 'assessment';
};

export interface IAgentStep {
  phase: 'outside-in' | 'inside-out' | 'assessment';
  label: string;
  status: 'done' | 'skipped' | 'unavailable' | 'failed';
  detail: string;
}

// The steps the agent took, from what the profile records.
export const agentSteps = (p: IThreatProfile): IAgentStep[] => {
  const steps: IAgentStep[] = [];
  const web = p.meta.webSearch;
  steps.push({
    phase: 'outside-in',
    label: 'Web research',
    status: web === 'used' ? 'done' : web === 'skipped' ? 'skipped' : web === 'failed' ? 'failed' : 'unavailable',
    detail:
      web === 'used'
        ? `Organisation, sector and region threats; ${plural(p.sources.length, 'source')}.`
        : p.meta.webSearchNote ?? (web === 'skipped' ? 'Turned off for this run.' : 'Not available.')
  });
  steps.push({
    phase: 'outside-in',
    label: 'Our MISP',
    status: !p.misp ? 'unavailable' : p.misp.error ? 'failed' : 'done',
    detail: !p.misp
      ? 'No MISP set up in Admin > Integrations.'
      : p.misp.error
        ? p.misp.error
        : `${plural(p.misp.orgEvents.length, 'event')} on the organisation; activity of ${plural(Object.keys(p.misp.actors).length, 'actor')}.`
  });
  steps.push({ phase: 'outside-in', label: 'Sector and actor knowledge', status: 'done', detail: 'Where no source was found, points are marked "Analyst assessment".' });
  if (p.evidence) {
    for (const a of p.evidence.areas) {
      steps.push({ phase: 'inside-out', label: INSIDE_OUT_LABEL[a.key], status: a.available ? 'done' : 'skipped', detail: a.facts[0] });
    }
  } else {
    steps.push({ phase: 'inside-out', label: 'Client data in AgenticSOC', status: 'skipped', detail: 'Drafted before inside-out profiling existed: refine the model to add it.' });
  }
  steps.push({
    phase: 'assessment',
    label: 'Coverage against live rules',
    status: 'done',
    detail: `${p.coverage.covered} of ${plural(p.coverage.techniques.length, 'technique')} covered${p.coverage.clientName ? ` for ${p.coverage.clientName}` : ''}.`
  });
  steps.push({
    phase: 'assessment',
    label: 'Attack map',
    status: p.attackMap ? 'done' : 'skipped',
    detail: p.attackMap ? `Drawn from ${p.attackMap.diagram}.` : p.attackMapNote ?? 'No diagram.'
  });
  return steps;
};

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
