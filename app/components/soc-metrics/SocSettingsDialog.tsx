'use client';

import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { fmtMinutes, PRIORITY_LIST, PriorityBadge, SOURCE_LABEL } from '@/components/soc-metrics/soc-ui';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Switch,
  Tab,
  Tabs,
  TextField
} from '@mui/material';
import { ReactElement, useEffect, useMemo, useState } from 'react';

type Targets = Record<string, { acknowledge: number; notify: number; remediate: number; close: number }>;
type JiraFields = Record<string, string>;
interface ISettings {
  targets: Targets;
  jiraEnabled: boolean;
  jiraJql: string;
  jiraFields: JiraFields;
  secopsEnabled: boolean;
  ticketEnabled: boolean;
  ingestionEnabled: boolean;
  rulesEnabled: boolean;
  syncMinutes: number;
  jiraConfigured: boolean;
  defaults: { targets: Targets; jiraFields: JiraFields; jiraJql: string };
}

const FIELD_LABELS: [string, string][] = [
  ['priority', 'Priority'],
  ['client', 'Client (organisation or field)'],
  ['caseId', 'SOAR case id'],
  ['verdict', 'Verdict (TP / FP / benign)'],
  ['useCase', 'Use case'],
  ['ruleName', 'Detection rule'],
  ['logSource', 'Log source'],
  ['tactic', 'ATT&CK tactic'],
  ['firstEvent', 'First malicious event'],
  ['detected', 'Detected (first alert)'],
  ['acknowledged', 'Responded (acknowledged)'],
  ['notified', 'Client notified'],
  ['contained', 'Contained'],
  ['remediated', 'Remediated'],
  ['closed', 'Closed'],
  ['slaResponse', 'Jira SLA: Time to first response'],
  ['slaNotify', 'Jira SLA: Time to Notify'],
  ['slaRemediate', 'Jira SLA: Time to Remediate'],
  ['slaClose', 'Jira SLA: Time to Close']
];
const STAGES = ['acknowledge', 'notify', 'remediate', 'close'] as const;

export default function SocSettingsDialog(props: { open: boolean; onClose: (saved: boolean) => void }): ReactElement {
  const { t } = useI18n();
  const { run } = useTiAction();
  const { data } = useTiData<ISettings>(props.open ? '/api/soc-metrics/settings' : null);
  const [tab, setTab] = useState(0);
  const [form, setForm] = useState<ISettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldSearch, setFieldSearch] = useState('');
  const [loadFields, setLoadFields] = useState(false);
  const { data: jiraFieldList } = useTiData<{ id: string; name: string; custom: boolean; type: string | null }[]>(
    loadFields ? '/api/soc-metrics/jira-fields' : null
  );

  useEffect(() => {
    if (props.open && data) setForm(data);
  }, [props.open, data]);

  const fieldMatches = useMemo(() => {
    const needle = fieldSearch.trim().toLowerCase();
    return (jiraFieldList ?? []).filter((f) => !needle || f.name.toLowerCase().includes(needle) || f.id.includes(needle)).slice(0, 60);
  }, [jiraFieldList, fieldSearch]);

  const save = async (): Promise<void> => {
    if (!form) return;
    setSaving(true);
    const response = await run('put', '/api/soc-metrics/settings', {
      targets: form.targets,
      jiraEnabled: form.jiraEnabled,
      jiraJql: form.jiraJql,
      jiraFields: form.jiraFields,
      secopsEnabled: form.secopsEnabled,
      ticketEnabled: form.ticketEnabled,
      ingestionEnabled: form.ingestionEnabled,
      rulesEnabled: form.rulesEnabled,
      syncMinutes: form.syncMinutes
    }, 'Saving...');
    setSaving(false);
    if (response.isSuccess) props.onClose(true);
  };

  const clearSource = async (source: string): Promise<void> => {
    if (!window.confirm(t('Remove every stored incident from {source}? They come back on the next sync.', { source: t(SOURCE_LABEL[source]) }))) return;
    await run('delete', `/api/soc-metrics/incidents?source=${source}`, {}, 'Removing...');
  };

  const setTarget = (p: string, stage: (typeof STAGES)[number], value: string): void => {
    if (!form) return;
    setForm({ ...form, targets: { ...form.targets, [p]: { ...form.targets[p], [stage]: Number(value) } } });
  };

  return (
    <Dialog open={props.open} onClose={(): void => props.onClose(false)} maxWidth="md" fullWidth>
      <DialogTitle>{t('SOC Metrics settings')}</DialogTitle>
      <DialogContent dividers>
        <Tabs value={tab} onChange={(_e, value: number): void => setTab(value)} className="mb-3" variant="scrollable">
          <Tab label={t('Sources')} />
          <Tab label={t('Jira mapping')} />
          <Tab label={t('SLA targets')} />
        </Tabs>
        {!form ? (
          <Box className="py-6 text-center text-sm">{t('Loading...')}</Box>
        ) : tab === 0 ? (
          <Box className="space-y-3">
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {t('AgenticSOC only reads from these sources. The server syncs them on its own at the interval below, even when nobody has SOC Metrics open. Sync now runs it at once.')}
            </Box>
            <TextField
              select
              size="small"
              label={t('Auto sync every')}
              value={form.syncMinutes}
              onChange={(e): void => setForm({ ...form, syncMinutes: Number(e.target.value) })}
              sx={{ minWidth: 200 }}
              helperText={t('Shorter intervals call Jira and Google SecOps more often.')}
            >
              {[5, 15, 30, 60, 180].map((m) => (
                <MenuItem key={m} value={m}>
                  {fmtMinutes(m)}
                </MenuItem>
              ))}
            </TextField>
            <Box>
              <FormControlLabel
                control={<Switch checked={form.jiraEnabled} onChange={(e): void => setForm({ ...form, jiraEnabled: e.target.checked })} />}
                label={t('Jira: issues found by the JQL in Jira mapping')}
              />
              {!form.jiraConfigured ? (
                <Alert severity="warning" className="mt-1">
                  {t('Jira is not connected yet. Set it up in Admin > Integrations.')}
                </Alert>
              ) : null}
            </Box>
            <FormControlLabel
              control={<Switch checked={form.secopsEnabled} onChange={(e): void => setForm({ ...form, secopsEnabled: e.target.checked })} />}
              label={t('Google SecOps cases: SOAR API (GET only) for clients mapped in Manage > SOAR Connections, else the SecOps MCP connection')}
            />
            <FormControlLabel
              control={<Switch checked={form.ingestionEnabled} onChange={(e): void => setForm({ ...form, ingestionEnabled: e.target.checked })} />}
              label={t('Google SecOps (service account): log ingestion of every client with a Chronicle key in Manage > Customer')}
            />
            <Box className="-mt-1 pl-12 text-xs" sx={{ color: 'text.secondary' }}>
              {t('Reads the SecOps ingestion metrics (read-only dashboard query) on every sync: events, GB, errors and drops per log type and WIB day. The service account needs chronicle.dashboardQueries.execute. Shown in the Log ingestion tab.')}
            </Box>
            <FormControlLabel
              control={<Switch checked={!!form.rulesEnabled} onChange={(e): void => setForm({ ...form, rulesEnabled: e.target.checked })} />}
              label={t('Google SecOps (service account): rule health of every client with a Chronicle key in Manage > Customer')}
            />
            <Box className="-mt-1 pl-12 text-xs" sx={{ color: 'text.secondary' }}>
              {t('Read-only: lists the custom rules, curated rule sets and curated rules (GET), and counts detections per rule and WIB day with a dashboard query. Nothing is changed in SecOps. Shown in the Rule health tab.')}
            </Box>
            <FormControlLabel
              control={<Switch checked={form.ticketEnabled} onChange={(e): void => setForm({ ...form, ticketEnabled: e.target.checked })} />}
              label={t('Ticket checking: SOAR cases and Jira tickets AgenticSOC already tracks')}
            />
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {t('Incidents sent through the AgenticSOC API (Admin > API Access) are always counted.')}
            </Box>
            <Box className="pt-2">
              <Box className="mb-1 text-sm font-semibold">{t('Clear stored incidents')}</Box>
              <Box className="flex flex-wrap gap-2">
                {Object.keys(SOURCE_LABEL).map((source) => (
                  <Button key={source} size="small" color="error" variant="outlined" onClick={(): Promise<void> => clearSource(source)}>
                    {t(SOURCE_LABEL[source])}
                  </Button>
                ))}
              </Box>
            </Box>
          </Box>
        ) : tab === 1 ? (
          <Box className="space-y-3">
            <TextField
              label={t('JQL')}
              value={form.jiraJql}
              onChange={(e): void => setForm({ ...form, jiraJql: e.target.value })}
              fullWidth
              multiline
              minRows={2}
              helperText={t('Which issues are incidents. Example: project = SOC AND issuetype = "Security Incident" AND created >= -90d')}
            />
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {t('Jira field id for each value (for example priority, created, resolutiondate or customfield_10127). Leave empty when Jira has no such field. Dates may be date fields or Jira SLA fields.')}
            </Box>
            <Box className="grid gap-2" sx={{ gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              {FIELD_LABELS.map(([key, label]) => (
                <TextField
                  key={key}
                  size="small"
                  label={t(label)}
                  value={form.jiraFields[key] ?? ''}
                  placeholder={t('not used')}
                  slotProps={{ inputLabel: { shrink: true } }}
                  onChange={(e): void => setForm({ ...form, jiraFields: { ...form.jiraFields, [key]: e.target.value.trim() } })}
                />
              ))}
            </Box>
            <Box className="flex gap-2">
              <Button size="small" onClick={(): void => setForm({ ...form, jiraFields: form.defaults.jiraFields, jiraJql: form.defaults.jiraJql })}>
                {t('Reset to defaults')}
              </Button>
              <Button size="small" disabled={!form.jiraConfigured} onClick={(): void => setLoadFields(true)}>
                {t('Find Jira field ids')}
              </Button>
            </Box>
            {loadFields ? (
              <Box>
                <TextField size="small" fullWidth placeholder={t('Search fields')} value={fieldSearch} onChange={(e): void => setFieldSearch(e.target.value)} />
                <Box className="mt-1 max-h-48 overflow-y-auto text-xs">
                  {fieldMatches.map((f) => (
                    <Box key={f.id} className="flex justify-between gap-2 border-b py-1" sx={{ borderColor: 'divider' }}>
                      <span>{f.name}</span>
                      <code>{f.id}</code>
                    </Box>
                  ))}
                </Box>
              </Box>
            ) : null}
          </Box>
        ) : (
          <Box className="space-y-3">
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {t('One SLA for every incident (Jira, SecOps, tickets), in minutes per priority; the defaults are the Jira SLA goals. When Jira measures a stage (Time to first response, Time to Notify, Time to Remediate, Time to Close), Jira\'s elapsed time is compared with these targets; otherwise the time from detection. An incident meets its SLA when no measured stage is over target.')}
            </Box>
            <Box className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="py-1 text-left">{t('Priority')}</th>
                    <th className="py-1 text-left">{t('Response')}</th>
                    <th className="py-1 text-left">{t('Notify client')}</th>
                    <th className="py-1 text-left">{t('Remediate')}</th>
                    <th className="py-1 text-left">{t('Close')}</th>
                  </tr>
                </thead>
                <tbody>
                  {PRIORITY_LIST.map((p) => (
                    <tr key={p}>
                      <td className="py-1">
                        <PriorityBadge priority={p} />
                      </td>
                      {STAGES.map((stage) => (
                        <td key={stage} className="py-1 pr-2">
                          <TextField
                            size="small"
                            type="number"
                            value={form.targets[p]?.[stage] ?? ''}
                            onChange={(e): void => setTarget(p, stage, e.target.value)}
                            helperText={fmtMinutes(form.targets[p]?.[stage])}
                            slotProps={{ htmlInput: { min: 1 } }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Box>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={(): void => props.onClose(false)}>{t('Cancel')}</Button>
        <Button variant="contained" color="secondary" disabled={!form} loading={saving} onClick={save}>
          {t('Save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
