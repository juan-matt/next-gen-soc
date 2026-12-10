'use client';

import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Add as AddIcon, Delete as DeleteIcon } from '@mui/icons-material';
import { Alert, Box, Button, Chip, IconButton, MenuItem, Paper, TextField } from '@mui/material';
import { ReactElement, useEffect, useState } from 'react';

interface IS1View {
  id: string;
  name: string;
  region: string;
  url: string;
  hasToken: boolean;
  fromEnv: boolean;
}
interface ICortexView {
  id: string;
  name: string;
  customerId: string | null;
  url: string;
  keyId: string;
  hasKey: boolean;
  level: 'standard' | 'advanced';
}
interface IMdrView {
  s1: IS1View[];
  cortex: ICortexView[];
  clients: { id: string; name: string }[];
}

type S1Row = Omit<IS1View, 'hasToken' | 'fromEnv'> & { token: string; hasToken: boolean; isNew?: boolean };
type CortexRow = Omit<ICortexView, 'hasKey'> & { key: string; hasKey: boolean; isNew?: boolean };

const newId = (): string => `new-${Math.random().toString(36).slice(2, 8)}`;

// Admin > Integrations > EDR / MDR: SentinelOne consoles (MDR > Customer picks
// one by region code) and Cortex XDR tenants (one per client). Read-only use.
export default function MdrIntegrationSection(): ReactElement {
  const { t } = useI18n();
  const { run } = useTiAction();
  const { data, mutate } = useTiData<IMdrView>('/api/integration/mdr');
  const [s1, setS1] = useState<S1Row[]>([]);
  const [cortex, setCortex] = useState<CortexRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!data) return;
    setS1(data.s1.filter((c) => !c.fromEnv).map((c) => ({ ...c, token: '' })));
    setCortex(data.cortex.map((c) => ({ ...c, key: '' })));
  }, [data]);

  const clientOptions = data?.clients ?? [];
  const envConsoles = (data?.s1 ?? []).filter((c) => c.fromEnv);

  const save = async (): Promise<void> => {
    setBusy('save');
    const response = await run(
      'put',
      '/api/integration/mdr',
      {
        s1: s1.map((c) => ({ id: c.isNew ? undefined : c.id, name: c.name, region: c.region, url: c.url, token: c.token })),
        cortex: cortex.map((c) => ({
          id: c.isNew ? undefined : c.id,
          name: c.name,
          customerId: c.customerId,
          url: c.url,
          keyId: c.keyId,
          key: c.key,
          level: c.level
        }))
      },
      'Saving...'
    );
    setBusy(null);
    if (response.isSuccess) {
      setResult(null);
      await mutate();
    }
  };
  const test = async (kind: 's1' | 'cortex', id: string): Promise<void> => {
    setBusy(`test-${id}`);
    const response = await run('post', '/api/integration/mdr', { kind, id }, 'Testing...', { silent: true });
    setBusy(null);
    setResult({ ok: response.isSuccess, text: response.message ?? '' });
  };

  const setS1Row = (index: number, patch: Partial<S1Row>): void => setS1((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const setCortexRow = (index: number, patch: Partial<CortexRow>): void =>
    setCortex((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const configured = (data?.s1.length ?? 0) + (data?.cortex.length ?? 0) > 0;

  return (
    <Paper variant="outlined" className="p-4" sx={{ borderRadius: 3 }}>
      <Box className="flex flex-wrap items-center justify-between gap-2">
        <Box className="text-lg font-semibold">{t('EDR / MDR')}</Box>
        {data ? (
          <Chip size="small" color={configured ? 'success' : 'default'} variant="outlined" label={configured ? t('Connected') : t('Not connected')} />
        ) : null}
      </Box>
      <Box className="mt-1 text-sm" sx={{ color: 'text.secondary' }}>
        {t(
          'SentinelOne and Cortex XDR for the MDR menus (Alerts, Agent Health, Coverage, Endpoint). Read-only: AgenticSOC never mitigates, isolates or changes anything in the consoles. Use API tokens with a viewer role.'
        )}
      </Box>

      <Box className="mt-4 font-semibold">SentinelOne</Box>
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {t('One row per console: the API URL and token live only here. MDR > Customer keeps the customer, its Site IDs and which console (region code) it belongs to; a region still used there cannot be removed.')}
      </Box>
      {envConsoles.length ? (
        <Alert severity="info" className="mt-2">
          {t('From the server environment')}: {envConsoles.map((c) => `${c.region} (${c.url})`).join(', ')}. {t('A console saved here with the same region code replaces it.')}
        </Alert>
      ) : null}
      <Box className="mt-2 space-y-2">
        {s1.map((row, index) => (
          <Box key={row.id} className="flex flex-wrap items-start gap-2">
            <TextField size="small" label={t('Name')} value={row.name} onChange={(e): void => setS1Row(index, { name: e.target.value })} sx={{ width: 160 }} />
            <TextField
              size="small"
              label={t('Region code')}
              value={row.region}
              onChange={(e): void => setS1Row(index, { region: e.target.value.toUpperCase().slice(0, 5) })}
              sx={{ width: 110 }}
            />
            <TextField
              size="small"
              label={t('Console URL')}
              placeholder="https://xxx.sentinelone.net"
              value={row.url}
              onChange={(e): void => setS1Row(index, { url: e.target.value })}
              sx={{ width: 280 }}
            />
            <TextField
              size="small"
              type="password"
              label={t('API token')}
              placeholder={row.hasToken ? t('Saved - leave blank to keep') : ''}
              value={row.token}
              onChange={(e): void => setS1Row(index, { token: e.target.value })}
              sx={{ width: 240 }}
            />
            {!row.isNew ? (
              <Button variant="outlined" loading={busy === `test-${row.id}`} onClick={(): Promise<void> => test('s1', row.id)}>
                {t('Test')}
              </Button>
            ) : null}
            <IconButton aria-label="Remove" onClick={(): void => setS1((rows) => rows.filter((_, i) => i !== index))}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Box>
        ))}
        <Button
          size="small"
          startIcon={<AddIcon />}
          onClick={(): void => setS1((rows) => [...rows, { id: newId(), name: '', region: '', url: '', token: '', hasToken: false, isNew: true }])}
        >
          {t('Add SentinelOne console')}
        </Button>
      </Box>

      <Box className="mt-4 font-semibold">Cortex XDR</Box>
      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
        {t('One row per tenant and client. In Cortex XDR: Settings > Configurations > API Keys: create a key with a viewer role, then copy the API URL, the key ID and the key.')}
      </Box>
      <Box className="mt-2 space-y-2">
        {cortex.map((row, index) => (
          <Box key={row.id} className="flex flex-wrap items-start gap-2">
            <TextField size="small" label={t('Name')} value={row.name} onChange={(e): void => setCortexRow(index, { name: e.target.value })} sx={{ width: 160 }} />
            <TextField
              select
              size="small"
              label={t('Client')}
              value={row.customerId ?? ''}
              onChange={(e): void => setCortexRow(index, { customerId: e.target.value || null })}
              sx={{ width: 180 }}
            >
              <MenuItem value="">{t('None')}</MenuItem>
              {clientOptions.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              label={t('API URL')}
              placeholder="https://api-xxx.xdr.sg.paloaltonetworks.com"
              value={row.url}
              onChange={(e): void => setCortexRow(index, { url: e.target.value })}
              sx={{ width: 300 }}
            />
            <TextField size="small" label={t('Key ID')} value={row.keyId} onChange={(e): void => setCortexRow(index, { keyId: e.target.value })} sx={{ width: 90 }} />
            <TextField
              size="small"
              type="password"
              label={t('API key')}
              placeholder={row.hasKey ? t('Saved - leave blank to keep') : ''}
              value={row.key}
              onChange={(e): void => setCortexRow(index, { key: e.target.value })}
              sx={{ width: 220 }}
            />
            <TextField
              select
              size="small"
              label={t('Security level')}
              value={row.level}
              onChange={(e): void => setCortexRow(index, { level: e.target.value === 'advanced' ? 'advanced' : 'standard' })}
              sx={{ width: 140 }}
            >
              <MenuItem value="standard">Standard</MenuItem>
              <MenuItem value="advanced">Advanced</MenuItem>
            </TextField>
            {!row.isNew ? (
              <Button variant="outlined" loading={busy === `test-${row.id}`} onClick={(): Promise<void> => test('cortex', row.id)}>
                {t('Test')}
              </Button>
            ) : null}
            <IconButton aria-label="Remove" onClick={(): void => setCortex((rows) => rows.filter((_, i) => i !== index))}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Box>
        ))}
        <Button
          size="small"
          startIcon={<AddIcon />}
          onClick={(): void =>
            setCortex((rows) => [...rows, { id: newId(), name: '', customerId: null, url: '', keyId: '', key: '', hasKey: false, level: 'standard', isNew: true }])
          }
        >
          {t('Add Cortex XDR tenant')}
        </Button>
      </Box>

      {result ? (
        <Alert severity={result.ok ? 'success' : 'error'} className="mt-3">
          {result.text}
        </Alert>
      ) : null}
      <Box className="mt-3 flex flex-wrap gap-2">
        <Button variant="contained" color="secondary" loading={busy === 'save'} onClick={save}>
          {t('Save')}
        </Button>
      </Box>
    </Paper>
  );
}
