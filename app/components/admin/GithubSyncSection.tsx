'use client';

import { useTiAction } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Alert, Box, Button, Chip, MenuItem, Paper, TextField } from '@mui/material';
import { ReactElement, useEffect, useState } from 'react';

export interface IGithubSyncView {
  kind: 'github' | 'ghe';
  repoUrl: string;
  branch: string;
  hasToken: boolean;
  source: 'settings' | 'environment' | 'none';
}

const KINDS = [
  { value: 'github', label: 'GitHub.com', hint: 'Repository on github.com, for example https://github.com/my-org/soc-rules.' },
  {
    value: 'ghe',
    label: 'GitHub Enterprise',
    hint: 'Enterprise Server (https://github.mycompany.com/org/repo) or Enterprise Cloud with data residency (https://myorg.ghe.com/org/repo).'
  }
] as const;

// Admin > Integrations > GitHub Sync: where Use Case > Detection > GitHub Sync
// writes the rules. Private repositories only.
export default function GithubSyncSection(props: { data: IGithubSyncView | undefined; onSaved: () => Promise<unknown> }): ReactElement {
  const { t } = useI18n();
  const { run } = useTiAction();
  const [form, setForm] = useState({ kind: 'github' as 'github' | 'ghe', repoUrl: '', branch: 'main', token: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (props.data) setForm({ kind: props.data.kind, repoUrl: props.data.repoUrl, branch: props.data.branch || 'main', token: '' });
  }, [props.data]);

  const configured =
    props.data?.source === 'settings' ? props.data.hasToken && !!props.data.repoUrl : props.data?.source === 'environment';

  const call = async (key: string, method: 'put' | 'post', url: string, body: Record<string, unknown>, text: string) => {
    setBusy(key);
    const response = await run(method, url, body, text, { silent: method === 'post' });
    setBusy(null);
    return response;
  };

  const save = async (remove = false): Promise<void> => {
    if (remove && !window.confirm(t('Remove the GitHub Sync settings?'))) return;
    const body = remove
      ? { type: 'github-sync', repoUrl: '', clearKey: true }
      : { type: 'github-sync', kind: form.kind, repoUrl: form.repoUrl, branch: form.branch, apiKey: form.token };
    const response = await call('save', 'put', '/api/integration', body, 'Saving...');
    if (response.isSuccess) {
      setResult(null);
      setForm((f) => ({ ...f, token: '' }));
      await props.onSaved();
    }
  };

  const test = async (): Promise<void> => {
    const response = await call(
      'test',
      'post',
      '/api/integration/test',
      { type: 'github-sync', kind: form.kind, repoUrl: form.repoUrl, branch: form.branch, apiKey: form.token },
      'Testing...'
    );
    setResult({ ok: response.isSuccess, text: response.message });
  };

  return (
    <Paper variant="outlined" className="p-4" sx={{ borderRadius: 3 }}>
      <Box className="flex flex-wrap items-center justify-between gap-2">
        <Box className="text-lg font-semibold">{t('GitHub Sync')}</Box>
        {props.data ? (
          configured ? (
            <Chip
              size="small"
              color="success"
              variant="outlined"
              label={props.data.source === 'environment' ? t('From environment') : t('Connected')}
            />
          ) : (
            <Chip size="small" label={t('Not connected')} />
          )
        ) : null}
      </Box>
      <Box className="mt-0.5 mb-4 text-sm" sx={{ color: 'text.secondary' }}>
        {t(
          'Repository that Use Case > Detection > GitHub Sync writes the rules to (one file per use case and per client). Only a private repository is accepted, because the files contain client rules.'
        )}
      </Box>
      <Box className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <TextField
          select
          size="small"
          label={t('Type')}
          value={form.kind}
          onChange={(e): void => setForm((f) => ({ ...f, kind: e.target.value as 'github' | 'ghe' }))}
          helperText={t(KINDS.find((k) => k.value === form.kind)!.hint)}
        >
          {KINDS.map((kind) => (
            <MenuItem key={kind.value} value={kind.value}>
              {kind.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label={t('Repository URL')}
          value={form.repoUrl}
          placeholder={form.kind === 'github' ? 'https://github.com/my-org/soc-rules' : 'https://github.mycompany.com/soc/rules'}
          onChange={(e): void => setForm((f) => ({ ...f, repoUrl: e.target.value }))}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField size="small" label={t('Branch')} value={form.branch} onChange={(e): void => setForm((f) => ({ ...f, branch: e.target.value }))} />
        <TextField
          size="small"
          type="password"
          autoComplete="new-password"
          label={t('Access token')}
          value={form.token}
          placeholder={props.data?.hasToken ? t('Stored. Leave empty to keep it.') : ''}
          onChange={(e): void => setForm((f) => ({ ...f, token: e.target.value }))}
          slotProps={{ inputLabel: { shrink: true } }}
          helperText={t('Fine-grained token for this repository only, with Contents: Read and write. Stored encrypted, never shown again.')}
        />
      </Box>
      {result ? (
        <Alert severity={result.ok ? 'success' : 'error'} className="mt-3">
          {result.text}
        </Alert>
      ) : null}
      <Box className="mt-3 flex flex-wrap gap-2">
        <Button variant="contained" color="secondary" loading={busy === 'save'} onClick={(): Promise<void> => save()}>
          {t('Save')}
        </Button>
        <Button variant="outlined" loading={busy === 'test'} disabled={!form.repoUrl} onClick={test}>
          {t('Test connection')}
        </Button>
        {props.data?.source === 'settings' ? (
          <Button color="error" loading={busy === 'save'} onClick={(): Promise<void> => save(true)}>
            {t('Remove connection')}
          </Button>
        ) : null}
      </Box>
    </Paper>
  );
}
