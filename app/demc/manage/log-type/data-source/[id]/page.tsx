'use client';

import { T } from '@/i18n';
import CustomDualSelect, {
  DualSelectItem
} from '@/components/custom/CustomDualSelect';
import useLogType from '@/hooks/useLogType';
import { IDataSource, IDataSourceLogType } from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Box, Breadcrumbs, Paper, Typography } from '@mui/material';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useMemo } from 'react';

function TransferDataSourcePageContent(): ReactElement {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const id = params?.id ?? '';
  const mode = (searchParams?.get('mode') as 'edit' | 'add') ?? 'edit';

  const {
    dataSources = [],
    isLoading,
    isAction,
    handleAddMapping,
    handleUpdateMapping,
    setDataSources,
    setUnmappedLogTypes
  } = useLogType();

  const logType = useMemo((): string => {
    if (mode === 'add') {
      return decodeURIComponent(searchParams?.get('logType') ?? '');
    }
    for (const dataSource of dataSources) {
      const match = (dataSource.dataSourceLogTypes ?? []).find(
        (mapping: IDataSourceLogType): boolean => mapping.id === id
      );
      if (match) return match.logType ?? '';
    }
    return '';
  }, [dataSources, id, mode, searchParams]);

  const items = useMemo(
    (): DualSelectItem[] =>
      dataSources.map((dataSource: IDataSource): DualSelectItem => ({
        id: dataSource.id!,
        code: dataSource.code ?? '',
        name: dataSource.name ?? ''
      })),
    [dataSources]
  );

  const initialSelectedIds = useMemo((): string[] => {
    if (mode !== 'edit' || !logType) return [];
    return dataSources
      .filter((dataSource: IDataSource): boolean =>
        (dataSource.dataSourceLogTypes ?? []).some(
          (mapping: IDataSourceLogType): boolean =>
            mapping.logType === logType &&
            mapping.isEdit === true &&
            !mapping.deletedAt
        )
      )
      .map((dataSource: IDataSource): string => dataSource.id!);
  }, [dataSources, logType, mode]);

  const handleBack = (): void => router.push('/demc/manage/log-type');

  const handleSave = async (ids: string[]): Promise<void> => {
    if (!logType) return;
    const success =
      mode === 'add'
        ? await handleAddMapping(ids, logType)
        : await handleUpdateMapping(logType, ids);

    if (success) {
      await setDataSources();
      await setUnmappedLogTypes();
      router.push('/demc/manage/log-type');
    }
  };

  return (
    <Box className="space-y-4">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box
          className="cursor-pointer text-sm hover:underline"
          onClick={handleBack}
        >
          Log Type
        </Box>
        <Box className="text-sm font-bold">
          {mode === 'add' ? 'Map Data Sources' : 'Change Data Sources'}
        </Box>
      </Breadcrumbs>

      <Paper className="space-y-3 p-4">
        <Box>
          <Typography variant="h6">
            {mode === 'add' ? 'Map' : 'Change'} Data Sources for &quot;
            {logType || '...'}&quot;
          </Typography>
        </Box>

        <CustomDualSelect<DualSelectItem>
          allItems={items}
          initialSelectedIds={initialSelectedIds}
          isLoading={isLoading}
          isSaving={isAction}
          availableLabel="Available Data Sources"
          selectedLabel="Selected Data Sources"
          searchAvailablePlaceholder="Search data sources..."
          searchSelectedPlaceholder="Search selected..."
          onCancel={handleBack}
          onSave={handleSave}
        />
      </Paper>
    </Box>
  );
}

export default function TransferDataSourcePage(): ReactElement {
  return (
    <Suspense fallback={null}>
      <TransferDataSourcePageContent />
    </Suspense>
  );
}
