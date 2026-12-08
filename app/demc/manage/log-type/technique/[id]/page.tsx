'use client';

import { T } from '@/i18n';
import CustomDualSelect, {
  DualSelectItem
} from '@/components/custom/CustomDualSelect';
import useLogType from '@/hooks/useLogType';
import useTechnique from '@/hooks/useTechnique';
import {
  IDataSource,
  IDataSourceTechnique,
  ITechnique
} from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Box, Breadcrumbs, Paper, Typography } from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ReactElement, useMemo } from 'react';

export default function TransferTechniquePage(): ReactElement {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const {
    dataSources = [],
    isLoading,
    isAction,
    handleUpdateTechnique,
    setDataSources
  } = useLogType();
  const { techniques: allTechniques = [], isLoading: isLoadingTech } =
    useTechnique();

  const currentDataSource = useMemo(
    (): IDataSource | undefined =>
      dataSources.find(
        (dataSource: IDataSource): boolean => dataSource.id === id
      ),
    [dataSources, id]
  );

  const items = useMemo(
    (): DualSelectItem[] =>
      (allTechniques as ITechnique[]).map(
        (technique: ITechnique): DualSelectItem => ({
          id: technique.id!,
          code: technique.code ?? '',
          name: technique.name ?? ''
        })
      ),
    [allTechniques]
  );

  const initialSelectedIds = useMemo((): string[] => {
    if (!currentDataSource) return [];
    return (currentDataSource.dataSourceTechniques ?? [])
      .filter(
        (mapping: IDataSourceTechnique): boolean =>
          mapping.isEdit === true && !mapping.deletedAt
      )
      .map(
        (mapping: IDataSourceTechnique): string => mapping.technique?.id ?? ''
      )
      .filter((techniqueId: string): boolean => techniqueId.length > 0);
  }, [currentDataSource]);

  const handleBack = (): void => router.push('/demc/manage/log-type');

  const handleSave = async (ids: string[]): Promise<void> => {
    const success = await handleUpdateTechnique(id, ids);
    if (success) {
      await setDataSources();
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
        <Box className="text-sm font-bold"><T>Edit Techniques</T></Box>
      </Breadcrumbs>

      <Paper className="space-y-3 p-4">
        <Box>
          <Typography variant="h6">
            Edit Techniques for &quot;{currentDataSource?.name ?? '...'}&quot;
          </Typography>
        </Box>

        <CustomDualSelect<DualSelectItem>
          allItems={items}
          initialSelectedIds={initialSelectedIds}
          isLoading={isLoading || isLoadingTech}
          isSaving={isAction}
          pageSize={100}
          availableLabel="Available Techniques"
          selectedLabel="Selected Techniques"
          searchAvailablePlaceholder="Search techniques..."
          searchSelectedPlaceholder="Search selected..."
          onCancel={handleBack}
          onSave={handleSave}
        />
      </Paper>
    </Box>
  );
}
