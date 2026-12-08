'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import { copyText, JobStatusChip, Section, TiLink } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { DRAFT_STATUS_COLOR, DRAFT_STATUS_LABEL, IRuleDraft } from '@/hooks/useRuleDraft';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import {
  AutoAwesome as AiIcon,
  CheckCircle as CheckIcon,
  ContentCopy as CopyIcon,
  Delete as DeleteIcon,
  Sync as SyncIcon,
  LibraryAdd as PromoteIcon,
  NavigateNext as NavigateNextIcon,
  Save as SaveIcon,
  Spellcheck as VerifyIcon
} from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Chip, CircularProgress, MenuItem, TextField } from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ReactElement, useEffect, useState } from 'react';

const SEVERITIES = ['low', 'medium', 'high', 'critical'];

export default function RuleDraftDetailPage(): ReactElement {
  const { t } = useI18n();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('rule-draft.manage');
  const { run } = useTiAction();
  const { data: draft, isLoading, mutate } = useTiData<IRuleDraft>(id ? `/api/use-case/draft/${id}` : null, (latest) =>
    latest?.aiStatus === 'running' ? 3000 : 0
  );
  const [form, setForm] = useState({ name: '', description: '', severity: 'medium', detection: '', status: 'draft' });
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'delete' | null>(null);

  useEffect(() => {
    if (draft && draft.aiStatus !== 'running') {
      setForm({
        name: draft.name,
        description: draft.description,
        severity: draft.severity,
        detection: draft.detection,
        status: draft.status === 'promoted' ? 'approved' : draft.status
      });
    }
  }, [draft]);

  if (isLoading && !draft) {
    return (
      <Box className="flex justify-center p-10">
        <CircularProgress />
      </Box>
    );
  }
  if (!draft) return <Alert severity="warning">{t('Draft not found.')}</Alert>;

  const inLibrary = !!draft.useCaseId;
  const running = draft.aiStatus === 'running';
  const editable = canManage && !inLibrary && !running;
  const isSecOps = /secops|chronicle/i.test(draft.toolName);
  const dirty =
    form.name !== draft.name ||
    form.description !== draft.description ||
    form.severity !== draft.severity ||
    form.detection !== draft.detection ||
    form.status !== draft.status;

  const act = async (name: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(name);
    await fn();
    setBusy(null);
    await mutate();
  };
  const save = (): Promise<void> => act('save', () => run('put', `/api/use-case/draft/${id}`, form, 'Saving...'));
  const patch = (action: string, label: string): Promise<void> =>
    act(action, async () => {
      if (dirty && action !== 'regenerate') await run('put', `/api/use-case/draft/${id}`, form, 'Saving...', { silent: true });
      return run('patch', `/api/use-case/draft/${id}`, { action }, label);
    });

  const notes = draft.notes;
  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Use Case</T>
        </Box>
        <Box className="text-sm">
          <TiLink href="/demc/use-case/draft">{t('Rule Drafts')}</TiLink>
        </Box>
        <Box className="text-sm font-bold">{draft.name}</Box>
      </Breadcrumbs>

      <Box className="flex flex-wrap items-center gap-2">
        <Box className="text-2xl font-bold">{draft.name}</Box>
        <Chip size="small" color={DRAFT_STATUS_COLOR[draft.status]} label={DRAFT_STATUS_LABEL[draft.status]} />
        <Chip size="small" variant="outlined" label={draft.toolName} />
        {draft.aiStatus !== 'none' ? <JobStatusChip status={draft.aiStatus} error={draft.aiError} /> : null}
      </Box>
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {draft.threatModelId ? (
          <>
            From the threat profile of{' '}
            <TiLink href={`/demc/threat-intel/modelling/${draft.threatModelId}`}>{draft.threatModelName ?? 'a client'}</TiLink>
            {' · '}
          </>
        ) : null}
        {draft.customerName ? `Client: ${draft.customerName} · ` : ''}
        Techniques: {draft.techniques.join(', ') || '-'}
      </Box>

      {running ? <Alert severity="info">{t('AI is writing the rule. This page updates by itself.')}</Alert> : null}
      {draft.aiStatus === 'failed' ? <Alert severity="error">{draft.aiError}</Alert> : null}
      {draft.aiStatus === 'done' && draft.aiError ? (
        <Alert severity="info">{draft.aiError}</Alert>
      ) : null}
      {inLibrary && (draft.library === 'archived' || draft.library === 'missing') ? (
        <Alert
          severity="warning"
          action={
            canManage ? (
              <CustomButton
                label="Sync"
                variant="text"
                fullWidth={false}
                startIcon={<SyncIcon />}
                handleAction={(): Promise<void> => patch('sync', 'Syncing...')}
              />
            ) : undefined
          }
        >
          {t(
            draft.library === 'archived'
              ? 'The rule made from this draft was archived in Use Case > Detection. Sync puts the draft back to Approved so it can be edited and added again.'
              : 'The rule made from this draft no longer exists in Use Case > Detection. Sync puts the draft back to Approved so it can be edited and added again.'
          )}
        </Alert>
      ) : inLibrary ? (
        <Alert
          severity="success"
          action={
            <CustomButton
              label="Open use case"
              variant="text"
              fullWidth={false}
              handleAction={(): void => router.push(`/demc/use-case/detection/${draft.useCaseId}`)}
            />
          }
        >
          {t('This draft is in the library. Edit and deploy it in Use Case > Detection.')}
        </Alert>
      ) : (
        <Alert severity="warning">{t('AI draft: check the logic, field names and thresholds, and test it before it is deployed.')}</Alert>
      )}

      <Section title="Rule">
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: '2fr 1fr 1fr' } }}>
          <TextField size="small" label={t('Name')} value={form.name} disabled={!editable} onChange={(e): void => setForm({ ...form, name: e.target.value })} />
          <TextField
            select
            size="small"
            label={t('Severity')}
            value={form.severity}
            disabled={!editable}
            onChange={(e): void => setForm({ ...form, severity: e.target.value })}
          >
            {SEVERITIES.map((s) => (
              <MenuItem key={s} value={s}>
                {s}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label={t('Review')}
            value={form.status}
            disabled={!editable}
            onChange={(e): void => setForm({ ...form, status: e.target.value })}
          >
            {['draft', 'approved', 'rejected'].map((s) => (
              <MenuItem key={s} value={s}>
                {DRAFT_STATUS_LABEL[s]}
              </MenuItem>
            ))}
          </TextField>
        </Box>
        <TextField
          className="mt-3"
          size="small"
          fullWidth
          multiline
          minRows={2}
          label={t('What it detects')}
          value={form.description}
          disabled={!editable}
          onChange={(e): void => setForm({ ...form, description: e.target.value })}
        />
        <Box className="mt-3 flex items-center justify-between">
          <Box className="text-sm font-bold">{isSecOps ? 'YARA-L 2.0' : 'KQL'}</Box>
          {form.detection ? (
            <CustomButton label="Copy" variant="text" fullWidth={false} startIcon={<CopyIcon />} handleAction={(): Promise<void> => copyText(form.detection)} />
          ) : null}
        </Box>
        <TextField
          fullWidth
          multiline
          minRows={14}
          value={form.detection}
          disabled={!editable}
          placeholder={running ? t('AI is writing the rule...') : t('Rule text')}
          onChange={(e): void => setForm({ ...form, detection: e.target.value })}
          slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 }, spellCheck: false } }}
        />
        {draft.verify ? (
          <Alert severity={draft.verify.isValid ? 'success' : 'error'} className="mt-2">
            {draft.verify.isValid
              ? `Compiles in Google SecOps (checked in ${draft.verify.customerName}).`
              : `Does not compile in Google SecOps (checked in ${draft.verify.customerName}):`}
            {draft.verify.diagnostics.length && !draft.verify.isValid ? (
              <Box component="ul" className="mt-1 list-disc pl-5 font-mono text-xs">
                {draft.verify.diagnostics.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </Box>
            ) : null}
          </Alert>
        ) : null}
        {canManage && !inLibrary ? (
          <Box className="mt-3 flex flex-wrap gap-2">
            <CustomButton label="Save" fullWidth={false} startIcon={<SaveIcon />} isLoading={busy === 'save'} isDisable={!dirty || running} handleAction={save} />
            {isSecOps ? (
              <CustomButton
                label="Check syntax in SecOps"
                variant="outlined"
                fullWidth={false}
                startIcon={<VerifyIcon />}
                isLoading={busy === 'verify'}
                isDisable={running || !form.detection.trim()}
                handleAction={(): Promise<void> => patch('verify', 'Compiling in Google SecOps...')}
              />
            ) : null}
            <CustomButton
              label={draft.detection ? 'Write again with AI' : 'Write with AI'}
              variant="outlined"
              fullWidth={false}
              startIcon={<AiIcon />}
              isLoading={busy === 'regenerate'}
              isDisable={running}
              handleAction={(): Promise<void> => patch('regenerate', 'Starting AI...')}
            />
            <CustomButton
              label="Add to library"
              fullWidth={false}
              startIcon={<PromoteIcon />}
              isLoading={busy === 'promote'}
              isDisable={running || !form.detection.trim()}
              handleAction={async (): Promise<void> => {
                if (!window.confirm(t('Add this draft to the library as a new use case with this rule? It is not deployed yet.'))) return;
                await patch('promote', 'Adding to the library...');
              }}
            />
            <Box className="flex-1" />
            <CustomButton label="Delete" variant="text" fullWidth={false} startIcon={<DeleteIcon />} handleAction={(): void => setConfirm('delete')} />
          </Box>
        ) : null}
      </Section>

      {notes ? (
        <Section title="Notes for the SOC">
          {notes.baseline ? (
            <Alert severity="info" className="mb-3">
              {t('Built from a detections.ai rule')}:{' '}
              <Box component="a" href={notes.baseline.url} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{notes.baseline.title}</Box>
              {notes.baseline.author ? ` (${notes.baseline.author})` : ''}
              {notes.baseline.translated ? ` · ${t('translated from {lang}', { lang: notes.baseline.language })}` : ''}
              {'. '}
              {t('AgenticSOC AI adapted it to the client and our conventions.')}
            </Alert>
          ) : null}
          <Box className="grid gap-4 text-sm" sx={{ gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
            <Box>
              <Box className="font-bold">How it works</Box>
              <Box className="whitespace-pre-wrap">{notes.howItWorks || '-'}</Box>
            </Box>
            <Box>
              <Box className="font-bold">Log sources needed</Box>
              <Box>{notes.logSources.join(', ') || '-'}</Box>
            </Box>
            <Box>
              <Box className="font-bold">Likely false positives</Box>
              <Box className="whitespace-pre-wrap">{notes.falsePositives || '-'}</Box>
            </Box>
            <Box>
              <Box className="font-bold">Tuning per client</Box>
              <Box className="whitespace-pre-wrap">{notes.tuning || '-'}</Box>
            </Box>
            <Box sx={{ gridColumn: { md: '1 / span 2' } }}>
              <Box className="flex items-center gap-1 font-bold">
                <CheckIcon fontSize="small" color="success" /> How to test it
              </Box>
              <Box className="whitespace-pre-wrap">{notes.testing || '-'}</Box>
            </Box>
          </Box>
        </Section>
      ) : null}

      <CustomConfirmationDialog
        name={`draft "${draft.name}"`}
        isOpenDialog={confirm === 'delete'}
        isLoading={false}
        handleClose={(): void => setConfirm(null)}
        handleAction={async (): Promise<void> => {
          setConfirm(null);
          const response = await run('delete', `/api/use-case/draft/${id}`, undefined, 'Deleting...');
          if (response.isSuccess) router.push('/demc/use-case/draft');
        }}
      />
    </Box>
  );
}
