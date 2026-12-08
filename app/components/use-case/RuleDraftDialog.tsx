'use client';

import CustomButton from '@/components/custom/CustomButton';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Alert, Box, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from '@mui/material';
import { useRouter } from 'next/navigation';
import { ReactElement, useEffect, useState } from 'react';

export interface IRuleDraftPreset {
  name: string;
  description?: string;
  techniques?: string[];
  customerId?: string | null;
  threatModelId?: string | null;
  source?: 'manual' | 'threat-model' | 'coverage';
}

interface IOptions {
  tools: { id: string; name: string }[];
  clients: { id: string; name: string }[];
}

// Start a rule draft: AI writes the rule in Use Case > Rule Drafts, where it
// is reviewed, checked and promoted to the library.
export default function RuleDraftDialog(props: {
  open: boolean;
  preset: IRuleDraftPreset | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
}): ReactElement {
  const { t } = useI18n();
  const router = useRouter();
  const { run } = useTiAction();
  const { data: options, isLoading } = useTiData<IOptions>(props.open ? '/api/use-case/draft?options=1' : null);
  const error = props.open && !isLoading && !options;
  const [form, setForm] = useState({ name: '', description: '', techniques: '', toolId: '', customerId: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!props.open) return;
    setForm({
      name: props.preset?.name ?? '',
      description: props.preset?.description ?? '',
      techniques: (props.preset?.techniques ?? []).join(', '),
      toolId: '',
      customerId: props.preset?.customerId ?? ''
    });
  }, [props.open, props.preset]);

  useEffect(() => {
    if (options && !form.toolId && options.tools.length) {
      const secops = options.tools.find((tool) => /secops|chronicle/i.test(tool.name)) ?? options.tools[0];
      setForm((f) => ({ ...f, toolId: secops.id }));
    }
  }, [options, form.toolId]);

  const create = async (): Promise<void> => {
    setSaving(true);
    const response = await run<{ id: string }>(
      'post',
      '/api/use-case/draft',
      {
        name: form.name,
        description: form.description,
        techniques: form.techniques.split(/[,\s]+/).filter(Boolean),
        toolId: form.toolId,
        customerId: form.customerId || null,
        threatModelId: props.preset?.threatModelId ?? null,
        source: props.preset?.source ?? 'manual'
      },
      'Creating the draft...'
    );
    setSaving(false);
    if (response.isSuccess && response.data?.id) {
      props.onClose();
      if (props.onCreated) props.onCreated(response.data.id);
      else router.push(`/demc/use-case/draft/${response.data.id}`);
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t('Draft a detection rule')}</DialogTitle>
      <DialogContent>
        {error ? (
          <Alert severity="warning" className="mt-2">
            {t('You need the Rule Drafts permission (Use Case > Rule Drafts) to draft rules.')}
          </Alert>
        ) : (
          <Box className="space-y-3 pt-2">
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {t('AI writes the rule for the chosen platform. Google SecOps rules are compiled in SecOps and fixed once when they fail. Nothing is deployed: review the draft, then add it to the library.')}
            </Box>
            <TextField size="small" fullWidth label={t('Rule name')} value={form.name} onChange={(e): void => setForm({ ...form, name: e.target.value })} />
            <TextField
              size="small"
              fullWidth
              multiline
              minRows={2}
              label={t('What it should detect (optional)')}
              value={form.description}
              onChange={(e): void => setForm({ ...form, description: e.target.value })}
            />
            <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              <TextField
                select
                size="small"
                label={t('Platform')}
                value={form.toolId}
                onChange={(e): void => setForm({ ...form, toolId: e.target.value })}
              >
                {(options?.tools ?? []).map((tool) => (
                  <MenuItem key={tool.id} value={tool.id}>
                    {tool.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                size="small"
                label={t('ATT&CK techniques')}
                placeholder="T1110, T1078"
                value={form.techniques}
                onChange={(e): void => setForm({ ...form, techniques: e.target.value })}
              />
            </Box>
            <TextField
              select
              size="small"
              fullWidth
              label={t('Client (its log types guide the rule)')}
              value={form.customerId}
              onChange={(e): void => setForm({ ...form, customerId: e.target.value })}
            >
              <MenuItem value="">{t('No client')}</MenuItem>
              {(options?.clients ?? []).map((client) => (
                <MenuItem key={client.id} value={client.id}>
                  {client.name}
                </MenuItem>
              ))}
            </TextField>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton
          label="Draft with AI"
          fullWidth={false}
          isLoading={saving}
          isDisable={!!error || form.name.trim().length < 3 || !form.toolId}
          handleAction={create}
        />
      </DialogActions>
    </Dialog>
  );
}
