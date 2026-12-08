'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import useSession from '@/contexts/ContextSession';
import DSTechniqueTab from '@/demc/manage/log-type/_components/DSTechniqueTab';
import LogTypeMappingTab from '@/demc/manage/log-type/_components/LogTypeMappingTab';
import SyncChangelogDialog from '@/demc/manage/log-type/_components/SyncChangelogDialog';
import TechniqueSyncChangelogDialog from '@/demc/manage/log-type/_components/TechniqueSyncChangelogDialog';
import UnmappedLogTypesTab from '@/demc/manage/log-type/_components/UnmappedLogTypesTab';
import useLogType from '@/hooks/useLogType';
import { IDataQualitySyncAPI } from '@/interfaces/core/api';
import {
  NavigateNext as NavigateNextIcon,
  Sync as SyncIcon
} from '@mui/icons-material';
import { Box, Breadcrumbs } from '@mui/material';
import { ReactElement, useState } from 'react';

export default function ManageLogTypePage(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('log-type.manage');

  const {
    dataSources = [],
    unmappedLogTypes = [],
    isLoading,
    isValidating,
    isLoadingUnmapped,
    isValidatingUnmapped,
    isAction,
    handleSyncDataQuality
  } = useLogType();

  const [activeTab, setActiveTab] = useState<number>(0);
  const [isOpenSyncDQDialog, setIsOpenSyncDQDialog] = useState<boolean>(false);
  const [syncChangelog, setSyncChangelog] = useState<{
    open: boolean;
    data: NonNullable<IDataQualitySyncAPI['data']> | null;
  }>({ open: false, data: null });
  const [techChangelog, setTechChangelog] = useState<{
    open: boolean;
    data: NonNullable<IDataQualitySyncAPI['data']>['techniques'] | null;
  }>({ open: false, data: null });

  const handleSyncDQDialog = async (): Promise<void> => {
    const { isSuccess, data } = await handleSyncDataQuality();
    if (isSuccess && data) {
      setIsOpenSyncDQDialog(false);
      setSyncChangelog({ open: true, data });
      setTechChangelog({ open: false, data: data.techniques });
    }
  };

  const handleCloseSyncDQ = (): void => {
    if (!isAction) setIsOpenSyncDQDialog(false);
  };

  const tabNames = [
    'Log Type Mapping',
    `Unmapped Log Types (${unmappedLogTypes.length})`,
    'Data Source to Technique'
  ];

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box className="text-sm font-bold"><T>Log Type</T></Box>
      </Breadcrumbs>

      {canManage && (
        <Box className="flex justify-end">
          <CustomButton
            label="Sync Data Quality"
            fullWidth={false}
            isLoading={isAction}
            isDisable={isLoading || isValidating}
            startIcon={<SyncIcon />}
            handleAction={(): void => setIsOpenSyncDQDialog(true)}
          />
        </Box>
      )}

      <Box className="flex flex-row border-b" sx={{ borderColor: 'divider' }}>
        {tabNames.map((tabName: string, index: number): ReactElement => (
          <Box
            key={tabName}
            onClick={(): void => setActiveTab(index)}
            className="cursor-pointer px-3 py-2 text-center text-sm sm:w-auto"
            sx={{
              color: 'text.primary',
              fontWeight: activeTab === index ? 600 : 0,
              borderBottom: activeTab === index ? 2 : 0,
              borderColor: activeTab === index ? 'primary.main' : 'transparent'
            }}
          >
            {tabName}
          </Box>
        ))}
      </Box>

      {activeTab === 0 && (
        <LogTypeMappingTab
          dataSources={dataSources}
          isLoading={isLoading || isValidating}
          canManage={canManage}
        />
      )}

      {activeTab === 1 && (
        <UnmappedLogTypesTab
          unmappedLogTypes={unmappedLogTypes}
          isLoading={isLoadingUnmapped || isValidatingUnmapped}
          canManage={canManage}
        />
      )}

      {activeTab === 2 && (
        <DSTechniqueTab
          dataSources={dataSources}
          isLoading={isLoading || isValidating}
          canManage={canManage}
        />
      )}

      <CustomConfirmationDialog
        name="Sync Data Quality Sources"
        isOpenDialog={isOpenSyncDQDialog}
        isLoading={isLoading || isValidating || isAction}
        handleClose={handleCloseSyncDQ}
        handleAction={handleSyncDQDialog}
      />

      <SyncChangelogDialog
        open={syncChangelog.open && !!syncChangelog.data}
        onClose={(): void => {
          setSyncChangelog({ open: false, data: null });
          if (techChangelog.data)
            setTechChangelog({ open: true, data: techChangelog.data });
        }}
        data={syncChangelog.data}
      />

      <TechniqueSyncChangelogDialog
        open={techChangelog.open && !!techChangelog.data}
        onClose={(): void => setTechChangelog({ open: false, data: null })}
        data={techChangelog.data}
      />
    </Box>
  );
}
