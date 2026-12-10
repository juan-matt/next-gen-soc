import prisma from '@/utils/prisma';
import {
  COVERAGE_LABEL,
  actionText,
  actorMispText,
  coverageLines,
  IProfileCoverage,
  IThreatProfile,
  IThreatProfileDraft,
  ITechniqueCoverage,
  LEVEL_LABEL,
  NO_SOURCE_LABEL,
  onboardingOrder,
  plural,
  sourceLabels,
  USE_CASE_STATUS_LABEL,
  UseCaseLogStatus
} from '@/utils/threat-profile-types';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ParagraphChild,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TableLayoutType,
  WidthType
} from 'docx';
import path from 'node:path';
import pdfmake from 'pdfmake';
import 'server-only';

// ===================== AI schema =====================

const str = { type: 'string' } as const;
const strList = { type: 'array', items: str } as const;
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties
});
const list = (properties: Record<string, unknown>) => ({ type: 'array', items: obj(properties) });
const LEVEL = { type: 'string', enum: ['critical', 'high', 'medium', 'low'] } as const;
const HML = { type: 'string', enum: ['H', 'M', 'L'] } as const;
const sourced = list({ text: str, sources: strList });

export const PROFILE_SCHEMA = obj({
  summary: obj({
    threatLevel: LEVEL,
    overview: str,
    topThreats: list({ title: str, scenarioIds: strList, rating: LEVEL, description: str }),
    monitoringPriorities: strList
  }),
  organisation: obj({
    intro: str,
    attributes: list({ attribute: str, detail: str, sources: strList }),
    traits: list({ title: str, description: str }),
    incidentNote: str
  }),
  insideOut: obj({
    intro: str,
    items: list({ finding: str, implication: str, sources: strList })
  }),
  crownJewels: obj({
    intro: str,
    items: list({
      id: str,
      asset: str,
      whyItMatters: str,
      impact: str,
      location: str,
      sources: strList
    })
  }),
  attackSurface: obj({
    intro: str,
    items: list({ area: str, exposure: str, whyItMatters: str, sources: strList })
  }),
  landscape: obj({ intro: str, sector: sourced, region: sourced, peerIncidents: sourced }),
  actors: obj({
    intro: str,
    items: list({
      name: str,
      motivation: str,
      relevance: str,
      ttps: str,
      priority: { type: 'string', enum: ['high', 'medium', 'low'] },
      sources: strList
    })
  }),
  scenarios: obj({
    intro: str,
    items: list({
      id: str,
      scenario: str,
      crownJewels: strList,
      techniques: list({ id: str, logsToOnboard: str, suggestedRules: strList }),
      likelihood: HML,
      impact: HML,
      rating: LEVEL,
      sources: strList
    })
  }),
  useCases: obj({
    intro: str,
    items: list({
      id: str,
      useCase: str,
      scenarios: strList,
      primaryLogSources: str,
      logsReceived: strList,
      logsToOnboard: str,
      wave: { type: 'integer' },
      sources: strList
    })
  }),
  workshop: obj({ intro: str, questions: strList }),
  sources: list({ title: str, url: str })
});

// How each section is written. Mirrors the MSSP's Cyber Threat Profile template.
export const PROFILE_INSTRUCTIONS = `AUDIENCE AND STYLE
The profile is given to the client. Its readers include managers, executives and IT staff who are not security specialists. Every section must be understandable without a security background, yet precise enough for the client's IT team to act on.
- Write in clear, complete sentences, one idea per sentence. Use plain business English, no marketing words, no hype and no fear-mongering.
- Explain each technical term in plain words the first time it appears, e.g. "ransomware (malicious software that locks a company's files and demands payment)", "initial access broker (a criminal who breaks into networks and sells that access to other gangs)", "VPN (the secure remote-access gateway staff use from outside the office)". MITRE ATT&CK ids (T####) may appear only in the scenario technique lists and never replace a plain explanation.
- Always link a threat to its business consequence: stopped production or deliveries, lost revenue, leaked customer or employee data, regulatory fines, damaged reputation, or harm to a pending deal.
- Be concrete: name the real groups, products, figures and dates that the research shows, and give the date of each figure.

ACCURACY
- Use only facts shown by the research notes, the uploaded files or the analyst notes. Never invent incidents, customers, figures, dates, group names or URLs.
- Keep facts and judgements apart. For an inference, say "probably" or "likely". For something about the client's own environment that only the client can tell, say "To confirm with the client".
- If the research may describe a different organisation with a similar name (wrong country, website or sector), do not use it.
- When sources disagree, give both values and their sources. When nothing reliable was found, say so plainly instead of guessing.
- Prefer recent information (last 18 months) and say when a fact is older.
- In every "sources" array, give the TITLES of the sources you used, exactly as written in the top-level "sources" list (outside-in), or the inside-out evidence titles ("Inside-out: ...") when the point rests on the client's own data. Use both kinds when both support it. Leave the array empty when a point is your own professional assessment and not taken from a listed source.
- OUTSIDE-IN AND INSIDE-OUT: build the profile from both views. Outside-in is what the world shows (web research, sector and regional threats, threat actors). Inside-out is what the client's own environment shows (asset inventory, SOC incidents, rule and log health, detection validation, the documents and notes they shared). Where the two agree, say so; where inside-out evidence contradicts an outside-in assumption, follow the evidence and say what it changed.

SECTIONS

summary
- threatLevel: overall threat level.
- overview: ONE paragraph of 5-7 sentences for a busy executive: what the organisation is, why attackers would be interested in it (sector, region, size, structure, live events), the most likely way an attack would happen and what it would cost the business, and whether any incident involving the organisation was found.
- topThreats: 4-7 items, most severe first. title is short and plain (e.g. "Break-in through the remote-access gateway leading to a company-wide ransomware attack"). scenarioIds lists the TS ids it summarises. description is 3-4 sentences: how the attack would happen in plain words, which real groups do this, and what it would mean for the business.
- monitoringPriorities: 6-10 actions, each one sentence starting with a verb, saying what to do and why in plain words (e.g. "Collect logs from every site's VPN and firewall and alert on repeated failed logins, because stolen or guessed remote-access passwords are the most common way in for ransomware groups.").

organisation (section 1)
- intro: 2-3 sentences: what they do, since when, where, who they supply.
- attributes: 8-14 rows such as Business, Business segments, Footprint, Headquarters, Workforce, Revenue, Named customers, Ownership, Acquisitions, Live corporate event, Partnerships, IT organisation. detail is specific (names, numbers, years). Say when sources disagree and when nothing reliable was found.
- traits: 3-5 "traits that shape the threat profile": title (short) and description (3-4 sentences: the trait, why it attracts or helps attackers, and what it means for the business).
- incidentNote: 1-3 sentences on whether any public cyber incident, breach or leak-site listing involving the organisation, its subsidiaries or owners was found, and how far back the search looked. If none was found, say that this does not prove no incident happened.

insideOut (inside-out findings, shown in the summary)
- intro: 2-3 sentences on what internal evidence was available and what was missing (say plainly which areas had no data, e.g. "No detection validation test has been run yet").
- items: 4-8 findings from the inside-out evidence only, most important first. finding is 1-2 sentences with the concrete fact (products, counts, which logs stopped, which techniques were missed in testing). implication is 1-2 sentences on what it means for the threat profile (a scenario that is more likely, a blind spot, a crown jewel to confirm). sources: the inside-out evidence titles used. If no internal evidence exists, return one item saying so, with empty sources.

crownJewels (section 2)
- intro: 2-3 sentences: what crown jewels are (the systems, data and processes the business cannot run or compete without), whether diagrams or architecture documents were provided (if not, every location is "To confirm with the client"), and that the list is ranked by harm to the business.
- items: 6-10 with ids CJ1, CJ2 ... asset (plain name, e.g. "Production planning and ERP system"), whyItMatters (2 sentences), impact (2 sentences on the business consequence, with a realistic example such as days of stopped deliveries), location ("To confirm with the client" unless a file shows it), sources.

attackSurface (section 3)
- intro: 2-3 sentences: what the attack surface is (the ways an attacker could reach the organisation from outside) and that each exposure is likely, not confirmed by a scan.
- items: 6-10 areas (remote access and edge devices, third-party and supplier access, email and user accounts, cloud services, public websites, factory or OT systems, mobile devices and messaging...). exposure and whyItMatters are 2-3 sentences each, in plain words, with the real attack technique or campaign that makes it relevant.

landscape (section 4)
- intro: 3-4 sentences summarising how the threat to this sector and region is developing, and what was NOT found.
- sector, region, peerIncidents: 4-7 each. Each item is 2-3 sentences: the fact with its figure and date, then one sentence on why it matters for this organisation.

actors (section 5)
- intro: 2-3 sentences on which kinds of attackers matter most and why.
- items: 5-10 groups or actor types. name: the group name, plus a short plain description (e.g. "Akira (ransomware gang)"). motivation: 1 sentence. relevance: 2-3 sentences on why this group matters to THIS organisation, citing what it has done to similar companies. ttps: 2-3 sentences describing how it typically attacks, in plain words. priority, sources.

scenarios (section 6)
- intro: 2-3 sentences: what the scenarios are based on and what assumption the likelihood uses.
- items: 6-10 with ids TS1, TS2 ... scenario is a short attack story of 3-5 sentences that a non-specialist can follow: who attacks, how they get in, what they do next, and how the business is hurt. crownJewels lists CJ ids (or e.g. "Finance"). techniques: 4-8 MITRE ATT&CK technique ids (Enterprise T#### or T####.###, ICS T0###) with logsToOnboard = the log source needed for that technique that the client does not send yet ("" if none or unknown). suggestedRules: 1-3 names of detection rules the SOC could add to catch that technique in this scenario. Each is a short, descriptive rule name a non-specialist can understand, naming the behaviour and where it is seen (e.g. "Many failed VPN logins followed by a successful login", "New administrator account created on a server", "Mass file renaming on a file server"). Names only: never write query code, rule logic or field names. likelihood and impact H/M/L, rating. sources: titles backing the scenario (outside-in and/or inside-out; e.g. the incidents that show it is happening).

useCases (section 7, detection and monitoring priorities)
- intro: 2-3 sentences: what a detection use case is (an alert rule the SOC runs to spot a specific attack step) and how they are ordered (scenarios covered, speed of cutting risk).
- items: 12-20 with ids UC1, UC2 ... useCase says in plain words what is detected and why it matters (1-2 sentences, e.g. "Many failed VPN logins followed by a success from an unusual country: a sign of a guessed or stolen password"). scenarios (TS ids), primaryLogSources, logsReceived (ONLY exact log type names from the client's list below that feed it), logsToOnboard (what still has to be onboarded, "" if nothing), wave 1 (do first: edge, identity, endpoint), 2, or 3 (deeper application and OT). sources: titles backing it (e.g. "Inside-out: detection validation" when testing showed the gap).

workshop (section 8)
- intro: 1-2 sentences on why the answers matter (they confirm or correct the assumptions in this profile).
- questions: 12-20 concrete questions written so a non-specialist manager can answer or forward them, each with a short reason where it helps (sites in scope, ERP hosting, remote-access and firewall products and whether MFA is used, supplier access, Active Directory design, email platform, endpoint protection, separation of factory systems, backups and restore tests, where designs and intellectual property are stored, live events, unreported incidents, logs collected today).

sources: every real URL used (from the research notes or files) with a readable title. Do not list URLs that were not in the research or files.`;

// ===================== Coverage (worked out by the app) =====================

const ruleName = (detection: string, fallback: string): string =>
  /\brule\s+([A-Za-z0-9_]+)\s*\{/.exec(detection)?.[1] ?? fallback;

const normTechnique = (id: string): string => id.trim().toUpperCase().replace(/\s+/g, '');

export const computeCoverage = async (
  draft: IThreatProfileDraft,
  client: { id: string; name: string; logTypes: string[] } | null
): Promise<IProfileCoverage> => {
  const [rules, onRows] = await Promise.all([
    prisma.rules.findMany({
      select: {
        id: true,
        detection: true,
        useCase: {
          select: { name: true, deletedAt: true, techniques: { select: { code: true } } }
        }
      },
      where: { deletedAt: null }
    }),
    client
      ? prisma.detailRules.findMany({
          select: { ruleId: true, chronicleArchive: true, chronicleLiveStatus: true },
          where: { customerId: client.id, deletedAt: null }
        })
      : Promise.resolve([])
  ]);
  const library = rules.filter((rule) => rule.useCase && !rule.useCase.deletedAt);
  const onIds = new Set(
    onRows
      .filter((row) => row.chronicleArchive !== true && row.chronicleLiveStatus !== false)
      .map((row) => row.ruleId)
  );
  // Without a client, measure the library itself.
  const isOn = (ruleId: string): boolean => (client ? onIds.has(ruleId) : true);

  // technique code -> rules
  const byCode = new Map<string, { name: string; on: boolean }[]>();
  for (const rule of library) {
    const name = ruleName(rule.detection, rule.useCase!.name);
    for (const technique of rule.useCase!.techniques) {
      const code = normTechnique(technique.code);
      const entry = byCode.get(code) ?? [];
      if (!entry.some((r) => r.name === name)) entry.push({ name, on: isOn(rule.id) });
      byCode.set(code, entry);
    }
  }
  const rulesWhere = (test: (code: string) => boolean) =>
    [...byCode.entries()].filter(([code]) => test(code)).flatMap(([, entries]) => entries);
  const names = (entries: { name: string }[]): string[] => [...new Set(entries.map((e) => e.name))];

  // Technique usage across scenarios, in first-seen order.
  const usage = new Map<string, { usedIn: string[]; onboard: string[]; suggested: string[] }>();
  for (const scenario of draft.scenarios.items) {
    for (const technique of scenario.techniques) {
      const code = normTechnique(technique.id);
      if (!/^T\d{4}(\.\d{3})?$/.test(code)) continue;
      const entry = usage.get(code) ?? { usedIn: [], onboard: [], suggested: [] };
      for (const name of technique.suggestedRules ?? []) {
        const clean = String(name).trim();
        if (clean && !entry.suggested.some((s) => s.toLowerCase() === clean.toLowerCase())) entry.suggested.push(clean);
      }
      if (!entry.usedIn.includes(scenario.id)) entry.usedIn.push(scenario.id);
      if (technique.logsToOnboard?.trim() && !entry.onboard.includes(technique.logsToOnboard.trim())) {
        entry.onboard.push(technique.logsToOnboard.trim());
      }
      usage.set(code, entry);
    }
  }

  const codes = [...usage.keys()];
  const parents = [...new Set(codes.map((code) => code.split('.')[0]))];
  const known = await prisma.techniques.findMany({
    select: {
      code: true,
      name: true,
      dataSourceTechniques: {
        select: {
          dataSource: {
            select: { dataSourceLogTypes: { select: { logType: true }, where: { deletedAt: null } } }
          }
        },
        where: { deletedAt: null }
      }
    },
    where: { code: { in: [...new Set([...codes, ...parents])] }, deletedAt: null }
  });
  const techniqueInfo = new Map(known.map((t) => [normTechnique(t.code), t]));
  const clientLogs = new Map((client?.logTypes ?? []).map((log) => [log.toLowerCase(), log]));

  const techniques: ITechniqueCoverage[] = codes.map((code) => {
    const parent = code.split('.')[0];
    const exact = byCode.get(code) ?? [];
    const children = code.includes('.') ? [] : rulesWhere((c) => c.startsWith(`${code}.`));
    const related = code.includes('.')
      ? rulesWhere((c) => c === parent || (c.startsWith(`${parent}.`) && c !== code))
      : [];
    const exactOn = exact.filter((r) => r.on);
    const childOn = children.filter((r) => r.on);

    let status: ITechniqueCoverage['status'] = 'not';
    let rulesOn: string[] = [];
    if (exactOn.length) {
      status = 'covered';
      rulesOn = names([...exactOn, ...childOn]);
    } else if (childOn.length) {
      status = 'partial';
      rulesOn = names(childOn);
    }
    const switchOn = status === 'covered' ? [] : names([...exact, ...children].filter((r) => !r.on));
    const extend = status === 'not' && !switchOn.length ? names(related).slice(0, 3) : [];
    const action =
      status === 'covered'
        ? 'None needed'
        : switchOn.length
          ? `Switch on ${switchOn.join(', ')}.`
          : status === 'partial'
            ? 'Check that the sub-technique rules are enough, or add a new rule.'
            : extend.length
              ? `Extend ${extend.join(', ')}, or add a new rule.`
              : 'Add a new rule.';
    const needsRule = status !== 'covered' && !switchOn.length;

    const info = techniqueInfo.get(code) ?? techniqueInfo.get(parent);
    const logsReceived = [
      ...new Set(
        (info?.dataSourceTechniques ?? [])
          .flatMap((dst) => dst.dataSource.dataSourceLogTypes.map((l) => l.logType))
          .map((log) => clientLogs.get(log.toLowerCase()))
          .filter((log): log is string => !!log)
      )
    ];
    const entry = usage.get(code)!;
    return {
      id: code,
      name: techniqueInfo.get(code)?.name ?? null,
      usedIn: entry.usedIn,
      status,
      rules: rulesOn,
      switchOn,
      extend,
      action,
      ...(needsRule && usage.get(code)!.suggested.length && { suggestedRules: usage.get(code)!.suggested.slice(0, 4) }),
      logsReceived,
      logsToOnboard: status === 'covered' ? '' : entry.onboard.join('; ')
    };
  });

  const notCovered = techniques.filter((t) => t.status === 'not');
  const switchable = notCovered.filter((t) => t.switchOn.length);
  const onboardFirst = [
    ...new Set(
      draft.useCases.items
        .filter((item) => item.wave === Math.min(...draft.useCases.items.map((i) => i.wave)))
        .map((item) => item.logsToOnboard.trim())
        .filter(Boolean)
    )
  ];

  return {
    ruleCount: library.length,
    onCount: client ? library.filter((rule) => onIds.has(rule.id)).length : library.length,
    clientName: client?.name ?? null,
    techniques,
    covered: techniques.filter((t) => t.status === 'covered').length,
    partial: techniques.filter((t) => t.status === 'partial').length,
    notCovered: notCovered.length,
    switchOnRules: [...new Set(switchable.flatMap((t) => t.switchOn))],
    switchOnTechniques: switchable.length,
    needRule: notCovered.length - switchable.length,
    onboardFirst
  };
};

export const computeUseCaseStatus = (
  draft: IThreatProfileDraft,
  clientLogTypes: string[] | null
): Record<string, UseCaseLogStatus> => {
  const status: Record<string, UseCaseLogStatus> = {};
  for (const item of draft.useCases.items) {
    if (!clientLogTypes) {
      status[item.id] = 'unknown';
      continue;
    }
    const received = item.logsReceived.length > 0;
    const onboard = !!item.logsToOnboard.trim();
    status[item.id] = received ? (onboard ? 'partial' : 'received') : 'onboard';
  }
  return status;
};

// ===================== Word and PDF export =====================
// The profile is first turned into plain blocks, so the Word and PDF files
// carry exactly the same content.

interface IInline {
  text: string;
  bold?: boolean;
  italics?: boolean;
  url?: string;
}
// Line shown in exported files (Word and PDF).
export const GENERATED_BY = 'Generated by AI-NextGen SOC';
// Titles saved before this change end with "(AI draft)"; exports drop it.
export const exportTitle = (title: string): string => title.replace(/\s*\(AI draft\)\s*$/i, '').trim();

type DocBlock =
  | { kind: 'title'; text: string }
  | { kind: 'heading'; text: string; level: 2 | 3 }
  | { kind: 'para'; parts: IInline[] }
  | { kind: 'bullet'; parts: IInline[] }
  | { kind: 'table'; headers: string[]; rows: string[][]; widths: number[] };

const sourceText = (sources: string[]): string => sourceLabels(sources).join('; ');
const withSources = (item: { text: string; sources: string[] }): string => {
  const labels = sourceLabels(item.sources).filter((s) => s !== NO_SOURCE_LABEL);
  return labels.length ? `${item.text} (${labels.join('; ')})` : item.text;
};

export const formatProfileDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const profileBlocks = (p: IThreatProfile): DocBlock[] => {
  const c = p.coverage;
  const blocks: DocBlock[] = [];
  const heading = (text: string, level: 2 | 3 = 2): void => void blocks.push({ kind: 'heading', text, level });
  const para = (text: string, options: { italics?: boolean } = {}): void =>
    void blocks.push({ kind: 'para', parts: [{ text, italics: options.italics }] });
  const lead = (kind: 'para' | 'bullet', bold: string, rest: string): void =>
    void blocks.push({ kind, parts: [{ text: bold, bold: true }, { text: rest }] });
  const bullet = (text: string): void => void blocks.push({ kind: 'bullet', parts: [{ text }] });
  const table = (headers: string[], rows: string[][], widths: number[]): void =>
    void blocks.push({ kind: 'table', headers, rows, widths });

  blocks.push({ kind: 'title', text: exportTitle(p.title) });
  para(`${formatProfileDate(p.date)}${p.meta.author ? ` · Prepared by ${p.meta.author}` : ''}`);
  para(GENERATED_BY, { italics: true });

  // Executive summary
  heading('Executive summary');
  lead('para', 'Overall threat level: ', `${LEVEL_LABEL[p.summary.threatLevel]}. ${p.summary.overview}`);
  heading('Top threats', 3);
  for (const t of p.summary.topThreats) {
    lead(
      'bullet',
      `${t.title}${t.scenarioIds.length ? ` (${t.scenarioIds.join(', ')})` : ''} `,
      `${LEVEL_LABEL[t.rating]}. ${t.description}`
    );
  }
  heading('Headline monitoring priorities', 3);
  p.summary.monitoringPriorities.forEach(bullet);
  para(
    p.evidence
      ? 'This profile combines two views: outside-in (public research on the organisation, its sector, region and threat actors) and inside-out (the environment as our SOC sees it: assets, incidents, rule and log health, detection tests, and the documents shared with us). Each row names the sources it rests on.'
      : 'This profile was drafted from outside-in research (public sources on the organisation, its sector, region and threat actors).',
    { italics: true }
  );
  if (p.insideOut) {
    heading('Inside-out findings', 3);
    para(p.insideOut.intro);
    table(
      ['Finding', 'What it means for the threat profile', 'Evidence'],
      p.insideOut.items.map((f) => [f.finding, f.implication, sourceText(f.sources)]),
      [42, 40, 18]
    );
  }

  // 1. Organisation
  heading('1. Organisation profile');
  para(p.organisation.intro);
  table(
    ['Attribute', 'Detail', 'Source'],
    p.organisation.attributes.map((a) => [a.attribute, a.detail, sourceText(a.sources)]),
    [18, 57, 25]
  );
  heading('Traits that shape the threat profile', 3);
  for (const t of p.organisation.traits) lead('bullet', `${t.title}. `, t.description);
  para(p.organisation.incidentNote);
  if (p.misp && !p.misp.error) {
    para(
      p.misp.orgEvents.length
        ? `Our threat intelligence platform (MISP) holds ${plural(p.misp.orgEvents.length, 'event')} from the last 12 months that ${p.misp.orgEvents.length === 1 ? 'mentions' : 'mention'} ${exportTitle(p.title).replace(/^Cyber Threat Profile\s*[—-]\s*/, '')} or its website. The details are discussed with the client directly.`
        : 'Our threat intelligence platform (MISP) holds no event from the last 12 months that mentions the organisation or its website.'
    );
  }

  // 2. Crown jewels
  heading('2. Crown jewels and critical business processes');
  para(p.crownJewels.intro);
  table(
    ['#', 'Asset or process', 'Why it matters', 'Impact if compromised', 'Where it is held', 'Source'],
    p.crownJewels.items.map((i) => [i.id, i.asset, i.whyItMatters, i.impact, i.location, sourceText(i.sources)]),
    [6, 18, 22, 22, 12, 20]
  );

  // 3. Attack surface
  heading('3. Attack surface');
  para(p.attackSurface.intro);
  table(
    ['Area', 'Likely exposure', 'Why it matters', 'Source'],
    p.attackSurface.items.map((i) => [i.area, i.exposure, i.whyItMatters, sourceText(i.sources)]),
    [20, 30, 30, 20]
  );

  // 4. Landscape
  heading('4. Threat landscape');
  para(p.landscape.intro);
  heading('Sector', 3);
  p.landscape.sector.forEach((i) => bullet(withSources(i)));
  heading('Region', 3);
  p.landscape.region.forEach((i) => bullet(withSources(i)));
  heading('Relevant peer incidents', 3);
  p.landscape.peerIncidents.forEach((i) => bullet(withSources(i)));

  // 5. Actors
  heading('5. Threat actors');
  para(p.actors.intro);
  table(
    ['Actor', 'Motivation', 'Relevance', 'Typical TTPs', 'Priority', 'Source', ...(p.misp ? ['Seen in our MISP (12 months)'] : [])],
    p.actors.items.map((a) => [
      a.name,
      a.motivation,
      a.relevance,
      a.ttps,
      LEVEL_LABEL[a.priority],
      sourceText(a.sources),
      ...(p.misp ? [actorMispText(p.misp, a.name) ?? '-'] : [])
    ]),
    p.misp ? [13, 12, 24, 22, 7, 12, 10] : [14, 14, 26, 24, 8, 14]
  );

  // 6. Scenarios
  heading('6. Priority threat scenarios');
  para(p.scenarios.intro);
  table(
    ['ID', 'Scenario', 'Crown jewels hit', 'Key MITRE ATT&CK techniques', 'Likelihood', 'Impact', 'Rating', 'Source'],
    p.scenarios.items.map((s) => [
      s.id,
      s.scenario,
      s.crownJewels.join(', '),
      s.techniques.map((t) => t.id).join(', '),
      s.likelihood,
      s.impact,
      LEVEL_LABEL[s.rating],
      sourceText(s.sources ?? [])
    ]),
    [5, 35, 10, 17, 6, 6, 7, 14]
  );

  // 6.1 Coverage
  heading('6.1 Detection coverage against current rules');
  para(
    c.clientName
      ? `Worked out by the app, not by the AI, against the ${plural(c.ruleCount, 'rule')} of the detection rule library (${c.onCount} switched on for ${c.clientName}).`
      : `Worked out by the app, not by the AI, against the ${plural(c.ruleCount, 'rule')} of the detection rule library. No client was chosen, so every library rule counts as switched on.`
  );
  coverageLines(c).forEach((line) => para(line));
  table(
    ['Technique', 'Used in', 'Coverage', 'Rules that cover it', 'Recommended action', 'Logs'],
    c.techniques.map((t) => [
      t.name ? `${t.id} ${t.name}` : t.id,
      t.usedIn.join(', '),
      COVERAGE_LABEL[t.status],
      t.rules.join(', ') || 'None',
      actionText(t),
      [
        t.logsReceived.length ? `Already received: ${t.logsReceived.join(', ')}` : '',
        t.logsToOnboard ? `To onboard: ${t.logsToOnboard}` : ''
      ]
        .filter(Boolean)
        .join('\n') || '—'
    ]),
    [14, 10, 10, 22, 22, 22]
  );

  // 7. Use cases
  const logs = p.meta.clientLogTypes;
  heading('7. Detection and monitoring priorities');
  para(p.useCases.intro);
  para(
    p.meta.comparedClient
      ? `Compared with the ${plural(logs?.length ?? 0, 'log type')} ${p.meta.comparedClient} sends.`
      : "Not compared with a client's logs."
  );
  table(
    ['#', 'Detection use case', 'Scenarios', 'Primary log sources', 'Logs we receive', 'Wave'],
    p.useCases.items.map((u) => [
      u.id,
      u.useCase,
      u.scenarios.join(', '),
      u.primaryLogSources,
      [
        USE_CASE_STATUS_LABEL[p.useCaseStatus[u.id] ?? 'unknown'],
        u.logsReceived.length ? `Already received: ${u.logsReceived.join(', ')}` : '',
        u.logsToOnboard ? `To onboard: ${u.logsToOnboard}` : ''
      ]
        .filter(Boolean)
        .join('\n'),
      String(u.wave)
    ]),
    [6, 32, 10, 20, 26, 6]
  );
  para(`Log onboarding order: ${onboardingOrder(p)}`);

  // 8. Workshop
  heading('8. Assumptions and questions for the client workshop');
  para(p.workshop.intro);
  p.workshop.questions.forEach(bullet);

  // Sources
  heading('Sources');
  para(
    p.meta.webSearch === 'used'
      ? `The web was searched for this draft${p.meta.webSearchBy ? ` (${p.meta.webSearchBy})` : ''}.`
      : 'The web was not searched for this draft.'
  );
  for (const s of p.sources) {
    blocks.push({ kind: 'bullet', parts: [{ text: `${s.title} (` }, { text: s.url, url: s.url }, { text: ')' }] });
  }
  if (p.evidence) {
    heading('Inside-out evidence', 3);
    para(`From our SOC's records${p.evidence.customer ? ` for ${p.evidence.customer}` : ''} on ${formatProfileDate(p.evidence.gatheredAt)} (incidents: last ${p.evidence.periodDays} days). Counts only; no hostnames, addresses or incident details.`);
    for (const a of p.evidence.areas) lead('bullet', `${a.source}: `, a.facts.join(' '));
  }
  return blocks;
};

// ----- Word -----

const FONT = 'Calibri';
const HEADER_FILL = 'E7E6E6';
const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' };

const runs = (text: string, options: { bold?: boolean; size?: number } = {}): TextRun[] =>
  text.split('\n').map(
    (line, index) =>
      new TextRun({ text: line, bold: options.bold, size: options.size, break: index ? 1 : 0, font: FONT })
  );

const inlineRuns = (parts: IInline[]): ParagraphChild[] =>
  parts.map((part) =>
    part.url
      ? new ExternalHyperlink({
          link: part.url,
          children: [new TextRun({ text: part.text, style: 'Hyperlink', font: FONT })]
        })
      : new TextRun({ text: part.text, bold: part.bold, italics: part.italics, font: FONT })
  );

const docxTable = (headers: string[], rows: string[][], widths: number[]): Table => {
  const total = widths.reduce((a, b) => a + b, 0);
  const pct = widths.map((w) => Math.round((w / total) * 9638)); // A4 text width in DXA
  const cell = (text: string, index: number, isHeader: boolean) =>
    new TableCell({
      width: { size: pct[index], type: WidthType.DXA },
      borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
      shading: isHeader ? { type: ShadingType.CLEAR, color: 'auto', fill: HEADER_FILL } : undefined,
      margins: { top: 60, bottom: 60, left: 80, right: 80 },
      children: [new Paragraph({ children: runs(text || '-', { bold: isHeader, size: 17 }) })]
    });
  // Fixed layout: Word keeps these widths and wraps long rule names inside the
  // cell instead of widening the column past the page margin.
  return new Table({
    width: { size: 9638, type: WidthType.DXA },
    columnWidths: pct,
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, i, true)) }),
      ...rows.map((row) => new TableRow({ children: row.map((value, i) => cell(value, i, false)) }))
    ]
  });
};

export const buildProfileDocx = async (profile: IThreatProfile): Promise<Buffer> => {
  const children: (Paragraph | Table)[] = profileBlocks(profile).map((block) => {
    switch (block.kind) {
      case 'title':
        return new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: block.text, font: FONT })] });
      case 'heading':
        return new Paragraph({
          heading: block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          spacing: { before: 240, after: 120 },
          children: [new TextRun({ text: block.text, font: FONT })]
        });
      case 'para':
        return new Paragraph({ spacing: { after: 120 }, children: inlineRuns(block.parts) });
      case 'bullet':
        return new Paragraph({
          numbering: { reference: 'bullets', level: 0 },
          spacing: { after: 80 },
          children: inlineRuns(block.parts)
        });
      case 'table':
        return docxTable(block.headers, block.rows, block.widths);
    }
  });

  const doc = new Document({
    creator: GENERATED_BY,
    title: exportTitle(profile.title),
    styles: {
      default: { document: { run: { font: FONT, size: 20 } } }
    },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 540, hanging: 270 } } }
            }
          ]
        }
      ]
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 }
          }
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [new TextRun({ text: GENERATED_BY, italics: true, size: 16, color: '7F7F7F' })]
              })
            ]
          })
        },
        children
      }
    ]
  });
  return Packer.toBuffer(doc);
};

// ----- PDF -----

let pdfReady = false;
const pdfMaker = (): typeof pdfmake => {
  if (!pdfReady) {
    // The bundler rewrites require.resolve, so the fonts are found from the app folder.
    const fontDir = path.join(process.cwd(), 'node_modules', 'pdfmake', 'fonts', 'Roboto');
    pdfmake.setFonts({
      Roboto: {
        normal: path.join(fontDir, 'Roboto-Regular.ttf'),
        bold: path.join(fontDir, 'Roboto-Medium.ttf'),
        italics: path.join(fontDir, 'Roboto-Italic.ttf'),
        bolditalics: path.join(fontDir, 'Roboto-MediumItalic.ttf')
      }
    });
    // The profile never needs outside files: only the bundled fonts may be read.
    pdfmake.setUrlAccessPolicy(() => false);
    pdfmake.setLocalAccessPolicy((file: string) => path.resolve(file).startsWith(fontDir));
    pdfReady = true;
  }
  return pdfmake;
};

const pdfInline = (parts: IInline[]) =>
  parts.map((part) =>
    part.url
      ? { text: part.text, link: part.url, color: '#1F4E79', decoration: 'underline' }
      : { text: part.text, bold: part.bold, italics: part.italics }
  );

export const buildProfilePdf = async (profile: IThreatProfile): Promise<Buffer> => {
  const content = profileBlocks(profile).map((block) => {
    switch (block.kind) {
      case 'title':
        return { text: block.text, style: 'title' };
      case 'heading':
        return { text: block.text, style: block.level === 2 ? 'h2' : 'h3' };
      case 'para':
        return { text: pdfInline(block.parts), margin: [0, 0, 0, 6] };
      case 'bullet':
        return { ul: [{ text: pdfInline(block.parts) }], margin: [0, 0, 0, 3] };
      case 'table': {
        const total = block.widths.reduce((a, b) => a + b, 0);
        return {
          margin: [0, 2, 0, 8],
          fontSize: 8,
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#BFBFBF',
            vLineColor: () => '#BFBFBF',
            fillColor: (row: number) => (row === 0 ? '#E7E6E6' : null),
            paddingLeft: () => 4,
            paddingRight: () => 4,
            paddingTop: () => 3,
            paddingBottom: () => 3
          },
          table: {
            headerRows: 1,
            dontBreakRows: false,
            widths: block.widths.map((w) => `${((w / total) * 100).toFixed(2)}%`),
            body: [
              block.headers.map((h) => ({ text: h, bold: true })),
              ...block.rows.map((row) => row.map((value) => ({ text: value || '-' })))
            ]
          }
        };
      }
    }
  });
  const doc = {
    pageSize: 'A4',
    pageMargins: [56, 56, 56, 56],
    info: { title: exportTitle(profile.title), creator: GENERATED_BY, producer: 'AgenticSOC' },
    defaultStyle: { font: 'Roboto', fontSize: 10, lineHeight: 1.15 },
    styles: {
      title: { fontSize: 22, bold: true, color: '#1F3864', margin: [0, 0, 0, 6] },
      h2: { fontSize: 14, bold: true, color: '#2F5496', margin: [0, 12, 0, 6] },
      h3: { fontSize: 11.5, bold: true, color: '#2F5496', margin: [0, 8, 0, 4] }
    },
    footer: (page: number, pages: number) => ({
      columns: [
        { text: GENERATED_BY, italics: true },
        { text: `${page} / ${pages}`, alignment: 'right' }
      ],
      fontSize: 8,
      color: '#7F7F7F',
      margin: [56, 20, 56, 0]
    }),
    content
  };
  return pdfMaker().createPdf(doc).getBuffer();
};
