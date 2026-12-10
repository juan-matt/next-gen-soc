'use client';

import CustomButton from '@/components/custom/CustomButton';
import { fmtDate } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { CloudDownload as ImportIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip
} from '@mui/material';
import { ReactElement, useState } from 'react';

interface ISchedule {
  enabled: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
  pending: number;
  writesAllowed: boolean;
}

interface IPreviewItem {
  resourceName: string;
  ruleName: string;
  description: string | null;
  severity: string;
  severityFromMeta: boolean;
  techniques: string[];
  unknownTechniques: string[];
  categories: string[];
  classification: string | null;
  existingUseCaseId: string | null;
  existingUseCaseName: string | null;
}

interface IPreview {
  items: IPreviewItem[];
  remoteCount: number;
  linkedCount: number;
}

const SEVERITY_COLOR: Record<string, 'error' | 'warning' | 'info' | 'default'> = {
  critical: 'error',
  high: 'warning',
  medium: 'info',
  low: 'default'
};

// Google SecOps Sync page: the weekly deployment switch and the import of the
// rules that run in a client's SecOps. Both are read-only towards SecOps
// unless deployments are explicitly allowed on the server.
export default function SecopsSyncPanel(props: {
  customerId: string;
  customerName: string;
  onImported: () => void;
}): ReactElement {
  const { t } = useI18n();
  const { hasPermission } = useSession();
  const canManage = hasPermission('detection.manage');
  const { run, isAction } = useTiAction();
  const { data: schedule, mutate } = useTiData<ISchedule>('/api/use-case/sync/deploy-schedule');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<IPreview | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');

  const toggleSchedule = async (enabled: boolean): Promise<void> => {
    await run('put', '/api/use-case/sync/deploy-schedule', { enabled }, 'Saving...');
    await mutate();
  };

  const openImport = async (): Promise<void> => {
    setOpen(true);
    setLoading(true);
    setPreview(null);
    setSearch('');
    const response = await run<IPreview>(
      'post',
      '/api/use-case/sync/chronicle-import',
      { customerId: props.customerId, dryRun: true },
      'Reading rules from Google SecOps...',
      { silent: true }
    );
    setLoading(false);
    setMessage(response.message ?? null);
    if (response.isSuccess && response.data) {
      setPreview(response.data);
      setSelected(new Set(response.data.items.map((item) => item.resourceName)));
    }
  };

  const doImport = async (): Promise<void> => {
    const response = await run(
      'post',
      '/api/use-case/sync/chronicle-import',
      { customerId: props.customerId, dryRun: false, resourceNames: [...selected] },
      'Importing rules...'
    );
    if (response.isSuccess) {
      setOpen(false);
      props.onImported();
    }
  };

  const items = (preview?.items ?? []).filter(
    (item) =>
      !search ||
      [item.ruleName, item.description ?? '', ...item.techniques, ...item.categories].join(' ').toLowerCase().includes(search.toLowerCase())
  );
  const allShownSelected = items.length > 0 && items.every((item) => selected.has(item.resourceName));

  return (
    <Paper variant="outlined" className="mb-4 space-y-3 p-4">
      <Box className="flex flex-wrap items-center gap-3">
        <Box className="min-w-0 flex-1">
          <FormControlLabel
            control={
              <Switch
                checked={schedule?.enabled ?? false}
                disabled={!canManage || !schedule || isAction}
                onChange={(event): Promise<void> => toggleSchedule(event.target.checked)}
              />
            }
            label={<Box className="font-bold">{t('Weekly deployment to Google SecOps (Thursday 00:00 WIB)')}</Box>}
          />
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {schedule?.enabled
              ? t('On: rules waiting for deployment (with an approved Jira ticket) are pushed every Thursday.')
              : t('Off: the weekly job skips. Nothing is deployed to SecOps automatically.')}
            {schedule ? ` ${t('{count} rule(s) waiting.', { count: schedule.pending })}` : ''}
            {schedule?.updatedAt ? ` ${t('Changed')} ${fmtDate(schedule.updatedAt)}${schedule.updatedByName ? ` · ${schedule.updatedByName}` : ''}.` : ''}
          </Box>
          {schedule && !schedule.writesAllowed ? (
            <Box className="mt-1 text-xs" sx={{ color: 'warning.main' }}>
              {t(
                'Google SecOps is read-only for AgenticSOC on this server, so deployments (weekly or manual) are blocked even when the switch is on.'
              )}
            </Box>
          ) : null}
        </Box>
        <Tooltip title={props.customerId ? '' : t('Choose the customer first.')}>
          <span>
            <CustomButton
              label="Import from SecOps"
              fullWidth={false}
              startIcon={<ImportIcon />}
              isDisable={!canManage || !props.customerId || isAction}
              handleAction={openImport}
            />
          </span>
        </Tooltip>
      </Box>

      <Dialog open={open} onClose={(): void => setOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle>
          {t('Import rules from Google SecOps')} · {props.customerName}
        </DialogTitle>
        <DialogContent dividers className="space-y-3">
          <Alert severity="info">
            {t(
              'Read-only: AgenticSOC lists the rules and reads their live / alerting state. Nothing is changed in Google SecOps. Imported rules are linked to the SecOps rule and are never queued for deployment.'
            )}
          </Alert>
          {loading ? (
            <Box className="flex justify-center p-6">
              <CircularProgress size={28} />
            </Box>
          ) : !preview ? (
            <Alert severity="error">{message ?? t('Could not read the rules.')}</Alert>
          ) : (
            <>
              <Box className="text-sm">{message}</Box>
              {preview.items.length ? (
                <>
                  <TextField size="small" label={t('Search')} value={search} onChange={(event): void => setSearch(event.target.value)} />
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell padding="checkbox">
                          <Checkbox
                            checked={allShownSelected}
                            indeterminate={!allShownSelected && items.some((item) => selected.has(item.resourceName))}
                            onChange={(event): void =>
                              setSelected((current) => {
                                const next = new Set(current);
                                for (const item of items) {
                                  if (event.target.checked) next.add(item.resourceName);
                                  else next.delete(item.resourceName);
                                }
                                return next;
                              })
                            }
                          />
                        </TableCell>
                        <TableCell>{t('Rule')}</TableCell>
                        <TableCell>{t('Severity')}</TableCell>
                        <TableCell>{t('Techniques')}</TableCell>
                        <TableCell>{t('Category')}</TableCell>
                        <TableCell>{t('Becomes')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {items.map((item) => (
                        <TableRow key={item.resourceName} hover>
                          <TableCell padding="checkbox">
                            <Checkbox
                              checked={selected.has(item.resourceName)}
                              onChange={(event): void =>
                                setSelected((current) => {
                                  const next = new Set(current);
                                  if (event.target.checked) next.add(item.resourceName);
                                  else next.delete(item.resourceName);
                                  return next;
                                })
                              }
                            />
                          </TableCell>
                          <TableCell>
                            <Box className="font-bold">{item.ruleName}</Box>
                            {item.description ? (
                              <Box className="line-clamp-2 text-xs" sx={{ color: 'text.secondary' }}>
                                {item.description}
                              </Box>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Tooltip title={item.severityFromMeta ? '' : t('No severity in the rule: medium is used.')}>
                              <Chip
                                size="small"
                                variant={item.severityFromMeta ? 'filled' : 'outlined'}
                                color={SEVERITY_COLOR[item.severity] ?? 'default'}
                                label={item.severity}
                              />
                            </Tooltip>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {item.techniques.join(', ') || '-'}
                            {item.unknownTechniques.length ? (
                              <Tooltip title={t('Not in the ATT&CK list of AgenticSOC, left out: {codes}', { codes: item.unknownTechniques.join(', ') })}>
                                <Chip size="small" color="warning" variant="outlined" label={`+${item.unknownTechniques.length}?`} className="ml-1" />
                              </Tooltip>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-xs">{item.categories.join(', ') || '-'}</TableCell>
                          <TableCell className="text-xs">
                            {item.existingUseCaseName ? `${t('Added to')} "${item.existingUseCaseName}"` : t('New use case')}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              ) : (
                <Alert severity="success">{t('Every rule in Google SecOps is already in AgenticSOC.')}</Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={(): void => setOpen(false)}>{t('Cancel')}</Button>
          <Button variant="contained" color="secondary" disabled={!selected.size || loading || isAction || !preview?.items.length} onClick={doImport}>
            {t('Import {count} rule(s)', { count: selected.size })}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
