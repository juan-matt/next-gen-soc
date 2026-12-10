'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import { fmtDate, FilterBar, FilterSelect, SearchField, TiLink } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { BAS_PLATFORM_LABEL, BAS_RUN_STATUS_LABEL, IBasRunRow } from '@/hooks/useDetectionValidation';
import { useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { Add as AddIcon, NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Chip, LinearProgress, Tooltip } from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ReactElement, useMemo, useState } from 'react';

export default function DetectionValidationPage(): ReactElement {
  const { t } = useI18n();
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('detection-validation.manage');
  const { data, isLoading } = useTiData<IBasRunRow[]>('/api/detection-validation');
  const [search, setSearch] = useState('');
  const [client, setClient] = useState('');
  const [status, setStatus] = useState('');

  const clients = useMemo(() => [...new Set((data ?? []).map((run) => run.customerName))].sort(), [data]);
  const rows = (data ?? []).filter(
    (run) =>
      (!client || run.customerName === client) &&
      (!status || run.status === status) &&
      (!search || [run.name, run.hostName ?? '', run.customerName].join(' ').toLowerCase().includes(search.toLowerCase()))
  );

  const columns: GridColDef<IBasRunRow>[] = [
    {
      field: 'name',
      headerName: 'Run',
      flex: 2,
      minWidth: 260,
      renderCell: (params: GridRenderCellParams<IBasRunRow>) => (
        <Box className="py-2">
          <Box className="font-bold">
            <TiLink href={`/demc/use-case/validation/${params.row.id}`}>{params.row.name}</TiLink>
          </Box>
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            {params.row.customerName} · {BAS_PLATFORM_LABEL[params.row.platform] ?? params.row.platform}
            {params.row.hostName ? ` · ${params.row.hostName}` : ''}
          </Box>
        </Box>
      )
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 120,
      renderCell: (params: GridRenderCellParams<IBasRunRow>) => (
        <Chip
          size="small"
          variant="outlined"
          color={params.row.status === 'completed' ? 'success' : params.row.status === 'in_progress' ? 'info' : 'default'}
          label={t(BAS_RUN_STATUS_LABEL[params.row.status] ?? params.row.status)}
        />
      )
    },
    {
      field: 'progress',
      headerName: 'Executed',
      width: 130,
      valueGetter: (_v, row) => row.summary.executed,
      renderCell: (params: GridRenderCellParams<IBasRunRow>) => (
        <Box className="w-full pt-3">
          <Box className="text-xs">
            {params.row.summary.executed} / {params.row.summary.total}
          </Box>
          <LinearProgress
            variant="determinate"
            value={params.row.summary.total ? (params.row.summary.executed / params.row.summary.total) * 100 : 0}
          />
        </Box>
      )
    },
    {
      field: 'results',
      headerName: 'Results',
      flex: 1,
      minWidth: 260,
      sortable: false,
      renderCell: (params: GridRenderCellParams<IBasRunRow>) => {
        const s = params.row.summary;
        return (
          <Box className="flex flex-wrap items-center gap-1 py-2">
            {s.validated ? <Chip size="small" color="success" label={`${s.validated} ${t('Validated')}`} /> : null}
            {s.detectedOther ? <Chip size="small" color="secondary" label={`${s.detectedOther} ${t('Other rule')}`} /> : null}
            {s.missed ? <Chip size="small" color="error" label={`${s.missed} ${t('Missed')}`} /> : null}
            {s.gap ? <Chip size="small" color="warning" label={`${s.gap} ${t('Gap')}`} /> : null}
            {s.waiting ? <Chip size="small" color="info" variant="outlined" label={`${s.waiting} ${t('Waiting')}`} /> : null}
            {!s.validated && !s.detectedOther && !s.missed && !s.gap && !s.waiting ? <Box sx={{ color: 'text.secondary' }}>-</Box> : null}
          </Box>
        );
      }
    },
    {
      field: 'detectionRate',
      headerName: 'Detection rate',
      width: 120,
      valueGetter: (_v, row) => row.summary.detectionRate ?? -1,
      renderCell: (params: GridRenderCellParams<IBasRunRow>) => (
        <Tooltip title={t('Detected tests (any rule) out of scored tests')}>
          <Box className="font-bold">{params.row.summary.detectionRate === null ? '-' : `${params.row.summary.detectionRate}%`}</Box>
        </Tooltip>
      )
    },
    {
      field: 'createdAt',
      headerName: 'Created',
      width: 160,
      renderCell: (params: GridRenderCellParams<IBasRunRow>) => (
        <Box className="py-2 text-sm">
          <Box>{fmtDate(params.row.createdAt)}</Box>
          {params.row.createdByName ? (
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {params.row.createdByName}
            </Box>
          ) : null}
        </Box>
      )
    }
  ];

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Use Case</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>Detection Validation</T>
        </Box>
      </Breadcrumbs>
      <Box className="text-sm" sx={{ color: 'text.secondary' }}>
        {t(
          'Prove that the rules fire. Build a test plan from Atomic Red Team, run the commands by hand on an approved test host, then AgenticSOC reads the client\'s Google SecOps alerts (read-only) and marks each technique Validated, Missed or Gap.'
        )}
      </Box>
      <Alert severity="info">
        {t(
          'AgenticSOC never runs anything on a host. Run tests only on hosts you are authorized to test, preferably a lab machine, and tell the SOC team beforehand so the alerts are not escalated as real incidents.'
        )}
      </Alert>
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Run, host, client" />
        <FilterSelect label="Client" value={client} onChange={setClient} width={170} options={clients.map((v) => ({ value: v, label: v }))} />
        <FilterSelect
          label="Status"
          value={status}
          onChange={setStatus}
          width={150}
          options={Object.entries(BAS_RUN_STATUS_LABEL).map(([value, label]) => ({ value, label: t(label) }))}
        />
        <Box className="flex-1" />
        {canManage ? (
          <CustomButton
            label="New run"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={(): void => router.push('/demc/use-case/validation/new')}
          />
        ) : null}
      </FilterBar>
      <CustomTable columns={columns} data={rows} isLoading={isLoading} />
    </Box>
  );
}
