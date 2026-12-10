'use client';

import { FilterBar, FilterSelect, SearchField } from '@/components/threat-intel/TiShared';
import {
  actionLabel,
  actorMispText,
  agentSteps,
  BASIS_LABEL,
  basisOf,
  COVERAGE_LABEL,
  IAgentStep,
  INSIDE_OUT_LABEL,
  isInsideOutSource,
  IThreatProfile,
  ITechniqueCoverage,
  Level,
  LEVEL_LABEL,
  coverageLines,
  onboardingOrder,
  plural,
  sourceLabels,
  USE_CASE_STATUS_LABEL,
  UseCaseLogStatus
} from '@/utils/threat-profile-types';
import {
  Box,
  Chip,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow
} from '@mui/material';
import RuleDraftDialog, { IRuleDraftPreset } from '@/components/use-case/RuleDraftDialog';
import AttackMapView from '@/components/threat-intel/AttackMapView';
import useSession from '@/contexts/ContextSession';
import { IRuleDraft } from '@/hooks/useRuleDraft';
import { useTiData } from '@/hooks/useThreatIntel';
import Link from 'next/link';
import { ReactElement, ReactNode, useMemo, useState } from 'react';

// Renders a Cyber Threat Profile (format v2) like the MSSP's Word template:
// executive summary, then numbered sections, split over eight tabs (with the
// attack map).

export const PROFILE_TABS = [
  'Summary',
  'Organisation',
  'Threats',
  'Attack map',
  'Coverage',
  'Priorities',
  'Workshop',
  'Sources'
] as const;

const LEVEL_COLOR: Record<Level, 'error' | 'warning' | 'info' | 'success'> = {
  critical: 'error',
  high: 'error',
  medium: 'warning',
  low: 'success'
};
const COVERAGE_COLOR: Record<ITechniqueCoverage['status'], 'success' | 'warning' | 'error'> = {
  covered: 'success',
  partial: 'warning',
  not: 'error'
};
const LOG_STATUS_COLOR: Record<UseCaseLogStatus, 'success' | 'warning' | 'error' | 'default'> = {
  received: 'success',
  partial: 'warning',
  onboard: 'error',
  unknown: 'default'
};

const has = (values: (string | undefined | null)[], search: string): boolean =>
  !search || values.some((value) => value?.toLowerCase().includes(search.toLowerCase()));

export function LevelChip(props: { level: Level; variant?: 'outlined' | 'filled' }): ReactElement {
  return (
    <Chip
      size="small"
      variant={props.variant ?? 'outlined'}
      color={LEVEL_COLOR[props.level] ?? 'default'}
      label={LEVEL_LABEL[props.level] ?? props.level}
      sx={{ fontWeight: 600 }}
    />
  );
}

function H2(props: { children: ReactNode }): ReactElement {
  return <Box className="mt-2 mb-2 text-lg font-bold">{props.children}</Box>;
}
function H3(props: { children: ReactNode }): ReactElement {
  return <Box className="mt-4 mb-1 text-base font-bold">{props.children}</Box>;
}
function P(props: { children: ReactNode }): ReactElement {
  return <Box className="mb-2 text-sm leading-relaxed whitespace-pre-wrap">{props.children}</Box>;
}
function Bullets(props: { items: ReactNode[]; ordered?: boolean }): ReactElement {
  const className = `ml-5 space-y-1.5 text-sm leading-relaxed ${props.ordered ? 'list-decimal' : 'list-disc'}`;
  const items = props.items.map((item, index) => <li key={index}>{item}</li>);
  return props.ordered ? <ol className={className}>{items}</ol> : <ul className={className}>{items}</ul>;
}
function Empty(): ReactElement {
  return (
    <Box className="text-sm" sx={{ color: 'text.secondary' }}>
      Nothing matches the filters.
    </Box>
  );
}

function DataTable(props: {
  headers: string[];
  rows: ReactNode[][];
  widths?: (number | undefined)[];
}): ReactElement {
  if (!props.rows.length) return <Empty />;
  return (
    <Box className="overflow-x-auto">
      <Table size="small" sx={{ '& td, & th': { verticalAlign: 'top', fontSize: 13 } }}>
        <TableHead>
          <TableRow>
            {props.headers.map((header, index) => (
              <TableCell
                key={header}
                sx={{ fontWeight: 700, minWidth: props.widths?.[index], whiteSpace: 'nowrap' }}
              >
                {header}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {props.rows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <TableCell key={cellIndex}>{cell}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

// ===================== Tabs =====================

export default function ThreatProfileView(props: {
  profile: IThreatProfile;
  tab: number;
  modelId?: string;
  customerId?: string | null;
}): ReactElement {
  const p = props.profile;
  const urlByTitle = useMemo(() => new Map(p.sources.map((s) => [s.title, s.url])), [p.sources]);

  const Sources = (sourceProps: { items: string[] }): ReactElement => {
    return (
      <Box component="span" className="text-xs">
        {sourceLabels(sourceProps.items).map((title, index) => {
          const url = urlByTitle.get(title);
          return (
            <Box component="span" key={index}>
              {index ? '; ' : ''}
              {url ? (
                <a href={url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {title}
                </a>
              ) : isInsideOutSource(title) ? (
                <Box component="span" sx={{ color: 'secondary.main', fontWeight: 600 }}>
                  {title}
                </Box>
              ) : (
                title
              )}
            </Box>
          );
        })}
      </Box>
    );
  };

  switch (props.tab) {
    case 0:
      return <SummaryTab profile={p} Sources={Sources} />;
    case 1:
      return <OrganisationTab profile={p} Sources={Sources} />;
    case 2:
      return <ThreatsTab profile={p} Sources={Sources} />;
    case 3:
      return <AttackMapView profile={p} />;
    case 4:
      return <CoverageTab profile={p} modelId={props.modelId} customerId={props.customerId ?? null} />;
    case 5:
      return <PrioritiesTab profile={p} Sources={Sources} />;
    case 6:
      return <WorkshopTab profile={p} />;
    default:
      return <SourcesTab profile={p} />;
  }
}

type SourcesComponent = (props: { items: string[] }) => ReactElement;

const STEP_COLOR: Record<IAgentStep['status'], string> = { done: 'success.main', skipped: 'text.disabled', unavailable: 'warning.main', failed: 'error.main' };
const PHASES: [IAgentStep['phase'], string, string][] = [
  ['outside-in', '1. Outside-in', 'What the world shows about the organisation'],
  ['inside-out', '2. Inside-out', "What the client's own environment shows"],
  ['assessment', '3. Assessment', 'Checked against what the SOC runs today']
];

// Every sourced row: how many rest on outside-in, inside-out or both.
const basisCounts = (p: IThreatProfile): Record<string, number> => {
  const rows = [
    ...p.organisation.attributes,
    ...(p.insideOut?.items ?? []),
    ...p.crownJewels.items,
    ...p.attackSurface.items,
    ...p.landscape.sector,
    ...p.landscape.region,
    ...p.landscape.peerIncidents,
    ...p.actors.items,
    ...p.scenarios.items,
    ...p.useCases.items
  ];
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const b = basisOf((r as { sources?: string[] }).sources);
    counts[b] = (counts[b] ?? 0) + 1;
  }
  return counts;
};

function AgentPanel({ profile: p }: { profile: IThreatProfile }): ReactElement {
  const steps = agentSteps(p);
  const counts = basisCounts(p);
  return (
    <Paper variant="outlined" className="mb-4 p-3" sx={{ borderRadius: 3 }}>
      <Box className="mb-2 text-sm font-semibold">How the Threat Profiling Agent built this profile</Box>
      <Box className="grid gap-3 md:grid-cols-3">
        {PHASES.map(([phase, title, sub]) => (
          <Box key={phase}>
            <Box className="text-sm font-bold">{title}</Box>
            <Box className="mb-1 text-xs" sx={{ color: 'text.secondary' }}>
              {sub}
            </Box>
            {steps
              .filter((s) => s.phase === phase)
              .map((s) => (
                <Box key={s.label} className="flex gap-1.5 py-0.5 text-xs">
                  <Box component="span" sx={{ color: STEP_COLOR[s.status], fontWeight: 700 }}>
                    {s.status === 'done' ? '✓' : s.status === 'failed' ? '✕' : '–'}
                  </Box>
                  <Box>
                    <b>{s.label}</b>
                    <Box component="span" sx={{ color: 'text.secondary' }}>
                      : {s.detail}
                    </Box>
                  </Box>
                </Box>
              ))}
          </Box>
        ))}
      </Box>
      <Box className="mt-2 flex flex-wrap gap-1 text-xs">
        <Box sx={{ color: 'text.secondary' }} className="mr-1 self-center">
          Findings by basis:
        </Box>
        {(['outside-in', 'inside-out', 'both', 'assessment'] as const).map((b) => (
          <Chip key={b} size="small" variant="outlined" color={b === 'inside-out' ? 'secondary' : 'default'} label={`${BASIS_LABEL[b]}: ${counts[b] ?? 0}`} />
        ))}
      </Box>
    </Paper>
  );
}

function SummaryTab({ profile: p, Sources }: { profile: IThreatProfile; Sources: SourcesComponent }): ReactElement {
  return (
    <Box>
      <AgentPanel profile={p} />
      <H2>Executive summary</H2>
      <Box className="mb-3 text-sm leading-relaxed">
        <b>Overall threat level: </b>
        <LevelChip level={p.summary.threatLevel} />. {p.summary.overview}
      </Box>
      <H3>Top threats</H3>
      <Bullets
        items={p.summary.topThreats.map((threat) => (
          <>
            <b>
              {threat.title}
              {threat.scenarioIds.length ? ` (${threat.scenarioIds.join(', ')})` : ''}
            </b>{' '}
            <LevelChip level={threat.rating} /> {threat.description}
          </>
        ))}
      />
      <H3>Headline monitoring priorities</H3>
      <Bullets items={p.summary.monitoringPriorities} />
      {p.insideOut ? (
        <>
          <H3>Inside-out findings</H3>
          <P>{p.insideOut.intro}</P>
          <DataTable
            headers={['Finding', 'What it means for the threat profile', 'Evidence']}
            widths={[300, 300, 150]}
            rows={p.insideOut.items.map((f) => [f.finding, f.implication, <Sources key="s" items={f.sources} />])}
          />
        </>
      ) : null}
      <Box className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Scenarios" value={p.scenarios.items.length} />
        <Stat label="Threat actors" value={p.actors.items.length} />
        <Stat
          label="Techniques covered"
          value={`${p.coverage.covered}/${p.coverage.techniques.length}`}
        />
        <Stat label="Use cases" value={p.useCases.items.length} />
      </Box>
    </Box>
  );
}

function Stat(props: { label: string; value: string | number }): ReactElement {
  return (
    <Paper variant="outlined" className="p-2">
      <Box className="text-xs uppercase" sx={{ color: 'text.secondary' }}>
        {props.label}
      </Box>
      <Box className="text-lg font-bold">{props.value}</Box>
    </Paper>
  );
}

function OrganisationTab({
  profile: p,
  Sources
}: {
  profile: IThreatProfile;
  Sources: SourcesComponent;
}): ReactElement {
  const [search, setSearch] = useState('');
  const attributes = p.organisation.attributes.filter((a) => has([a.attribute, a.detail], search));
  const jewels = p.crownJewels.items.filter((i) =>
    has([i.id, i.asset, i.whyItMatters, i.impact, i.location], search)
  );
  const surface = p.attackSurface.items.filter((i) => has([i.area, i.exposure, i.whyItMatters], search));
  return (
    <Box>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Filter the tables" />
      </FilterBar>
      <H2>1. Organisation profile</H2>
      <P>{p.organisation.intro}</P>
      <DataTable
        headers={['Attribute', 'Detail', 'Source']}
        widths={[120, 320, 160]}
        rows={attributes.map((a) => [<b key="a">{a.attribute}</b>, a.detail, <Sources key="s" items={a.sources} />])}
      />
      <H3>Traits that shape the threat profile</H3>
      <Bullets
        items={p.organisation.traits.map((t) => (
          <>
            <b>{t.title}.</b> {t.description}
          </>
        ))}
      />
      <Box className="mt-2">
        <P>{p.organisation.incidentNote}</P>
      </Box>
      {p.misp && !p.misp.error ? (
        <Box className="mt-2 rounded-lg border p-3 text-sm" sx={{ borderColor: 'divider' }}>
          <b>Our MISP (last 12 months, internal): </b>
          {p.misp.orgEvents.length ? (
            <>
              {plural(p.misp.orgEvents.length, 'event')} {p.misp.orgEvents.length === 1 ? 'mentions' : 'mention'} this organisation or its website. Event titles are not
              exported.
              <Box component="ul" className="mt-1 list-disc pl-5 text-xs">
                {p.misp.orgEvents.map((ev) => (
                  <li key={ev.id}>
                    <a href={ev.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      #{ev.id} {ev.info}
                    </a>
                    {ev.date ? ` (${ev.date})` : ''}
                  </li>
                ))}
              </Box>
            </>
          ) : (
            'no event mentions this organisation or its website.'
          )}
        </Box>
      ) : null}

      <H2>2. Crown jewels and critical business processes</H2>
      <P>{p.crownJewels.intro}</P>
      <DataTable
        headers={['#', 'Asset or process', 'Why it matters', 'Impact if compromised', 'Where it is held', 'Source']}
        widths={[40, 180, 220, 220, 110, 150]}
        rows={jewels.map((i) => [
          <b key="id">{i.id}</b>,
          i.asset,
          i.whyItMatters,
          i.impact,
          i.location,
          <Sources key="s" items={i.sources} />
        ])}
      />

      <H2>3. Attack surface</H2>
      <P>{p.attackSurface.intro}</P>
      <DataTable
        headers={['Area', 'Likely exposure', 'Why it matters', 'Source']}
        widths={[160, 240, 240, 160]}
        rows={surface.map((i) => [<b key="a">{i.area}</b>, i.exposure, i.whyItMatters, <Sources key="s" items={i.sources} />])}
      />
    </Box>
  );
}

function ThreatsTab({
  profile: p,
  Sources
}: {
  profile: IThreatProfile;
  Sources: SourcesComponent;
}): ReactElement {
  const [search, setSearch] = useState('');
  const [actorPriority, setActorPriority] = useState('');
  const [rating, setRating] = useState('');
  const sourced = (items: { text: string; sources: string[] }[]) =>
    items
      .filter((i) => has([i.text], search))
      .map((i) => (
        <>
          {i.text}{' '}
          {i.sources.length ? (
            <>
              (<Sources items={i.sources} />)
            </>
          ) : null}
        </>
      ));
  const actors = p.actors.items.filter(
    (a) => (!actorPriority || a.priority === actorPriority) && has([a.name, a.motivation, a.relevance, a.ttps], search)
  );
  const scenarios = p.scenarios.items.filter(
    (s) =>
      (!rating || s.rating === rating) &&
      has([s.id, s.scenario, ...s.crownJewels, ...s.techniques.map((t) => t.id)], search)
  );
  const levelOptions = (['critical', 'high', 'medium', 'low'] as Level[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] }));
  return (
    <Box>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Actor, technique, text" />
        <FilterSelect label="Actor priority" value={actorPriority} onChange={setActorPriority} width={150} options={levelOptions.slice(1)} />
        <FilterSelect label="Scenario rating" value={rating} onChange={setRating} width={160} options={levelOptions} />
      </FilterBar>
      <H2>4. Threat landscape</H2>
      <P>{p.landscape.intro}</P>
      <H3>Sector</H3>
      <Bullets items={sourced(p.landscape.sector)} />
      <H3>Region</H3>
      <Bullets items={sourced(p.landscape.region)} />
      <H3>Relevant peer incidents</H3>
      <Bullets items={sourced(p.landscape.peerIncidents)} />

      <H2>5. Threat actors</H2>
      <P>{p.actors.intro}</P>
      <DataTable
        headers={['Actor', 'Motivation', 'Relevance', 'Typical TTPs', 'Priority', 'Source', ...(p.misp ? ['In our MISP (12 months)'] : [])]}
        widths={[140, 140, 240, 220, 80, 150, ...(p.misp ? [120] : [])]}
        rows={actors.map((a) => [
          <b key="n">{a.name}</b>,
          a.motivation,
          a.relevance,
          a.ttps,
          <LevelChip key="p" level={a.priority} />,
          <Sources key="s" items={a.sources} />,
          ...(p.misp ? [<Box key="m" className="text-xs">{actorMispText(p.misp, a.name) ?? '-'}</Box>] : [])
        ])}
      />
      {p.misp?.error ? (
        <Box className="mt-1 text-xs" sx={{ color: 'warning.main' }}>
          MISP could not be checked: {p.misp.error}
        </Box>
      ) : null}

      <H2>6. Priority threat scenarios</H2>
      <P>{p.scenarios.intro}</P>
      <DataTable
        headers={['ID', 'Scenario', 'Crown jewels hit', 'Key MITRE ATT&CK techniques', 'Likelihood', 'Impact', 'Rating', 'Source']}
        widths={[45, 340, 110, 170, 80, 60, 80, 150]}
        rows={scenarios.map((s) => [
          <b key="id">{s.id}</b>,
          s.scenario,
          s.crownJewels.join(', '),
          <Box key="t" className="font-mono text-xs">
            {s.techniques.map((t) => t.id).join(', ')}
          </Box>,
          s.likelihood,
          s.impact,
          <LevelChip key="r" level={s.rating} />,
          <Sources key="s" items={s.sources ?? []} />
        ])}
      />
    </Box>
  );
}

function CoverageTab({
  profile: p,
  modelId,
  customerId
}: {
  profile: IThreatProfile;
  modelId?: string;
  customerId: string | null;
}): ReactElement {
  const c = p.coverage;
  const { hasPermission } = useSession();
  const canDraft = !!modelId && hasPermission('rule-draft.manage');
  const { data: drafts, mutate: refreshDrafts } = useTiData<IRuleDraft[]>(
    canDraft || (modelId && hasPermission('rule-draft.view')) ? `/api/use-case/draft?threatModelId=${modelId}` : null
  );
  const draftByName = new Map((drafts ?? []).map((d) => [d.name.toLowerCase(), d]));
  const [preset, setPreset] = useState<IRuleDraftPreset | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [scenario, setScenario] = useState('');
  const rows = c.techniques.filter(
    (t) =>
      (!status || t.status === status) &&
      (!scenario || t.usedIn.includes(scenario)) &&
      has([t.id, t.name, t.action, ...(t.suggestedRules ?? []), ...t.rules, ...t.logsReceived, t.logsToOnboard], search)
  );
  return (
    <Box>
      <H2>6.1 Detection coverage against current rules</H2>
      <P>
        {c.clientName
          ? `Worked out by the app, not by the AI, against the ${plural(c.ruleCount, 'rule')} of the detection rule library (${c.onCount} switched on for ${c.clientName}).`
          : `Worked out by the app, not by the AI, against the ${plural(c.ruleCount, 'rule')} of the detection rule library. No client was chosen, so every library rule counts as switched on.`}
      </P>
      {c.ruleCount === 0 ? (
        <P>
          <Box component="span" sx={{ color: 'warning.main' }}>
            The detection rule library is empty (Use Case and Rule menus), so every technique shows as not covered.
          </Box>
        </P>
      ) : null}
      <Bullets items={coverageLines(c)} />
      <Box className="mt-3">
        <FilterBar>
          <SearchField value={search} onChange={setSearch} placeholder="Technique, rule, log" />
          <FilterSelect
            label="Coverage"
            value={status}
            onChange={setStatus}
            width={150}
            options={(['covered', 'partial', 'not'] as const).map((value) => ({ value, label: COVERAGE_LABEL[value] }))}
          />
          <FilterSelect
            label="Scenario"
            value={scenario}
            onChange={setScenario}
            width={130}
            options={p.scenarios.items.map((s) => ({ value: s.id, label: s.id }))}
          />
        </FilterBar>
      </Box>
      <Box className="mt-2">
        <DataTable
          headers={['Technique', 'Used in', 'Coverage', 'Rules that cover it', 'Recommended action', 'Logs']}
          widths={[150, 90, 110, 200, 220, 240]}
          rows={rows.map((t) => [
            <Box key="t">
              <b className="font-mono">{t.id}</b>
              {t.name ? <Box className="text-xs">{t.name}</Box> : null}
            </Box>,
            t.usedIn.join(', '),
            <Chip key="c" size="small" color={COVERAGE_COLOR[t.status]} variant="outlined" label={COVERAGE_LABEL[t.status]} />,
            <Box key="r" className="font-mono text-xs break-all">
              {t.rules.join(', ') || 'None'}
            </Box>,
            <Box key="a">
              {actionLabel(t.action)}
              {t.suggestedRules?.length ? (
                <Box className="mt-1 text-xs">
                  <b>Suggested rules:</b>
                  <Box component="ul" className="list-disc pl-4">
                    {t.suggestedRules.map((r) => {
                      const drafted = draftByName.get(r.toLowerCase());
                      return (
                        <li key={r}>
                          {r}{' '}
                          {drafted ? (
                            <Link href={`/demc/use-case/draft/${drafted.id}`} className="font-semibold hover:underline">
                              (draft {drafted.status === 'promoted' ? 'in library' : 'ready'})
                            </Link>
                          ) : canDraft ? (
                            <Box
                              component="span"
                              className="cursor-pointer font-semibold hover:underline"
                              sx={{ color: 'secondary.main' }}
                              onClick={(): void =>
                                setPreset({
                                  name: r,
                                  description: `${r}. Technique ${t.id}${t.name ? ` ${t.name}` : ''}, used in ${t.usedIn.join(', ')} of the threat profile.`,
                                  techniques: [t.id],
                                  customerId,
                                  threatModelId: modelId,
                                  source: 'threat-model'
                                })
                              }
                            >
                              Draft rule
                            </Box>
                          ) : null}
                        </li>
                      );
                    })}
                  </Box>
                </Box>
              ) : null}
            </Box>,
            <Box key="l" className="text-xs">
              {t.logsReceived.length ? (
                <Box>
                  <b>Already received:</b> {t.logsReceived.join(', ')}
                </Box>
              ) : null}
              {t.logsToOnboard ? (
                <Box>
                  <b>To onboard:</b> {t.logsToOnboard}
                </Box>
              ) : null}
              {!t.logsReceived.length && !t.logsToOnboard ? '—' : null}
            </Box>
          ])}
        />
      </Box>
      <RuleDraftDialog
        open={!!preset}
        preset={preset}
        onClose={(): void => setPreset(null)}
        onCreated={(): void => void refreshDrafts()}
      />
    </Box>
  );
}

function PrioritiesTab({ profile: p, Sources }: { profile: IThreatProfile; Sources: SourcesComponent }): ReactElement {
  const [search, setSearch] = useState('');
  const [wave, setWave] = useState('');
  const [logStatus, setLogStatus] = useState('');
  const rows = p.useCases.items.filter(
    (u) =>
      (!wave || String(u.wave) === wave) &&
      (!logStatus || p.useCaseStatus[u.id] === logStatus) &&
      has([u.id, u.useCase, u.primaryLogSources, u.logsToOnboard, ...u.scenarios, ...u.logsReceived], search)
  );
  const waves = [...new Set(p.useCases.items.map((u) => u.wave))].sort();
  return (
    <Box>
      <H2>7. Detection and monitoring priorities</H2>
      <P>{p.useCases.intro}</P>
      <P>
        {p.meta.comparedClient
          ? `Compared with the ${plural(p.meta.clientLogTypes?.length ?? 0, 'log type')} ${p.meta.comparedClient} sends.`
          : "Not compared with a client's logs (turn on \"Compare with the logs we receive\" to check them)."}
      </P>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Use case, log source" />
        <FilterSelect label="Wave" value={wave} onChange={setWave} width={110} options={waves.map((w) => ({ value: String(w), label: `Wave ${w}` }))} />
        {p.meta.comparedClient ? (
          <FilterSelect
            label="Logs we receive"
            value={logStatus}
            onChange={setLogStatus}
            width={170}
            options={(['received', 'partial', 'onboard'] as const).map((value) => ({ value, label: USE_CASE_STATUS_LABEL[value] }))}
          />
        ) : null}
      </FilterBar>
      <Box className="mt-2">
        <DataTable
          headers={['#', 'Detection use case', 'Scenarios', 'Primary log sources', 'Logs we receive', 'Wave', 'Source']}
          widths={[45, 280, 100, 200, 240, 50, 140]}
          rows={rows.map((u) => {
            const status = p.useCaseStatus[u.id] ?? 'unknown';
            return [
              <b key="id">{u.id}</b>,
              u.useCase,
              u.scenarios.join(', '),
              u.primaryLogSources,
              <Box key="l" className="space-y-1 text-xs">
                <Chip size="small" variant="outlined" color={LOG_STATUS_COLOR[status]} label={USE_CASE_STATUS_LABEL[status]} />
                {u.logsReceived.length ? (
                  <Box>
                    <b>Already received:</b> {u.logsReceived.join(', ')}
                  </Box>
                ) : null}
                {u.logsToOnboard ? (
                  <Box>
                    <b>To onboard:</b> {u.logsToOnboard}
                  </Box>
                ) : null}
              </Box>,
              <b key="w">{u.wave}</b>,
              <Sources key="s" items={u.sources ?? []} />
            ];
          })}
        />
      </Box>
      <Box className="mt-3">
        <P>
          <b>Log onboarding order: </b>
          {onboardingOrder(p)}
        </P>
      </Box>
    </Box>
  );
}

function WorkshopTab({ profile: p }: { profile: IThreatProfile }): ReactElement {
  const [search, setSearch] = useState('');
  const questions = p.workshop.questions.filter((q) => has([q], search));
  return (
    <Box>
      <H2>8. Assumptions and questions for the client workshop</H2>
      <P>{p.workshop.intro}</P>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Filter questions" />
      </FilterBar>
      <Box className="mt-2">{questions.length ? <Bullets ordered items={questions} /> : <Empty />}</Box>
    </Box>
  );
}

function SourcesTab({ profile: p }: { profile: IThreatProfile }): ReactElement {
  const [search, setSearch] = useState('');
  const sources = p.sources.filter((s) => has([s.title, s.url], search));
  return (
    <Box>
      <H2>Sources</H2>
      <P>
        {p.meta.webSearch === 'used'
          ? `The web was searched for this draft${p.meta.webSearchBy ? ` by ${p.meta.webSearchBy}` : ''}. Only the company name, website, sector and countries were sent to the search.`
          : 'The web was not searched for this draft.'}
      </P>
      {p.meta.filesUsed?.length ? <P>Files used: {p.meta.filesUsed.join(', ')}</P> : null}
      <H3>Inside-out evidence</H3>
      {p.evidence ? (
        <>
          <P>
            Read from AgenticSOC&apos;s own data{p.evidence.customer ? ` for ${p.evidence.customer}` : ''} on {p.evidence.gatheredAt.slice(0, 10)} (incidents: last {p.evidence.periodDays} days). Only
            counts, product names, log types, use case and rule names were given to the AI; no hostnames, IP addresses or incident details. Jira and SecOps were not called.
          </P>
          <Box className="mb-3 grid gap-2 md:grid-cols-2">
            {p.evidence.areas.map((a) => (
              <Paper key={a.key} variant="outlined" className="p-2 text-sm">
                <Box className="flex items-center gap-2 font-semibold">
                  {INSIDE_OUT_LABEL[a.key]}
                  {!a.available ? <Chip size="small" label="No data" sx={{ height: 18, fontSize: 11 }} /> : null}
                </Box>
                <Box className="text-xs" sx={{ color: 'secondary.main' }}>
                  Cited as &quot;{a.source}&quot;
                </Box>
                <Box component="ul" className="mt-1 list-disc pl-5 text-xs">
                  {a.facts.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </Box>
              </Paper>
            ))}
          </Box>
        </>
      ) : (
        <P>This version was drafted before inside-out profiling. Refine the threat model to add the client&apos;s own data.</P>
      )}
      <H3>Outside-in sources</H3>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Title or URL" />
      </FilterBar>
      <Box className="mt-2">
        <Bullets
          items={[
            ...sources.map((s) => (
              <>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {s.title}
                </a>{' '}
                <Box component="span" className="text-xs break-all" sx={{ color: 'text.secondary' }}>
                  ({s.url})
                </Box>
              </>
            ))
          ]}
        />
      </Box>
    </Box>
  );
}
