'use client';

import RuleDraftDialog, { IRuleDraftPreset } from '@/components/use-case/RuleDraftDialog';
import useSession from '@/contexts/ContextSession';
import { ITiThreatModel, ITiThreatModelRow, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { ITactic, ITechnique } from '@/interfaces/core';
import { isProfileV2 } from '@/utils/threat-profile-types';
import { Box, Chip, MenuItem, Paper, TextField } from '@mui/material';
import Link from 'next/link';
import { ReactElement, useEffect, useMemo, useState } from 'react';

const norm = (code: string): string => code.trim().toUpperCase();

// Techniques of a client's threat profile (its attack scenarios), laid over
// the coverage heatmap: which are covered by use cases in the current view,
// and which still need a rule (with a button to draft one).
export function useThreatOverlay(): {
  models: ITiThreatModelRow[];
  modelId: string;
  setModelId: (id: string) => void;
  codes: Set<string>;
  model: ITiThreatModel | undefined;
} {
  const { hasPermission } = useSession();
  const canView = hasPermission('threat-modelling.view');
  const { data: list } = useTiData<ITiThreatModelRow[]>(canView ? '/api/threat-model' : null);
  const models = useMemo(() => (list ?? []).filter((m) => m.status === 'done'), [list]);
  const [modelId, setModelId] = useState('');
  const { data: model } = useTiData<ITiThreatModel>(modelId ? `/api/threat-model/${modelId}` : null);
  const codes = useMemo(() => {
    const profile = model?.result;
    if (!isProfileV2(profile)) return new Set<string>();
    return new Set(profile.scenarios.items.flatMap((s) => s.techniques.map((t) => norm(t.id))).filter((c) => /^T\d{4}/.test(c)));
  }, [model]);
  return { models, modelId, setModelId, codes, model };
}

export function ThreatOverlaySelect(props: {
  models: ITiThreatModelRow[];
  modelId: string;
  onChange: (id: string) => void;
}): ReactElement | null {
  const { t } = useI18n();
  if (!props.models.length) return null;
  return (
    <TextField
      select
      size="small"
      className="min-w-[260px]"
      label={t('Threat profile overlay')}
      value={props.modelId}
      onChange={(e): void => props.onChange(e.target.value)}
    >
      <MenuItem value="">{t('None')}</MenuItem>
      {props.models.map((m) => (
        <MenuItem key={m.id} value={m.id}>
          {m.company}
          {m.customerName ? ` (${m.customerName})` : ''}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function ThreatOverlaySummary(props: {
  tactics: ITactic[];
  codes: Set<string>;
  model: ITiThreatModel | undefined;
}): ReactElement | null {
  const { hasPermission } = useSession();
  const canDraft = hasPermission('rule-draft.manage');
  const [preset, setPreset] = useState<IRuleDraftPreset | null>(null);
  const [drafted, setDrafted] = useState<Record<string, string>>({});
  useEffect(() => setDrafted({}), [props.model?.id]);

  // Every technique and sub-technique of the heatmap by code, with its use case count.
  const byCode = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    const add = (tech: ITechnique): void => {
      if (tech.code) map.set(norm(tech.code), { name: tech.name ?? tech.code, count: tech.useCases?.length ?? 0 });
      (tech.subTechniques ?? []).forEach(add);
    };
    props.tactics.forEach((tactic) => (tactic.techniques ?? []).forEach(add));
    return map;
  }, [props.tactics]);

  if (!props.model || !props.codes.size) return null;
  const profile = isProfileV2(props.model.result) ? props.model.result : null;
  const suggested = new Map((profile?.coverage.techniques ?? []).map((t) => [norm(t.id), t.suggestedRules ?? []]));
  const rows = [...props.codes].sort().map((code) => {
    const own = byCode.get(code);
    const subs = [...byCode.entries()].filter(([c]) => c.startsWith(`${code}.`));
    const count = own?.count ?? 0;
    const subCount = subs.reduce((sum, [, v]) => sum + v.count, 0);
    return {
      code,
      name: own?.name ?? code,
      status: count > 0 ? 'covered' : subCount > 0 ? 'partial' : 'not',
      count: count + subCount
    };
  });
  const covered = rows.filter((r) => r.status === 'covered').length;
  const partial = rows.filter((r) => r.status === 'partial').length;
  const gaps = rows.filter((r) => r.status !== 'covered');

  return (
    <Paper variant="outlined" className="p-3">
      <Box className="flex flex-wrap items-center gap-2">
        <Box className="font-semibold">
          Threat profile: <Link href={`/demc/threat-intel/modelling/${props.model.id}`} className="hover:underline">{props.model.company}</Link>
        </Box>
        <Chip size="small" color="success" variant="outlined" label={`${covered} covered`} />
        {partial ? <Chip size="small" color="warning" variant="outlined" label={`${partial} partly (sub-techniques only)`} /> : null}
        <Chip size="small" color="error" variant="outlined" label={`${rows.length - covered - partial} not covered`} />
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          of {rows.length} techniques in its attack scenarios, with the platform and client chosen above. They are outlined in red on the heatmap.
        </Box>
      </Box>
      {gaps.length ? (
        <Box className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-sm">
            <tbody>
              {gaps.map((g) => {
                const name = suggested.get(g.code)?.[0] ?? `Detect ${g.name.replace(/^[^:]*:\s*/, '')} (${g.code})`;
                return (
                  <tr key={g.code} className="border-b" style={{ borderColor: 'rgba(127,127,127,0.2)' }}>
                    <td className="py-1 pr-2 font-mono text-xs">{g.code}</td>
                    <td className="py-1 pr-2">{g.name}</td>
                    <td className="py-1 pr-2 text-xs">{g.status === 'partial' ? 'Partly' : 'Not covered'}</td>
                    <td className="py-1 text-right text-xs">
                      {drafted[g.code] ? (
                        <Link href={`/demc/use-case/draft/${drafted[g.code]}`} className="font-semibold hover:underline">
                          Open draft
                        </Link>
                      ) : canDraft ? (
                        <Box
                          component="span"
                          className="cursor-pointer font-semibold hover:underline"
                          sx={{ color: 'secondary.main' }}
                          onClick={(): void =>
                            setPreset({
                              name,
                              description: `${name}. Technique ${g.code} ${g.name}, used in the threat profile of ${props.model!.company}.`,
                              techniques: [g.code],
                              customerId: props.model!.customerId,
                              threatModelId: props.model!.id,
                              source: 'coverage'
                            })
                          }
                        >
                          Draft rule
                        </Box>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Box>
      ) : null}
      <RuleDraftDialog
        open={!!preset}
        preset={preset}
        onClose={(): void => setPreset(null)}
        onCreated={(id): void => setDrafted((d) => ({ ...d, [preset?.techniques?.[0] ?? '']: id }))}
      />
    </Paper>
  );
}
