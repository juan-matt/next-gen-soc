'use client';

import { LogHealthBreadcrumbs } from '@/components/log-health/LogHealthShared';
import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { DEFAULT_SCORING, IScoringConfig, qualityOf, scoreBand, scoringProblems, Trend } from '@/utils/log-health-core';
import { RestartAlt as ResetIcon, Save as SaveIcon } from '@mui/icons-material';
import { Alert, Box, Button, Chip, MenuItem, Paper, Table, TableBody, TableCell, TableHead, TableRow, TextField } from '@mui/material';
import { ReactElement, ReactNode, useEffect, useMemo, useState } from 'react';

type Group = keyof IScoringConfig;
type Limits = { [G in Group]: Record<string, [number, number]> };

interface IScoringData {
  config: IScoringConfig;
  defaults: IScoringConfig;
  limits: Limits;
  updatedAt: string | null;
  updatedBy: string | null;
}

const BAND_COLOR = { good: 'success', work: 'warning', poor: 'error' } as const;
const BAND_TEXT = { good: 'Good', work: 'Needs work', poor: 'Poor' } as const;

function Section(props: { title: string; children: ReactNode; explain: ReactNode }): ReactElement {
  return (
    <Paper variant="outlined" className="space-y-3 p-4" sx={{ borderRadius: 3 }}>
      <Box className="font-heading text-base font-semibold">{props.title}</Box>
      <Box className="space-y-1 text-sm leading-relaxed" sx={{ color: 'text.secondary' }}>
        {props.explain}
      </Box>
      <Box className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{props.children}</Box>
    </Paper>
  );
}

export default function ScoringSettingsPage(): ReactElement {
  const { t, locale } = useI18n();
  const { hasPermission } = useSession();
  const canManage = hasPermission('log-scoring.manage');
  const { run, isAction } = useTiAction();
  const { data, mutate } = useTiData<IScoringData>('/api/log-scoring');
  const [form, setForm] = useState<IScoringConfig | null>(null);
  useEffect((): void => {
    if (data) setForm(JSON.parse(JSON.stringify(data.config)) as IScoringConfig);
  }, [data]);

  // Simulator inputs.
  const [sim, setSim] = useState({ hours: 0.2, trend: 'stable' as Trend, latePct: 0, avgDelay: 5, target: 30, genericPct: 0, failedPct: 0, weakFields: 0, weakRate: 70 });
  const cfg = form ?? DEFAULT_SCORING;
  const simResult = useMemo(() => {
    const now = new Date();
    const daily = Array.from({ length: 30 }, (_, i) => {
      const recent = i >= 23;
      let events = 1000;
      if (recent && sim.trend === 'drop') events = Math.floor(1000 * (cfg.trend.dropBelowPct / 100) * 0.5);
      if (recent && sim.trend === 'spike') events = Math.ceil(1000 * (cfg.trend.spikeAbovePct / 100) * 1.5);
      if (i === 29 && sim.trend === 'silent') events = 0;
      return { day: new Date(now.getTime() - (29 - i) * 86_400_000).toISOString().slice(0, 10), events };
    });
    const total = daily.reduce((s, p) => s + p.events, 0);
    return qualityOf(
      {
        logType: 'EXAMPLE',
        events: total,
        bytes: null,
        daily,
        lastEventAt: new Date(now.getTime() - sim.hours * 3_600_000),
        avgDelaySec: sim.avgDelay * 60,
        maxDelaySec: sim.avgDelay * 300,
        lateEvents: Math.round((total * sim.latePct) / 100),
        genericEvents: Math.round((total * sim.genericPct) / 100),
        fieldFill: Array.from({ length: sim.weakFields }, (_, i) => ({
          path: `example.field_${i + 1}`,
          required: true,
          filled: 0,
          rate: sim.weakRate,
          source: 'profile' as const
        })),
        rules: [],
        maxDelayMinutes: sim.target,
        now,
        ingestion: { logs: 100_000, failed: Math.round(1000 * sim.failedPct), drops: 0 }
      },
      cfg
    );
  }, [sim, cfg]);

  if (!data || !form) return <LogHealthBreadcrumbs page="Scoring Settings" />;

  const problems = scoringProblems(form);
  const changed = JSON.stringify(form) !== JSON.stringify(data.config);
  const isDefault = JSON.stringify(data.config) === JSON.stringify(data.defaults);

  const field = (group: Group, key: string, label: string, unit = ''): ReactElement => {
    const value = (form[group] as unknown as Record<string, number>)[key];
    const def = (data.defaults[group] as unknown as Record<string, number>)[key];
    const [min, max] = data.limits[group][key];
    const differs = value !== def;
    return (
      <TextField
        key={`${group}.${key}`}
        size="small"
        type="number"
        label={`${t(label)}${unit ? ` (${t(unit)})` : ''}`}
        value={Number.isFinite(value) ? value : ''}
        disabled={!canManage}
        onChange={(e): void => setForm({ ...form, [group]: { ...form[group], [key]: e.target.value === '' ? NaN : Number(e.target.value) } })}
        error={!Number.isFinite(value) || value < min || value > max}
        helperText={`${t('Default')} ${def.toLocaleString(locale)} · ${min.toLocaleString(locale)}–${max.toLocaleString(locale)}${differs ? ` · ${t('changed')}` : ''}`}
        slotProps={{ formHelperText: { sx: differs ? { color: 'warning.main' } : undefined } }}
      />
    );
  };

  const save = async (): Promise<void> => {
    const response = await run('put', '/api/log-scoring', { config: form });
    if (response.isSuccess) await mutate();
  };
  const reset = async (): Promise<void> => {
    if (!window.confirm(t('Put every scoring value back to the default?'))) return;
    const response = await run('put', '/api/log-scoring', { reset: true });
    if (response.isSuccess) await mutate();
  };

  const band = scoreBand(simResult.score, cfg.bands);
  const f = cfg.freshness;
  const d = cfg.delay;
  const p = cfg.parsing;
  const ig = cfg.ingestion;
  const fl = cfg.fields;

  return (
    <Box className="space-y-3">
      <LogHealthBreadcrumbs page="Scoring Settings" />

      <Paper variant="outlined" className="space-y-2 p-4" sx={{ borderRadius: 3 }}>
        <Box className="font-heading text-lg font-semibold">{t('How the Log Health score works')}</Box>
        <Box className="space-y-2 text-sm leading-relaxed">
          <p>
            {t(
              'Every log type of a client gets a score from 0 to 100 in each analysis. It starts at 100; each problem found takes points off, then the score is kept between 0 and 100. A log type with no events in the whole period always scores 0.'
            )}
          </p>
          <p>
            {t(
              'These values are global: they apply to every client. Per client you still set the delay target, the analysis period, the log types to keep in full (Log Data Quality > Settings) and the expected UDM fields of each log type (Expected fields).'
            )}
          </p>
          <p>
            {t(
              'The defaults are a starting point chosen by AgenticSOC from common SOC practice, not a Google SecOps standard: Google has no official log quality score. Tune them to your SLA. A change applies from the next analysis; finished analyses keep the values they were scored with.'
            )}
          </p>
        </Box>
        <Table size="small" sx={{ mt: 1 }}>
          <TableHead>
            <TableRow>
              <TableCell>{t('Check')}</TableCell>
              <TableCell>{t('When')}</TableCell>
              <TableCell>{t('Points off')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell>{t('Freshness')}</TableCell>
              <TableCell>{t('Last event more than {silent} h ago / more than {stale} h ago', { silent: f.silentHours, stale: f.staleHours })}</TableCell>
              <TableCell>
                −{f.silentPenalty} / −{f.stalePenalty}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('Volume trend')}</TableCell>
              <TableCell>
                {t('Silent last day / last 7 days below {drop}% of before / above {spike}% of before', { drop: cfg.trend.dropBelowPct, spike: cfg.trend.spikeAbovePct })}
              </TableCell>
              <TableCell>
                −{cfg.trend.silentPenalty} / −{cfg.trend.dropPenalty} / −{cfg.trend.spikePenalty}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('Late events')}</TableCell>
              <TableCell>{t('At least {min}% of events later than the client delay target', { min: d.latePctMin })}</TableCell>
              <TableCell className="font-mono text-xs">
                min({d.lateMax}, late% ÷ {d.lateDivisor} + {d.lateBase})
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('Average delay')}</TableCell>
              <TableCell>{t('Average delay above the client delay target')}</TableCell>
              <TableCell>−{d.avgPenalty}</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('Parsing')}</TableCell>
              <TableCell>{t('At least {min}% GENERIC_EVENT', { min: p.genericPctMin })}</TableCell>
              <TableCell className="font-mono text-xs">
                min({p.genericMax}, generic% ÷ {p.genericDivisor})
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('Ingestion errors')}</TableCell>
              <TableCell>{t('At least {min}% of ingested logs failed parsing or validation (SecOps ingestion metrics)', { min: ig.failedPctMin })}</TableCell>
              <TableCell className="font-mono text-xs">
                min({ig.failedMax}, failed% ÷ {ig.failedDivisor})
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('Required fields')}</TableCell>
              <TableCell>{t('Each required field filled in less than {ok}% of events', { ok: fl.okRate })}</TableCell>
              <TableCell className="font-mono text-xs">
                min({fl.max}, {fl.perField} × {t('fields')})
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('Result')}</TableCell>
              <TableCell colSpan={2}>
                <Box className="flex flex-wrap gap-1">
                  <Chip size="small" color="success" variant="outlined" label={`≥ ${cfg.bands.good} ${t('Good')}`} />
                  <Chip size="small" color="warning" variant="outlined" label={`${cfg.bands.poor}–${cfg.bands.good - 1} ${t('Needs work')}`} />
                  <Chip size="small" color="error" variant="outlined" label={`< ${cfg.bands.poor} ${t('Poor')}`} />
                </Box>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {data.updatedAt
            ? t('Last changed {date} by {user}.', { date: new Date(data.updatedAt).toLocaleString(locale), user: data.updatedBy ?? '-' })
            : t('Using the defaults.')}
        </Box>
      </Paper>

      <Paper variant="outlined" className="space-y-3 p-4" sx={{ borderRadius: 3, borderColor: 'primary.main' }}>
        <Box className="font-heading text-base font-semibold">{t('Try it: score of an example log type')}</Box>
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          {t('Uses the values on this page, also before you save them. Same calculation as the real analysis.')}
        </Box>
        <Box className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <TextField size="small" type="number" label={t('Hours since last event')} value={sim.hours} onChange={(e): void => setSim({ ...sim, hours: Number(e.target.value) })} />
          <TextField select size="small" label={t('Volume trend')} value={sim.trend} onChange={(e): void => setSim({ ...sim, trend: e.target.value as Trend })}>
            <MenuItem value="stable">{t('Stable')}</MenuItem>
            <MenuItem value="drop">{t('Dropped')}</MenuItem>
            <MenuItem value="spike">{t('Spiked')}</MenuItem>
            <MenuItem value="silent">{t('Silent')}</MenuItem>
          </TextField>
          <TextField size="small" type="number" label={t('Delay target (min)')} value={sim.target} onChange={(e): void => setSim({ ...sim, target: Number(e.target.value) })} />
          <TextField size="small" type="number" label={t('Average delay (min)')} value={sim.avgDelay} onChange={(e): void => setSim({ ...sim, avgDelay: Number(e.target.value) })} />
          <TextField size="small" type="number" label={t('Late events (%)')} value={sim.latePct} onChange={(e): void => setSim({ ...sim, latePct: Number(e.target.value) })} />
          <TextField size="small" type="number" label={t('GENERIC_EVENT (%)')} value={sim.genericPct} onChange={(e): void => setSim({ ...sim, genericPct: Number(e.target.value) })} />
          <TextField size="small" type="number" label={t('Failed in SecOps (%)')} value={sim.failedPct} onChange={(e): void => setSim({ ...sim, failedPct: Math.max(0, Math.min(100, Number(e.target.value))) })} />
          <TextField size="small" type="number" label={t('Weak required fields')} value={sim.weakFields} onChange={(e): void => setSim({ ...sim, weakFields: Math.max(0, Math.min(20, Number(e.target.value))) })} />
          <TextField size="small" type="number" label={t('Their fill rate (%)')} value={sim.weakRate} onChange={(e): void => setSim({ ...sim, weakRate: Number(e.target.value) })} />
        </Box>
        <Box className="flex flex-wrap items-center gap-3">
          <Box className="font-heading text-3xl font-semibold tabular-nums">{simResult.score}</Box>
          <Chip color={BAND_COLOR[band]} label={t(BAND_TEXT[band])} />
        </Box>
        {simResult.issues.length ? (
          <Box component="ul" className="list-disc space-y-0.5 pl-5 text-sm">
            {simResult.issues.map((issue, i) => (
              <li key={i}>
                <b>{t(issue.severity)}</b> · {issue.text}
              </li>
            ))}
          </Box>
        ) : (
          <Box className="text-sm" sx={{ color: 'success.main' }}>
            {t('No problems found.')}
          </Box>
        )}
      </Paper>

      {problems.length ? <Alert severity="error">{problems.join(' ')}</Alert> : null}

      <Section
        title={t('1. Freshness')}
        explain={
          <p>
            {t(
              'How long ago the newest event of the log type arrived, at the end of the analysis. A source that stopped sending is the most serious problem: detection on it is blind.'
            )}
          </p>
        }
      >
        {field('freshness', 'silentHours', 'Silent after', 'hours')}
        {field('freshness', 'silentPenalty', 'Points off when silent')}
        {field('freshness', 'staleHours', 'Late after', 'hours')}
        {field('freshness', 'stalePenalty', 'Points off when late')}
      </Section>

      <Section
        title={t('2. Volume trend')}
        explain={
          <>
            <p>{t('Compares the average events per day of the last 7 days with the average of the days before them in the period.')}</p>
            <p>
              {t(
                'Silent: the last day has no events. Dropped: the last 7 days are below the % of before (a source or agent partly stopped). Spiked: above the % of before (new noise, a loop or an attack). Only one of the three counts.'
              )}
            </p>
          </>
        }
      >
        {field('trend', 'silentPenalty', 'Points off when silent on the last day')}
        {field('trend', 'dropBelowPct', 'Dropped when below', '% of before')}
        {field('trend', 'dropPenalty', 'Points off when dropped')}
        {field('trend', 'spikeAbovePct', 'Spiked when above', '% of before')}
        {field('trend', 'spikePenalty', 'Points off when spiked')}
      </Section>

      <Section
        title={t('3. Ingestion delay')}
        explain={
          <>
            <p>
              {t(
                'Delay = time SecOps ingested the event minus the time it happened. The target in minutes is set per client (default 30). Late events = events above that target. A device with a wrong clock shows a wrong delay.'
              )}
            </p>
            <p>
              {t('Points off for late events = the smaller of the cap and (late % ÷ divisor + base). Example with the defaults: 12% late → 12 ÷ 2 + 5 = 11 points.')}
            </p>
          </>
        }
      >
        {field('delay', 'latePctMin', 'Count late events from', '%')}
        {field('delay', 'latePctHigh', 'High severity from', '%')}
        {field('delay', 'lateBase', 'Base points off')}
        {field('delay', 'lateDivisor', 'Divisor')}
        {field('delay', 'lateMax', 'Cap')}
        {field('delay', 'avgPenalty', 'Points off when the average delay is above target')}
      </Section>

      <Section
        title={t('4. Parsing')}
        explain={
          <p>
            {t(
              'GENERIC_EVENT means the parser did not recognise the event, so its UDM fields are mostly empty and rules cannot use it. Points off = the smaller of the cap and (generic % ÷ divisor). Example with the defaults: 40% generic → 40 ÷ 3 ≈ 13 points.'
            )}
          </p>
        }
      >
        {field('parsing', 'genericPctMin', 'Count from', '%')}
        {field('parsing', 'genericPctHigh', 'High severity from', '%')}
        {field('parsing', 'genericDivisor', 'Divisor')}
        {field('parsing', 'genericMax', 'Cap')}
      </Section>

      <Section
        title={t('5. Ingestion errors')}
        explain={
          <>
            <p>
              {t(
                'From the SecOps ingestion metrics (the data behind the Data Ingestion and Health dashboard), over the analysis period: logs that failed parsing plus events that failed validation, as a share of the logs the Ingestion API received. Points off = the smaller of the cap and (failed % ÷ divisor). Example with the defaults: 8% failed → 8 ÷ 2 = 4 points.'
              )}
            </p>
            <p>{t('Dropped logs are listed as a low issue without points. When the ingestion metrics cannot be read, this check is skipped.')}</p>
          </>
        }
      >
        {field('ingestion', 'failedPctMin', 'Count from', '%')}
        {field('ingestion', 'failedPctHigh', 'High severity from', '%')}
        {field('ingestion', 'failedDivisor', 'Divisor')}
        {field('ingestion', 'failedMax', 'Cap')}
      </Section>

      <Section
        title={t('6. Required UDM fields')}
        explain={
          <p>
            {t(
              'Measured over the last 7 days. Required fields come from the expected fields of the log type plus every field a deployed detection rule reads on it. Each required field filled in fewer events than the OK rate takes points off, up to the cap.'
            )}
          </p>
        }
      >
        {field('fields', 'okRate', 'A field is OK from', '% filled')}
        {field('fields', 'highBelow', 'High severity below', '% filled')}
        {field('fields', 'perField', 'Points off per weak field')}
        {field('fields', 'max', 'Cap')}
      </Section>

      <Section
        title={t('7. Score bands')}
        explain={<p>{t('Turn the number into the label shown on Log Data Quality.')}</p>}
      >
        {field('bands', 'good', '"Good" from')}
        {field('bands', 'poor', '"Needs work" from (below is "Poor")')}
      </Section>

      <Section
        title={t('8. Log filtering candidates')}
        explain={
          <>
            <p>
              {t(
                'A log type + event type is only proposed for filtering when it is big enough to matter: at least this share of all the client events and at least this many events in the period.'
              )}
            </p>
            <p>
              {t(
                'Never proposed, whatever the values: log types kept in full, events a deployed rule reads, security-relevant event types (logins, permission changes, process, registry, scans, email, blocked traffic) and GENERIC_EVENT. Actions are fixed: drop status / heartbeat events, aggregate bulk network records, sample 1 in 10 for the rest.'
              )}
            </p>
          </>
        }
      >
        {field('filtering', 'minSharePct', 'Minimum share of all events', '%')}
        {field('filtering', 'minEvents', 'Minimum events in the period')}
      </Section>

      {canManage ? (
        <Paper variant="outlined" className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 p-3" sx={{ borderRadius: 3 }}>
          <Box className="text-sm" sx={{ color: changed ? 'warning.main' : 'text.secondary' }}>
            {changed ? t('Unsaved changes.') : isDefault ? t('Using the defaults.') : t('Saved.')}
          </Box>
          <Box className="flex-1" />
          <Button color="inherit" startIcon={<ResetIcon />} onClick={(): void => setForm(JSON.parse(JSON.stringify(data.defaults)) as IScoringConfig)}>
            {t('Fill in the defaults')}
          </Button>
          {!isDefault ? (
            <Button color="error" onClick={reset} disabled={isAction}>
              {t('Reset to default')}
            </Button>
          ) : null}
          <Button variant="contained" color="secondary" startIcon={<SaveIcon />} loading={isAction} disabled={!changed || problems.length > 0} onClick={save}>
            {t('Save')}
          </Button>
        </Paper>
      ) : (
        <Alert severity="info">{t('You can view these settings. Changing them needs the Scoring Settings manage permission.')}</Alert>
      )}
    </Box>
  );
}
