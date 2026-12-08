'use client';

import { labelCase } from '@/utils/label-case';
import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomTable from '@/components/custom/CustomTable';
import { fmtDate, FilterBar, FilterSelect, JobStatusChip, SearchField, TiLink } from '@/components/threat-intel/TiShared';
import RuleDraftDialog from '@/components/use-case/RuleDraftDialog';
import useSession from '@/contexts/ContextSession';
import { DRAFT_STATUS_COLOR, DRAFT_STATUS_LABEL, IRuleDraft } from '@/hooks/useRuleDraft';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { Add as AddIcon, DeleteOutlined as DeleteIcon, NavigateNext as NavigateNextIcon, Sync as SyncIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Button, Chip, IconButton, Tooltip } from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { ReactElement, useMemo, useState } from 'react';

export default function RuleDraftsPage(): ReactElement {
  const { t } = useI18n();
  const { hasPermission } = useSession();
  const canManage = hasPermission('rule-draft.manage');
  const { data, isLoading, mutate } = useTiData<IRuleDraft[]>('/api/use-case/draft', (latest) =>
    latest?.some((d) => d.aiStatus === 'running') ? 4000 : 0
  );
  const { run } = useTiAction();
  const [toDelete, setToDelete] = useState<IRuleDraft | null>(null);
  const [syncing, setSyncing] = useState(false);
  // Drafts whose rule was archived or removed in Use Case > Detection.
  const stale = (data ?? []).filter((d) => d.library === 'archived' || d.library === 'missing');

  const syncDraft = async (draft: IRuleDraft): Promise<void> => {
    await run('patch', `/api/use-case/draft/${draft.id}`, { action: 'sync' }, 'Syncing...');
    await mutate();
  };
  const syncAll = async (): Promise<void> => {
    setSyncing(true);
    for (const draft of stale) await run('patch', `/api/use-case/draft/${draft.id}`, { action: 'sync' }, 'Syncing...', { silent: true });
    setSyncing(false);
    await mutate();
  };
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [tool, setTool] = useState('');

  const tools = useMemo(() => [...new Set((data ?? []).map((d) => d.toolName))].sort(), [data]);
  const rows = (data ?? []).filter(
    (d) =>
      (!status || (status === 'stale' ? d.library === 'archived' || d.library === 'missing' : d.status === status)) &&
      (!tool || d.toolName === tool) &&
      (!search ||
        [d.name, d.description, ...d.techniques, d.threatModelName ?? '', d.customerName ?? '']
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()))
  );

  const columns: GridColDef<IRuleDraft>[] = [
    {
      field: 'name',
      headerName: 'Rule',
      flex: 2,
      minWidth: 280,
      renderCell: (params: GridRenderCellParams<IRuleDraft>) => (
        <Box className="py-2">
          <Box className="font-bold">
            <TiLink href={`/demc/use-case/draft/${params.row.id}`}>{params.row.name}</TiLink>
          </Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {params.row.toolName}
            {params.row.threatModelName ? ` · from threat profile ${params.row.threatModelName}` : ''}
            {params.row.customerName ? ` · ${params.row.customerName}` : ''}
          </Box>
        </Box>
      )
    },
    {
      field: 'techniques',
      headerName: 'Techniques',
      flex: 1,
      minWidth: 140,
      valueGetter: (_v, row) => row.techniques.join(', '),
      renderCell: (params: GridRenderCellParams<IRuleDraft>) => (
        <Box className="font-mono text-xs">{params.row.techniques.join(', ') || '-'}</Box>
      )
    },
    { field: 'severity', headerName: 'Severity', width: 100, valueFormatter: (v: string | null) => labelCase(v) },
    {
      field: 'aiStatus',
      headerName: 'AI',
      width: 110,
      renderCell: (params: GridRenderCellParams<IRuleDraft>) =>
        params.row.aiStatus === 'none' ? <Box>-</Box> : <JobStatusChip status={params.row.aiStatus} error={params.row.aiError} />
    },
    {
      field: 'verify',
      headerName: 'Syntax',
      width: 120,
      valueGetter: (_v, row) => (row.verify ? (row.verify.isValid ? 'valid' : 'invalid') : ''),
      renderCell: (params: GridRenderCellParams<IRuleDraft>) =>
        params.row.verify ? (
          <Tooltip title={params.row.verify.diagnostics.join('\n') || `Checked in ${params.row.verify.customerName}`}>
            <Chip
              size="small"
              variant="outlined"
              color={params.row.verify.isValid ? 'success' : 'error'}
              label={params.row.verify.isValid ? 'Compiles' : 'Errors'}
            />
          </Tooltip>
        ) : (
          <Box sx={{ color: 'text.secondary' }}>-</Box>
        )
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 170,
      renderCell: (params: GridRenderCellParams<IRuleDraft>) =>
        params.row.library === 'archived' || params.row.library === 'missing' ? (
          <Tooltip
            title={t(
              params.row.library === 'archived'
                ? 'The rule was archived in Use Case > Detection. Sync puts the draft back to Approved.'
                : 'The rule no longer exists in Use Case > Detection. Sync puts the draft back to Approved.'
            )}
          >
            <Chip
              size="small"
              color="warning"
              variant="outlined"
              label={t(params.row.library === 'archived' ? 'Archived in Detection' : 'Not in Detection')}
            />
          </Tooltip>
        ) : (
          <Chip size="small" color={DRAFT_STATUS_COLOR[params.row.status]} label={DRAFT_STATUS_LABEL[params.row.status]} />
        )
    },
    {
      field: 'updatedAt',
      headerName: 'Updated',
      width: 150,
      renderCell: (params: GridRenderCellParams<IRuleDraft>) => <Box className="text-sm">{fmtDate(params.row.updatedAt)}</Box>
    },
    ...(canManage
      ? [
          {
            field: 'actions',
            headerName: 'Actions',
            width: 110,
            sortable: false,
            filterable: false,
            renderCell: (params: GridRenderCellParams<IRuleDraft>) => (
              <Box className="flex items-center gap-0.5">
                {params.row.library === 'archived' || params.row.library === 'missing' ? (
                  <Tooltip title={t('Sync: unlink the archived rule and put the draft back to Approved')}>
                    <IconButton size="small" color="warning" onClick={(): Promise<void> => syncDraft(params.row)}>
                      <SyncIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                ) : null}
                <Tooltip title={t('Delete draft')}>
                  <span>
                    <IconButton
                      size="small"
                      color="error"
                      disabled={params.row.aiStatus === 'running'}
                      onClick={(): void => setToDelete(params.row)}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
            )
          } as GridColDef<IRuleDraft>
        ]
      : [])
  ];

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Use Case</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>Rule Drafts</T>
        </Box>
      </Breadcrumbs>
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t('Detection rules drafted with AI, from rules suggested by Threat Modelling or Coverage, or typed here. Review and check a draft, then add it to the library (Use Case > Detection) to deploy it the usual way.')}
      </Box>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Rule, technique, client" />
        <FilterSelect
          label="Status"
          value={status}
          onChange={setStatus}
          width={140}
          options={[
            ...Object.entries(DRAFT_STATUS_LABEL).map(([value, label]) => ({ value, label })),
            { value: 'stale', label: 'Archived in Detection' }
          ]}
        />
        <FilterSelect label="Platform" value={tool} onChange={setTool} width={170} options={tools.map((v) => ({ value: v, label: v }))} />
        <Box className="flex-1" />
        {canManage ? (
          <CustomButton label="New draft" fullWidth={false} startIcon={<AddIcon />} handleAction={(): void => setOpen(true)} />
        ) : null}
      </FilterBar>
      {stale.length && canManage ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" startIcon={<SyncIcon />} loading={syncing} loadingPosition="start" onClick={syncAll}>
              {t('Sync {count}', { count: stale.length })}
            </Button>
          }
        >
          {t('{count} draft(s) point to a rule that was archived or removed in Use Case > Detection.', { count: stale.length })}
        </Alert>
      ) : null}
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
      <RuleDraftDialog open={open} preset={null} onClose={(): void => setOpen(false)} />
      <CustomConfirmationDialog
        name={`draft "${toDelete?.name ?? ''}"`}
        isOpenDialog={!!toDelete}
        isLoading={false}
        handleClose={(): void => setToDelete(null)}
        handleAction={async (): Promise<void> => {
          const target = toDelete;
          setToDelete(null);
          if (!target) return;
          await run('delete', `/api/use-case/draft/${target.id}`, undefined, 'Deleting...');
          await mutate();
        }}
      />
    </Box>
  );
}
