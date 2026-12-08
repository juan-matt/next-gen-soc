'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import ThreatProfileView, { LevelChip, PROFILE_TABS } from '@/components/threat-intel/ThreatProfileView';
import {
  fmtDate,
  JobStatusChip,
  Section,
  TiBreadcrumbs,
  TiLink
} from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { ITiThreatModel, RUNNING_STATUSES, useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { isProfileV2 } from '@/utils/threat-profile-types';
import {
  Delete as DeleteIcon,
  Description as WordIcon,
  PictureAsPdf as PdfIcon,
  Replay as ReplayIcon
} from '@mui/icons-material';
import { Alert, Box, Chip, CircularProgress, LinearProgress, Paper } from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ReactElement, useState } from 'react';
import { toast } from 'react-toastify';

const STEP_LABEL: Record<string, string> = {
  queued: 'Queued',
  researching: 'Searching the web (company name, website, sector and countries only)...',
  drafting: 'Drafting the Cyber Threat Profile...'
};

export default function ThreatModelDetailPage(): ReactElement {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-modelling.manage');
  const { data: model, isLoading, mutate } = useTiData<ITiThreatModel>(
    id ? `/api/threat-model/${id}` : null,
    (latest) => (latest && RUNNING_STATUSES.includes(latest.status) ? 4000 : 0)
  );
  const { run, isAction } = useTiAction();
  const [tab, setTab] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [downloading, setDownloading] = useState<'docx' | 'pdf' | null>(null);
  const { getSession } = useSession();

  if (isLoading && !model) {
    return (
      <Box className="flex justify-center p-10">
        <CircularProgress />
      </Box>
    );
  }
  if (!model) {
    return (
      <Box className="space-y-3">
        <TiBreadcrumbs items={[<TiLink key="m" href="/demc/threat-intel/modelling">Threat Modelling</TiLink>, 'Profile']} />
        <Alert severity="warning">Threat model not found.</Alert>
      </Box>
    );
  }

  const profile = isProfileV2(model.result) ? model.result : null;
  const oldFormat = !!model.result && !profile;
  const running = RUNNING_STATUSES.includes(model.status);

  const download = async (format: 'docx' | 'pdf'): Promise<void> => {
    setDownloading(format);
    try {
      const session = await getSession();
      const response = await fetch(`/api/threat-model/${format}/${model.id}`, {
        headers: { Authorization: `Bearer ${session?.token}` }
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message ?? `Download failed (${response.status}).`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Cyber Threat Profile - ${model.company}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Download failed.');
    } finally {
      setDownloading(null);
    }
  };

  const rerun = async (): Promise<void> => {
    await run('post', `/api/threat-model/run/${model.id}`, {}, 'Starting...');
    await mutate();
  };

  return (
    <Box className="space-y-4">
      <TiBreadcrumbs
        items={[
          <TiLink key="m" href="/demc/threat-intel/modelling">
            Threat Modelling
          </TiLink>,
          model.company
        ]}
      />

      <Section
        title={`Cyber Threat Profile: ${model.company}`}
        action={
          <Box className="flex gap-2 print:hidden">
            {canManage ? (
              <>
                <CustomButton
                  label="Re-run"
                  variant="outlined"
                  fullWidth={false}
                  startIcon={<ReplayIcon />}
                  isLoading={isAction || running}
                  handleAction={rerun}
                />
                <CustomButton
                  label=""
                  color="error"
                  variant="outlined"
                  fullWidth={false}
                  startIcon={<DeleteIcon />}
                  handleAction={(): void => setConfirmDelete(true)}
                />
              </>
            ) : null}
          </Box>
        }
      >
        <Box className="space-y-2">
          <Box className="flex flex-wrap items-center gap-2 text-sm" sx={{ color: 'text.secondary' }}>
            <JobStatusChip status={model.status} error={model.error} />
            {profile ? <LevelChip level={profile.summary.threatLevel} /> : null}
            {model.website ? (
              <a href={model.website} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {model.website}
              </a>
            ) : null}
            {model.sector ? <span>· {model.sector}</span> : null}
            {model.countries ? <span>· {model.countries}</span> : null}
            <span>· Created {fmtDate(model.createdAt)}</span>
            {model.finishedAt ? <span>· Finished {fmtDate(model.finishedAt)}</span> : null}
          </Box>
          <Box className="flex flex-wrap gap-1">
            <Chip size="small" variant="outlined" label={model.searchWeb ? 'Web search: on' : 'Web search: off'} />
            <Chip
              size="small"
              variant="outlined"
              label={model.compareLogs ? `Compared with logs of ${model.customerName ?? '?'}` : 'Log comparison: off'}
            />
            {model.files.map((file) => (
              <Chip key={file.name} size="small" label={file.name} />
            ))}
          </Box>
          {model.notes ? (
            <Box className="text-sm whitespace-pre-wrap">
              <b>Notes: </b>
              {model.notes}
            </Box>
          ) : null}
          {running ? (
            <Box className="space-y-1">
              <Box className="text-sm">{STEP_LABEL[model.status] ?? 'Working...'}</Box>
              <LinearProgress color="secondary" />
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                This usually takes 2 to 5 minutes. You can leave this page; the work continues on the server.
              </Box>
            </Box>
          ) : null}
          {model.status === 'failed' && model.error ? <Alert severity="error">{model.error}</Alert> : null}
          {profile?.meta.webSearch === 'unavailable' || profile?.meta.webSearch === 'failed' ? (
            <Alert severity="warning">
              Web search {profile.meta.webSearch}: {profile.meta.webSearchNote}
            </Alert>
          ) : null}
          {profile?.meta.skippedFiles?.length ? (
            <Alert severity="warning">
              These files could not be read and were skipped: {profile.meta.skippedFiles.join(', ')}
            </Alert>
          ) : null}
          {profile?.meta.pdfAsText?.length ? (
            <Alert severity="info">
              This AI provider could not take PDFs directly, so only their text was read
              (diagrams inside them were not): {profile.meta.pdfAsText.join(', ')}
            </Alert>
          ) : null}
          {oldFormat ? (
            <Alert severity="info">
              This profile was drafted in the old format. Re-run it to get the full Cyber Threat
              Profile (organisation, crown jewels, actors, scenarios, rule coverage, use cases and
              Word export).
            </Alert>
          ) : null}
          {profile ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {profile.meta.author ? `Prepared by ${profile.meta.author}. ` : ''}Drafted by {profile.meta.provider} ({profile.meta.model})
              {profile.meta.webSearchBy ? `, web research by ${profile.meta.webSearchBy}` : ''}. AI
              output: review before sharing with the customer.
            </Box>
          ) : null}
        </Box>
      </Section>

      {profile ? (
        <Box className="space-y-3">
          <Box className="flex flex-wrap gap-2 print:hidden">
            <CustomButton
              label="Download as Word"
              fullWidth={false}
              startIcon={<WordIcon />}
              isLoading={downloading === 'docx'}
              isDisable={!!downloading}
              handleAction={(): Promise<void> => download('docx')}
            />
            <CustomButton
              label="Download as PDF"
              fullWidth={false}
              startIcon={<PdfIcon />}
              isLoading={downloading === 'pdf'}
              isDisable={!!downloading}
              handleAction={(): Promise<void> => download('pdf')}
            />
          </Box>
          <Paper variant="outlined" className="p-4 md:p-6" sx={{ borderRadius: 3 }}>
            <Box className="text-2xl leading-tight font-bold">{profile.title}</Box>
            <Box className="mt-2 text-sm" sx={{ color: 'text.secondary' }}>
              {new Date(profile.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
            </Box>
            <Box className="mt-1 text-sm">
              Drafted by the AI from public sources and the files uploaded. Check it before it is used.
            </Box>
            <Box className="mt-4 mb-4 flex flex-wrap gap-2 print:hidden">
              {PROFILE_TABS.map((label, index) => (
                <Chip
                  key={label}
                  label={label}
                  clickable
                  onClick={(): void => setTab(index)}
                  variant={tab === index ? 'filled' : 'outlined'}
                  color={tab === index ? 'secondary' : 'default'}
                  sx={{ fontSize: 14, height: 34, px: 1, fontWeight: tab === index ? 700 : 500 }}
                />
              ))}
            </Box>
            <ThreatProfileView profile={profile} tab={tab} modelId={model?.id} customerId={model?.customerId ?? null} />
          </Paper>
        </Box>
      ) : null}

      <CustomConfirmationDialog
        name={`threat model "${model.company}"`}
        isOpenDialog={confirmDelete}
        isLoading={isAction}
        handleClose={(): void => setConfirmDelete(false)}
        handleAction={async (): Promise<void> => {
          const response = await run('delete', `/api/threat-model/${model.id}`, undefined, 'Deleting...');
          if (response.isSuccess) router.push('/demc/threat-intel/modelling');
        }}
      />
    </Box>
  );
}
