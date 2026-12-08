'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomButtonFile from '@/components/custom/CustomButtonFile';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import CustomTextField from '@/components/custom/CustomTextField';
import useMDRAgentVersion from '@/hooks/useMDRAgentVersion';
import useMDRCustomer from '@/hooks/useMDRCustomer';
import useMDREndpoint from '@/hooks/useMDREndpoint';
import {
  IAgentVersion,
  IAgentVersionOsType,
  ICustomer,
  IEndpoint,
  IVersion
} from '@/interfaces/mdr';
import { convertDateTime } from '@/utils/datetime';
import {
  DeleteSweep as DeleteIcon,
  CloudDownload as DownloadIcon,
  BrowserUpdated as FetchIcon,
  NavigateNext as NavigateNextIcon,
  Save as SaveIcon,
  SwapHoriz as SwapIcon,
  CloudUpload as UploadIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Chip,
  MenuItem,
  SelectChangeEvent,
  Tooltip
} from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { ChangeEvent, ReactElement, useEffect, useMemo, useState } from 'react';

export default function MDREndpointPage(): ReactElement {
  const { customers, isLoading: isLoadingCustomer } = useMDRCustomer({
    isFetch: true
  });

  const sortedCustomers = useMemo(
    (): ICustomer[] =>
      [...(customers ?? [])].sort(
        (customerA: ICustomer, customerB: ICustomer): number =>
          (customerA.code ?? '').localeCompare(customerB.code ?? '')
      ),
    [customers]
  );

  const {
    agentVersions,
    isLoading: isLoadingAgentVersion,
    isValidating: isValidatingAgentVersion,
    isAction: isActionAgentVersion,
    handleSave
  } = useMDRAgentVersion();

  const [formAgentVersion, setFormAgentVersion] = useState<IAgentVersionOsType>(
    {
      windows: '',
      linux: '',
      macos: ''
    }
  );
  useEffect((): void => {
    if (agentVersions && agentVersions.length > 0) {
      setFormAgentVersion(
        Object.fromEntries(
          agentVersions.map((agentVersion: IAgentVersion): [string, string] => [
            agentVersion.osType ?? '',
            agentVersion.minVersion ?? ''
          ])
        ) as IAgentVersionOsType
      );
    }
  }, [agentVersions]);

  const handleChangeAgentVersion = (
    event: ChangeEvent<HTMLInputElement>
  ): void => {
    setFormAgentVersion((prevState: IAgentVersionOsType) => ({
      ...prevState,
      [event.target.name]: event.target.value
    }));
  };

  const handleSaveAgentVersion = async (): Promise<boolean> =>
    handleSave(
      Object.entries(formAgentVersion).map(
        ([osType, minVersion]: [string, string]): IAgentVersion => ({
          osType,
          minVersion
        })
      )
    );

  const [mode, setMode] = useState<string>('flagged');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const {
    endpoints = [],
    versions = [],
    isLoading,
    isValidating,
    isLoadingVersion,
    isAction,
    handleSync,
    handleDownload,
    handleUpload,
    handlePurge
  } = useMDREndpoint({
    mode: mode,
    customerId: selectedCustomerId || undefined,
    versionId: selectedVersionId || undefined
  });

  const selectedCustomer = sortedCustomers.find(
    (customer: ICustomer): boolean => customer.id === selectedCustomerId
  );
  const selectedVersion = (versions ?? []).find(
    (version: IVersion): boolean => version.id === selectedVersionId
  );

  useEffect((): void => {
    setSelectedVersionId('');
  }, [selectedCustomerId]);
  useEffect((): void => {
    if (versions && versions.length > 0 && !selectedVersionId) {
      setSelectedVersionId(versions[0].id!);
    }
  }, [versions, selectedVersionId]);

  const [isOpenSyncDialog, setIsOpenSyncDialog] = useState<boolean>(false);
  const handleSyncDialog = async (): Promise<void> => {
    const isAgentVersionSaved = await handleSaveAgentVersion();
    if (!isAgentVersionSaved) return;

    const { isSuccess, newVersionId } = await handleSync(selectedCustomerId);
    if (isSuccess) {
      setSelectedVersionId(newVersionId ?? '');
      setIsOpenSyncDialog(false);
    }
  };

  const [isOpenPurgeDialog, setIsOpenPurgeDialog] = useState<boolean>(false);
  const handlePurgeDialog = async (): Promise<void> => {
    const isSuccess = await handlePurge();
    if (isSuccess) setIsOpenPurgeDialog(false);
  };

  const handleClickDownload = async (): Promise<void> => {
    if (!selectedVersionId) return;
    await handleDownload(selectedVersionId);
  };

  const handleClickUpload = async (
    event: ChangeEvent<HTMLInputElement>
  ): Promise<void> => {
    const file = event.target.files?.[0];
    if (!file) return;
    await handleUpload(file);
    event.target.value = '';
  };

  const columns = useMemo<GridColDef<IEndpoint>[]>(
    () => [
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'string',
        field: 'uuid',
        headerName: 'UUID',
        minWidth: 280
      },
      {
        type: 'string',
        field: 'agentVersion',
        headerName: 'Agent Version',
        minWidth: 130
      },
      {
        type: 'string',
        field: 'computerName',
        headerName: 'Computer Name',
        minWidth: 180,
        hideable: false
      },
      {
        type: 'string',
        field: 'machineType',
        headerName: 'Machine Type',
        minWidth: 120
      },
      {
        type: 'string',
        field: 'osType',
        headerName: 'OS Type',
        minWidth: 100
      },
      {
        type: 'string',
        field: 'serialNumber',
        headerName: 'Serial Number',
        minWidth: 130
      },
      {
        type: 'string',
        field: 'lastLoggedInUserName',
        headerName: 'Last Logged In User Name',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'lastActiveDate',
        headerName: 'Last Active Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IEndpoint): string =>
          row.lastActiveDate ? convertDateTime(row.lastActiveDate!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IEndpoint, string>
        ): ReactElement | undefined => {
          if (!params.row.lastActiveDate) return;
          return <CustomTableDate date={params.row.lastActiveDate} />;
        }
      },
      {
        type: 'string',
        field: 'operationalState',
        headerName: 'Operational State',
        minWidth: 130
      },
      {
        type: 'string',
        field: 'isDecommissioned',
        headerName: 'Is Decommissioned',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'isUninstalled',
        headerName: 'Is Uninstalled',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'accountName',
        headerName: 'Account Name',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'siteName',
        headerName: 'Site Name',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'pendingActionStatus',
        headerName: 'Pending Action Status',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'status',
        headerName: 'Follow Up Status',
        minWidth: 130,
        renderCell: (
          params: GridRenderCellParams<IEndpoint, string>
        ): ReactElement | undefined => {
          if (!params.row.status) return;
          const statusParsed = params.row.status
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (char: string): string => char.toUpperCase());
          return (
            <Chip
              size="small"
              label={statusParsed}
              color={
                statusParsed === 'Completed'
                  ? 'success'
                  : statusParsed === 'On Progress'
                    ? 'warning'
                    : 'info'
              }
              variant="outlined"
            />
          );
        }
      },
      {
        type: 'string',
        field: 'flagConditions',
        headerName: 'Flag Conditions',
        minWidth: 220,
        valueGetter: (_value: never, row: IEndpoint): string =>
          row.flagConditions && row.flagConditions.length > 0
            ? row.flagConditions.join(', ')
            : 'No Issue',
        renderCell: (
          params: GridRenderCellParams<IEndpoint, string>
        ): ReactElement => {
          const flagConditions = params.row.flagConditions ?? [];
          return (
            <Box className="mb-1 flex flex-wrap">
              {flagConditions.length > 0 ? (
                flagConditions.map((flagCondition: string): ReactElement => (
                  <Box key={flagCondition} className="mt-1 mr-1">
                    <Chip
                      label={flagCondition}
                      size="small"
                      color="error"
                      variant="outlined"
                    />
                  </Box>
                ))
              ) : (
                <Box className="mt-1 mr-1">
                  <Chip
                    label="No Issue"
                    size="small"
                    color="success"
                    variant="outlined"
                  />
                </Box>
              )}
            </Box>
          );
        }
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IEndpoint): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IEndpoint, string>
        ): ReactElement | undefined => {
          if (!params.row.createdAt) return;
          return <CustomTableDate date={params.row.createdAt} />;
        }
      },
      {
        type: 'string',
        field: 'updatedAt',
        headerName: 'Last Updated Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IEndpoint): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IEndpoint, string>
        ): ReactElement | undefined => {
          if (!params.row.updatedAt) return;
          return <CustomTableDate date={params.row.updatedAt} />;
        }
      },
      {
        type: 'string',
        field: 'deletedAt',
        headerName: 'Status',
        minWidth: 120,
        valueGetter: (_value: never, row: IEndpoint): string =>
          row.deletedAt ? 'Archived' : 'Active',
        renderCell: (
          params: GridRenderCellParams<IEndpoint, string>
        ): ReactElement | undefined => {
          if (!params.row.deletedAt) return;
          return <CustomTableDate date={params.row.deletedAt} />;
        }
      }
    ],
    []
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>MDR</T></Box>
        <Box className="text-sm font-bold"><T>Endpoint</T></Box>
      </Breadcrumbs>
      <Box className="mt-4 flex items-start justify-between xl:space-y-0">
        <Box className="mr-4 flex w-full flex-col space-y-4 xl:flex-row xl:space-y-0 xl:space-x-6">
          <Box className="flex gap-2">
            {['Windows', 'Linux', 'macOS'].map(
              (osType: string): ReactElement => (
                <Box key={osType} className="w-[75px] xl:w-[150px]">
                  <CustomTextField
                    label={osType}
                    name={osType.toLowerCase()}
                    value={
                      formAgentVersion[
                        osType.toLowerCase() as keyof IAgentVersionOsType
                      ] ?? ''
                    }
                    size="small"
                    isReadOnly={
                      isLoadingAgentVersion || isValidatingAgentVersion
                    }
                    handleChange={handleChangeAgentVersion}
                  />
                </Box>
              )
            )}
            <Tooltip title="Save Agent Version">
              <span>
                <CustomButton
                  label=""
                  fullWidth={false}
                  color="secondary"
                  isLoading={isActionAgentVersion}
                  startIcon={<SaveIcon />}
                  handleAction={(): void => void handleSaveAgentVersion()}
                />
              </span>
            </Tooltip>
          </Box>
          <Box className="flex gap-2">
            <Tooltip title="Fetch Endpoint">
              <span>
                <CustomButton
                  label=""
                  fullWidth={false}
                  color="secondary"
                  variant="outlined"
                  isLoading={isAction}
                  isDisable={
                    (agentVersions ?? []).length !== 3 || !selectedCustomerId
                  }
                  startIcon={<FetchIcon />}
                  handleAction={(): void => setIsOpenSyncDialog(true)}
                />
              </span>
            </Tooltip>
            <Tooltip title="Generate Endpoint Report">
              <span>
                <CustomButton
                  label=""
                  fullWidth={false}
                  color="secondary"
                  variant="outlined"
                  isDisable={
                    !selectedCustomerId ||
                    !selectedVersionId ||
                    !endpoints ||
                    endpoints.length === 0
                  }
                  isLoading={isAction}
                  startIcon={<DownloadIcon />}
                  handleAction={handleClickDownload}
                />
              </span>
            </Tooltip>
            <Tooltip title="Update Endpoint Report">
              <span>
                <CustomButtonFile
                  label=""
                  fullWidth={false}
                  color="secondary"
                  variant="outlined"
                  isLoading={isAction}
                  isDisable={
                    !selectedCustomerId ||
                    !selectedVersionId ||
                    !endpoints ||
                    endpoints.length === 0
                  }
                  startIcon={<UploadIcon />}
                  handleAction={handleClickUpload}
                />
              </span>
            </Tooltip>
            <Tooltip title="Delete Old Versions and Endpoints (>1Y)">
              <span>
                <CustomButton
                  label=""
                  fullWidth={false}
                  color="error"
                  variant="outlined"
                  isLoading={isAction}
                  isDisable={!customers || customers.length === 0}
                  startIcon={<DeleteIcon />}
                  handleAction={(): void => setIsOpenPurgeDialog(true)}
                />
              </span>
            </Tooltip>
          </Box>
        </Box>
        <Box className="flex w-fit flex-col gap-2 space-y-2 xl:flex-row xl:space-y-0">
          <Box>
            <CustomSelect
              label="Customers"
              name="customers"
              value={selectedCustomerId}
              size="small"
              isLoading={isLoadingCustomer || sortedCustomers.length === 0}
              handleAction={(event: SelectChangeEvent): void =>
                setSelectedCustomerId(event.target.value)
              }
              width={150}
              items={[
                sortedCustomers.map((customer: ICustomer): ReactElement => (
                  <MenuItem key={customer.id} value={customer.id!}>
                    {customer.code}
                  </MenuItem>
                ))
              ]}
            />
          </Box>
          <Box>
            <CustomSelect
              label="Versions"
              name="versions"
              value={selectedVersionId}
              size="small"
              isSort={false}
              isLoading={
                isLoadingCustomer ||
                isLoadingVersion ||
                !selectedCustomerId ||
                versions!.length === 0
              }
              handleAction={(event: SelectChangeEvent): void =>
                setSelectedVersionId(event.target.value)
              }
              width={150}
              items={[
                versions!.map((version: IVersion) => (
                  <MenuItem key={version.id} value={version.id!}>
                    {version.versionName}
                  </MenuItem>
                ))
              ]}
            />
          </Box>
        </Box>
      </Box>
      {selectedVersion && (
        <Box className="mt-1 flex items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
          <Box className="font-semibold">
            {new Date(selectedVersion.periodDate!).toLocaleDateString('en-US', {
              month: 'long',
              year: 'numeric'
            })}
          </Box>
          <Box className="text-gray-400">·</Box>
          <Box className="flex flex-row">
            <Box className="mr-1 font-semibold">
              {selectedVersion.totalFetched?.toLocaleString()}
            </Box>
            <Box className="text-gray-400">fetched</Box>
          </Box>
          <Box className="text-gray-400">·</Box>
          <Box className="flex flex-row">
            <Box className="mr-1 font-semibold">
              {(selectedVersion.totalFlagged ?? 0).toLocaleString()}{' '}
            </Box>
            <Box className="text-gray-400">flagged</Box>
          </Box>
        </Box>
      )}
      <CustomTable<IEndpoint>
        columns={columns}
        data={endpoints!}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false,
          machineType: false,
          serialNumber: false,
          lastLoggedInUserName: false,
          lastActiveDate: false,
          operationalState: false,
          isDecommissioned: false,
          isUninstalled: false,
          siteName: false,
          pendingActionStatus: false
        }}
      />
      <Box className="flex justify-end">
        <CustomButton
          label={
            mode === 'flagged' ? 'View All Endpoint' : 'View Flagged Endpoint'
          }
          fullWidth={false}
          color="inherit"
          variant="outlined"
          size="small"
          isDisable={isLoading || isValidating}
          startIcon={<SwapIcon />}
          handleAction={(): void =>
            setMode((previousMode: string): 'flagged' | 'all' =>
              previousMode === 'flagged' ? 'all' : 'flagged'
            )
          }
        />
      </Box>
      <CustomConfirmationDialog
        name={`Save Agent Versions and Sync ${selectedCustomer?.code} Endpoints`}
        isOpenDialog={isOpenSyncDialog}
        isLoading={isAction}
        handleClose={(): void => setIsOpenSyncDialog(false)}
        handleAction={handleSyncDialog}
      />
      <CustomConfirmationDialog
        name="Delete Old Versions and Endpoints (>1Y)"
        isOpenDialog={isOpenPurgeDialog}
        isLoading={isAction}
        handleClose={(): void => setIsOpenPurgeDialog(false)}
        handleAction={handlePurgeDialog}
      />
    </Box>
  );
}
