'use client';

import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import { copyText, fmtDate, Section } from '@/components/threat-intel/TiShared';
import RuleDraftDialog, { IRuleDraftPreset } from '@/components/use-case/RuleDraftDialog';
import useSession from '@/contexts/ContextSession';
import {
  BAS_PLATFORM_LABEL,
  BAS_RESULT_COLOR,
  basTargetLabel,
  BAS_RESULT_HELP,
  BAS_RESULT_LABEL,
  BAS_RUN_STATUS_LABEL,
  BasResult,
  fmtLatency,
  IBasRun,
  IBasTest
} from '@/hooks/useDetectionValidation';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import {
  CheckCircleOutlined as ExecutedIcon,
  ContentCopy as CopyIcon,
  DeleteOutlined as DeleteIcon,
  EditNote as OverrideIcon,
  ExpandMore as ExpandMoreIcon,
  FactCheck as VerifyIcon,
  NavigateNext as NavigateNextIcon,
  PlayArrow as RunIcon,
  Refresh as RefreshIcon,
  Replay as ResetIcon,
  SkipNext as SkipIcon,
  AutoFixHigh as DraftIcon
} from '@mui/icons-material';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  TextField,
  Tooltip
} from '@mui/material';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ReactElement, useState } from 'react';

// Local time for a datetime-local input.
const toLocalInput = (date: Date): string => {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

function CommandBlock(props: { title: string; text: string | null }): ReactElement | null {
  const { t } = useI18n();
  if (!props.text) return null;
  return (
    <Box>
      <Box className="flex items-center justify-between">
        <Box className="text-xs font-bold uppercase" sx={{ color: 'text.secondary' }}>
          {t(props.title)}
        </Box>
        <Tooltip title={t('Copy')}>
          <IconButton size="small" onClick={(): Promise<void> => copyText(props.text!)}>
            <CopyIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
      <Box
        component="pre"
        className="max-h-72 overflow-auto rounded p-2 text-xs whitespace-pre-wrap break-all"
        sx={{ bgcolor: 'action.hover', fontFamily: 'monospace' }}
      >
        {props.text}
      </Box>
    </Box>
  );
}

function ResultChip(props: { result: BasResult; manual?: boolean }): ReactElement {
  const { t } = useI18n();
  return (
    <Tooltip title={t(BAS_RESULT_HELP[props.result])}>
      <Chip
        size="small"
        color={BAS_RESULT_COLOR[props.result]}
        variant={props.result === 'not_tested' || props.result === 'waiting' ? 'outlined' : 'filled'}
        label={`${t(BAS_RESULT_LABEL[props.result])}${props.manual ? ` (${t('manual')})` : ''}`}
      />
    </Tooltip>
  );
}

export default function ValidationRunPage(): ReactElement {
  const { t } = useI18n();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const { hasPermission } = useSession();
  const canManage = hasPermission('detection-validation.manage');
  const canDraft = hasPermission('rule-draft.manage');
  const url = `/api/detection-validation/${params?.id ?? ''}`;
  const { data: run, isLoading, mutate } = useTiData<IBasRun>(url);
  const { run: act, isAction } = useTiAction();
  const [executeFor, setExecuteFor] = useState<IBasTest | null>(null);
  const [executedAt, setExecutedAt] = useState('');
  const [overrideFor, setOverrideFor] = useState<IBasTest | null>(null);
  const [override, setOverride] = useState<{ result: BasResult; notes: string }>({ result: 'validated', notes: '' });
  const [draftPreset, setDraftPreset] = useState<IRuleDraftPreset | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const patch = async (payload: Record<string, unknown>, message = 'Saving. Please wait...'): Promise<boolean> => {
    const response = await act('patch', url, payload, message);
    await mutate();
    return response.isSuccess;
  };

  if (isLoading) return <Box className="p-6">{t('Loading...')}</Box>;
  if (!run) return <Alert severity="error">{t('Validation run not found.')}</Alert>;
  const s = run.summary;
  const executed = run.tests.filter((test) => test.status === 'executed').length;

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Use Case</T>
        </Box>
        <Link href="/demc/use-case/validation" className="text-sm hover:underline">
          <T>Detection Validation</T>
        </Link>
        <Box className="text-sm font-bold">{run.name}</Box>
      </Breadcrumbs>

      <Paper variant="outlined" className="p-4">
        <Box className="flex flex-wrap items-start justify-between gap-3">
          <Box>
            <Box className="text-lg font-bold">{run.name}</Box>
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {run.customerName} · {BAS_PLATFORM_LABEL[run.platform] ?? run.platform}
              {run.hostName ? ` · ${t(basTargetLabel(run.platform))}: ${run.hostName}` : ''} · {t('alert window {minutes} min', { minutes: run.windowMinutes })}
              {run.createdByName ? ` · ${run.createdByName}` : ''} · {fmtDate(run.createdAt)}
            </Box>
            {run.notes ? <Box className="mt-1 text-sm">{run.notes}</Box> : null}
          </Box>
          <Chip
            variant="outlined"
            color={run.status === 'completed' ? 'success' : run.status === 'in_progress' ? 'info' : 'default'}
            label={t(BAS_RUN_STATUS_LABEL[run.status] ?? run.status)}
          />
        </Box>
        <Box className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-6">
          {[
            { label: 'Executed', value: `${s.executed} / ${s.total}` },
            { label: 'Validated', value: s.validated },
            { label: 'Other rule', value: s.detectedOther },
            { label: 'Missed', value: s.missed },
            { label: 'Gap', value: s.gap },
            { label: 'Detection rate', value: s.detectionRate === null ? '-' : `${s.detectionRate}%` }
          ].map((item) => (
            <Paper key={item.label} variant="outlined" className="p-2 text-center">
              <Box className="text-xl font-bold">{item.value}</Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {t(item.label)}
              </Box>
            </Paper>
          ))}
        </Box>
        {canManage ? (
          <Box className="mt-3 flex flex-wrap gap-2">
            <Tooltip title={run.secopsConnected ? '' : t('The client has no Google SecOps MCP connection.')}>
              <span>
                <Button
                  variant="contained"
                  color="secondary"
                  startIcon={<VerifyIcon />}
                  disabled={!run.secopsConnected || !executed || isAction}
                  onClick={(): Promise<boolean> => patch({ action: 'verify' }, 'Reading SecOps alerts...')}
                >
                  {t('Verify in SecOps')}
                </Button>
              </span>
            </Tooltip>
            <Button startIcon={<RefreshIcon />} disabled={isAction} onClick={(): Promise<boolean> => patch({ action: 'refresh-rules' })}>
              {t('Refresh expected rules')}
            </Button>
            {run.status !== 'completed' ? (
              <Button
                startIcon={<ExecutedIcon />}
                disabled={isAction}
                onClick={(): Promise<boolean> => patch({ action: 'status', status: 'completed' })}
              >
                {t('Mark run completed')}
              </Button>
            ) : (
              <Button disabled={isAction} onClick={(): Promise<boolean> => patch({ action: 'status', status: 'in_progress' })}>
                {t('Reopen run')}
              </Button>
            )}
            <Box className="flex-1" />
            <Button color="error" startIcon={<DeleteIcon />} onClick={(): void => setConfirmDelete(true)}>
              {t('Delete run')}
            </Button>
          </Box>
        ) : null}
        {run.verifyMessage ? (
          <Box className="mt-2 text-xs" sx={{ color: 'text.secondary' }}>
            {t('Last check')}: {fmtDate(run.verifiedAt)} · {run.verifyMessage}
          </Box>
        ) : null}
      </Paper>

      {!run.secopsConnected ? (
        <Alert severity="warning">
          {t(
            '{name} has no Google SecOps MCP connection, so AgenticSOC cannot check the alerts. Set the results by hand, or add the connection in Admin > AI Provider > MCP Connectors.',
            { name: run.customerName }
          )}
        </Alert>
      ) : null}

      <Section title={t('How to run')}>
        <Box component="ol" className="list-decimal space-y-1 pl-5 text-sm">
          <li>{t('Open a test in the list below and read its warnings. Install the prerequisites if it has any.')}</li>
          <li>{t('Run the command on the test host, then press "Mark executed" straight away (or enter the time you ran it).')}</li>
          <li>{t('Run the cleanup command to undo the changes.')}</li>
          <li>{t('After the alerts have had time to arrive (usually 5 to 15 minutes), press "Verify in SecOps". AgenticSOC only reads alerts; it never changes anything in SecOps.')}</li>
          <li>{t('For Missed or Gap, draft or tune a rule, deploy it, then run the test again.')}</li>
        </Box>
        {run.tests.some((test) => /PathToAtomicsFolder/i.test([test.command, test.cleanupCommand ?? '', ...test.prereqs.map((p) => `${p.check ?? ''} ${p.get ?? ''}`)].join(' '))) ? (
          <Alert severity="info" className="mt-3">
            {t(
              'Some commands use PathToAtomicsFolder: replace it with the atomics folder of an Atomic Red Team copy on the host (for example C:\\AtomicRedTeam\\atomics), or run the prerequisite Install commands first.'
            )}
          </Alert>
        ) : null}
      </Section>

      {run.tests.map((test) => (
        <Accordion key={test.id} variant="outlined" disableGutters>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Box className="flex w-full flex-wrap items-center gap-2 pr-2">
              <span className="font-mono text-sm font-bold">{test.techniqueCode}</span>
              <Box className="min-w-0 flex-1">
                <Box className="truncate font-bold">{test.atomicName}</Box>
                <Box className="truncate text-xs" sx={{ color: 'text.secondary' }}>
                  {test.techniqueName}
                  {test.executedAt ? ` · ${t('run at')} ${fmtDate(test.executedAt)}` : ''}
                  {test.status === 'skipped' ? ` · ${t('skipped')}` : ''}
                </Box>
              </Box>
              {test.latencySec !== null ? (
                <Tooltip title={t('Time from execution to the first alert')}>
                  <Chip size="small" variant="outlined" label={fmtLatency(test.latencySec)} />
                </Tooltip>
              ) : null}
              <ResultChip result={test.result} manual={test.resultSource === 'manual'} />
            </Box>
          </AccordionSummary>
          <AccordionDetails className="space-y-3">
            {test.description ? <Box className="text-sm whitespace-pre-wrap">{test.description}</Box> : null}
            {test.warnings.length ? (
              <Alert severity="warning">
                {test.warnings.map((warning) => (
                  <Box key={warning}>{t(warning)}</Box>
                ))}
              </Alert>
            ) : null}

            <Box>
              <Box className="text-xs font-bold uppercase" sx={{ color: 'text.secondary' }}>
                {t('Rules expected to fire')}
              </Box>
              {test.expectedRules.length ? (
                <Box className="mt-1 flex flex-wrap gap-1">
                  {test.expectedRules.map((rule) => (
                    <Tooltip
                      key={rule.detailRuleId}
                      title={`${rule.useCaseName}${rule.chronicleRuleId ? ` · ${rule.chronicleRuleId}` : ''}${rule.live === false ? ` · ${t('not live')}` : ''}${rule.alerting === false ? ` · ${t('alerting off')}` : ''}`}
                    >
                      <Chip
                        size="small"
                        variant="outlined"
                        color={rule.live === false || rule.alerting === false ? 'warning' : 'default'}
                        label={rule.ruleName ?? rule.useCaseName}
                      />
                    </Tooltip>
                  ))}
                </Box>
              ) : (
                <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                  {t('None: the client has no rule for this technique.')}
                </Box>
              )}
              {test.expectedRules.some((rule) => rule.live === false || rule.alerting === false) ? (
                <Box className="mt-1 text-xs" sx={{ color: 'warning.main' }}>
                  {t('A rule that is not live or has alerting off will not raise an alert.')}
                </Box>
              ) : null}
            </Box>

            {test.prereqs.map((prereq, index) => (
              <Box key={index} className="space-y-1">
                <Box className="text-sm font-bold">
                  {t('Prerequisite')}: {prereq.description}
                </Box>
                <CommandBlock title="Check" text={prereq.check} />
                <CommandBlock title="Install" text={prereq.get} />
              </Box>
            ))}
            <CommandBlock title={`Command (${test.executor}${test.elevationRequired ? ', admin / root' : ''})`} text={test.command} />
            <CommandBlock title="Cleanup" text={test.cleanupCommand} />

            {test.matchedAlerts.length ? (
              <Box>
                <Box className="text-xs font-bold uppercase" sx={{ color: 'text.secondary' }}>
                  {t('Matching SecOps alerts')}
                </Box>
                {test.matchedAlerts.map((alert) => (
                  <Box key={alert.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <Chip size="small" color={alert.kind === 'rule' ? 'success' : 'secondary'} label={alert.kind === 'rule' ? t('expected rule') : t('technique')} />
                    <span className="font-bold">{alert.title}</span>
                    <span>{fmtDate(alert.time)}</span>
                    {alert.severity ? <span>{alert.severity}</span> : null}
                    {alert.hostConfirmed ? <Chip size="small" variant="outlined" label={t('host matched')} /> : null}
                  </Box>
                ))}
              </Box>
            ) : null}
            {test.notes ? (
              <Box className="text-sm">
                <b>{t('Notes')}:</b> {test.notes}
              </Box>
            ) : null}
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              Atomic Red Team · {test.atomicGuid}
            </Box>

            {canManage ? (
              <Box className="flex flex-wrap gap-2">
                {test.status !== 'executed' ? (
                  <Button
                    variant="contained"
                    color="secondary"
                    startIcon={<RunIcon />}
                    disabled={isAction}
                    onClick={(): Promise<boolean> => patch({ action: 'execute', testId: test.id })}
                  >
                    {t('Mark executed now')}
                  </Button>
                ) : null}
                <Button
                  startIcon={<ExecutedIcon />}
                  disabled={isAction}
                  onClick={(): void => {
                    setExecutedAt(toLocalInput(test.executedAt ? new Date(test.executedAt) : new Date()));
                    setExecuteFor(test);
                  }}
                >
                  {test.status === 'executed' ? t('Change run time') : t('Executed at...')}
                </Button>
                {test.status === 'pending' ? (
                  <Button startIcon={<SkipIcon />} disabled={isAction} onClick={(): Promise<boolean> => patch({ action: 'skip', testId: test.id })}>
                    {t('Skip')}
                  </Button>
                ) : (
                  <Button startIcon={<ResetIcon />} disabled={isAction} onClick={(): Promise<boolean> => patch({ action: 'unexecute', testId: test.id })}>
                    {t('Reset')}
                  </Button>
                )}
                {test.resultSource === 'manual' ? (
                  <Button disabled={isAction} onClick={(): Promise<boolean> => patch({ action: 'clear-override', testId: test.id })}>
                    {t('Remove manual result')}
                  </Button>
                ) : (
                  <Button
                    startIcon={<OverrideIcon />}
                    disabled={isAction}
                    onClick={(): void => {
                      setOverride({ result: 'validated', notes: '' });
                      setOverrideFor(test);
                    }}
                  >
                    {t('Set result by hand')}
                  </Button>
                )}
                {canDraft && (test.result === 'missed' || test.result === 'gap') ? (
                  <Button
                    color="warning"
                    startIcon={<DraftIcon />}
                    onClick={(): void =>
                      setDraftPreset({
                        name: `${test.techniqueName}`.slice(0, 150),
                        description: `Detection Validation run "${run.name}": Atomic test "${test.atomicName}" (${test.techniqueCode}) was ${test.result === 'gap' ? 'not covered by any rule' : 'not detected by the expected rules'}.\n\nCommand run on ${BAS_PLATFORM_LABEL[run.platform] ?? run.platform}:\n${test.command}`.slice(0, 5000),
                        techniques: [test.techniqueCode],
                        customerId: run.customerId,
                        source: 'coverage'
                      })
                    }
                  >
                    {test.result === 'gap' ? t('Draft a rule') : t('Draft a better rule')}
                  </Button>
                ) : null}
              </Box>
            ) : null}
          </AccordionDetails>
        </Accordion>
      ))}

      <Dialog open={!!executeFor} onClose={(): void => setExecuteFor(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{t('When did you run it?')}</DialogTitle>
        <DialogContent>
          <TextField
            className="mt-2"
            fullWidth
            size="small"
            type="datetime-local"
            label={t('Run time (your local time)')}
            value={executedAt}
            onChange={(event): void => setExecutedAt(event.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={(): void => setExecuteFor(null)}>{t('Cancel')}</Button>
          <Button
            variant="contained"
            color="secondary"
            disabled={!executedAt}
            onClick={async (): Promise<void> => {
              const target = executeFor;
              setExecuteFor(null);
              if (target) await patch({ action: 'execute', testId: target.id, executedAt: new Date(executedAt).toISOString() });
            }}
          >
            {t('Save')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!overrideFor} onClose={(): void => setOverrideFor(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('Set result by hand')}</DialogTitle>
        <DialogContent className="space-y-3">
          <Box className="pt-2 text-sm" sx={{ color: 'text.secondary' }}>
            {t('Use this when SecOps is not connected or the automatic check got it wrong. Verify will not change a manual result.')}
          </Box>
          <TextField
            select
            fullWidth
            size="small"
            label={t('Result')}
            value={override.result}
            onChange={(event): void => setOverride((o) => ({ ...o, result: event.target.value as BasResult }))}
          >
            {(['validated', 'detected_other', 'missed', 'gap'] as BasResult[]).map((result) => (
              <MenuItem key={result} value={result}>
                {t(BAS_RESULT_LABEL[result])}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            fullWidth
            multiline
            minRows={2}
            size="small"
            label={t('Why (required)')}
            value={override.notes}
            onChange={(event): void => setOverride((o) => ({ ...o, notes: event.target.value }))}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={(): void => setOverrideFor(null)}>{t('Cancel')}</Button>
          <Button
            variant="contained"
            color="secondary"
            disabled={override.notes.trim().length < 3}
            onClick={async (): Promise<void> => {
              const target = overrideFor;
              setOverrideFor(null);
              if (target) await patch({ action: 'override', testId: target.id, ...override });
            }}
          >
            {t('Save')}
          </Button>
        </DialogActions>
      </Dialog>

      <RuleDraftDialog open={!!draftPreset} preset={draftPreset} onClose={(): void => setDraftPreset(null)} />
      <CustomConfirmationDialog
        name={`run "${run.name}"`}
        isOpenDialog={confirmDelete}
        isLoading={false}
        handleClose={(): void => setConfirmDelete(false)}
        handleAction={async (): Promise<void> => {
          setConfirmDelete(false);
          const response = await act('delete', url, undefined, 'Deleting...');
          if (response.isSuccess) router.push('/demc/use-case/validation');
        }}
      />
    </Box>
  );
}
