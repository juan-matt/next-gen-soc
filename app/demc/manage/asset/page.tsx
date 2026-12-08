'use client';

import { T, useI18n } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import useAsset from '@/hooks/useAsset';
import useCustomer from '@/hooks/useCustomer';
import { IAsset, ICustomer } from '@/interfaces/core';
import { convertDateTime } from '@/utils/datetime';
import {
  Add as AddIcon,
  Archive as ArchiveIcon,
  ContentCopy as DuplicateIcon,
  PersonalVideo as MonitoredIcon,
  NavigateNext as NavigateNextIcon,
  NotificationsPaused as SnoozeIcon,
  Unarchive as UnarchiveIcon,
  DesktopAccessDisabled as UnmonitoredIcon,
  NotificationsActive as UnsnoozeIcon,
  Edit as UpdateIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Chip,
  MenuItem,
  SelectChangeEvent,
  Tooltip
} from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ReactElement, useEffect, useMemo, useState } from 'react';

export default function ManageAssetPage(): ReactElement {
  const router = useRouter();
  const { t, locale } = useI18n();
  const { hasPermission } = useSession();
  const canManage = hasPermission('asset.manage');

  const { customers = [], isLoading: isLoadingCustomers } = useCustomer({
    isFetch: true
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('all');
  // /demc/manage/asset?customer=<id> (from Tenants) opens filtered on that client.
  useEffect((): void => {
    const customer = new URLSearchParams(window.location.search).get('customer');
    if (customer) setSelectedCustomerId(customer);
  }, []);
  const handleChangeCustomer = (event: SelectChangeEvent): void => {
    setSelectedCustomerId(event.target.value);
  };
  const [selectedLogType, setSelectedLogType] = useState<string>('all');
  const handleChangeLogType = (event: SelectChangeEvent): void => {
    setSelectedLogType(event.target.value);
  };

  const {
    assets = [],
    logTypes,
    isLoading,
    isValidating,
    handleToggleMonitored,
    handleToggleSnooze,
    handleDuplicate,
    handleToggleArchive
  } = useAsset({ fetchAll: true });

  const filteredAssets = useMemo(
    (): IAsset[] =>
      (assets ?? []).filter(
        (asset: IAsset): boolean =>
          !!asset.customer?.isMonitored &&
          (selectedCustomerId === 'all' ||
            asset.customer?.id === selectedCustomerId) &&
          (selectedLogType === 'all' || asset.logType === selectedLogType)
      ),
    [assets, selectedCustomerId, selectedLogType]
  );

  const columns = useMemo<GridColDef<IAsset>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (params: GridRowParams<IAsset>): ReactElement[] => {
                const id = params.row.id!;

                return [
                  ...(params.row.deletedAt != null
                    ? [
                        <GridActionsCellItem
                          showInMenu
                          key={1}
                          icon={<UnarchiveIcon />}
                          label="Unarchive"
                          onClick={(): Promise<boolean> =>
                            handleToggleArchive(id)
                          }
                        />
                      ]
                    : [
                        <GridActionsCellItem
                          showInMenu
                          key={2}
                          icon={<UpdateIcon />}
                          label="Update"
                          onClick={(): void =>
                            router.push(`/demc/manage/asset/upsert/${id}`)
                          }
                        />,
                        <GridActionsCellItem
                          showInMenu
                          key={3}
                          icon={
                            params.row.isMonitored ? (
                              <UnmonitoredIcon />
                            ) : (
                              <MonitoredIcon />
                            )
                          }
                          label={
                            params.row.isMonitored ? 'Unmonitored' : 'Monitored'
                          }
                          onClick={(): Promise<boolean> =>
                            handleToggleMonitored(id)
                          }
                        />,
                        ...((params.row.logAbsenceAlerts?.length ?? 0) > 0
                          ? [
                              <GridActionsCellItem
                                showInMenu
                                key={6}
                                icon={
                                  params.row.isSnoozed ? (
                                    <UnsnoozeIcon />
                                  ) : (
                                    <SnoozeIcon />
                                  )
                                }
                                label={
                                  params.row.isSnoozed ? 'Unsnooze' : 'Snooze'
                                }
                                onClick={(): Promise<boolean> =>
                                  handleToggleSnooze(id, !params.row.isSnoozed)
                                }
                              />
                            ]
                          : []),
                        <GridActionsCellItem
                          showInMenu
                          key={4}
                          icon={<DuplicateIcon />}
                          label="Duplicate"
                          onClick={(): Promise<boolean> => handleDuplicate(id)}
                        />,
                        <GridActionsCellItem
                          showInMenu
                          key={5}
                          icon={<ArchiveIcon />}
                          label="Archive"
                          onClick={(): Promise<boolean> =>
                            handleToggleArchive(id)
                          }
                        />
                      ])
                ];
              }
            }
          ] as GridColDef<IAsset>[])
        : []),
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'string',
        field: 'dataSource',
        headerName: 'Data Source',
        minWidth: 300,
        hideable: false
      },
      {
        type: 'string',
        field: 'vendor',
        headerName: 'Vendor',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'product',
        headerName: 'Product',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'version',
        headerName: 'Version',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'hostname',
        headerName: 'Hostname',
        minWidth: 200,
        hideable: false
      },
      {
        type: 'string',
        field: 'ipAddress',
        headerName: 'IP Address',
        minWidth: 200,
        hideable: false
      },
      {
        type: 'string',
        field: 'location',
        headerName: 'Location',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'logType',
        headerName: 'Log Type',
        minWidth: 200,
        hideable: false
      },
      {
        type: 'number',
        field: 'ingestionSla',
        headerName: 'Ingestion SLA 7d',
        minWidth: 170,
        valueGetter: (_value: never, row: IAsset): number | null =>
          row.ingestion?.sla ?? null,
        renderCell: (
          params: GridRenderCellParams<IAsset, number | null>
        ): ReactElement => {
          const ingestion = params.row.ingestion;
          if (!ingestion || ingestion.sla === null) {
            return (
              <Box component="span" sx={{ color: 'text.disabled' }}>
                -
              </Box>
            );
          }
          const down = ingestion.status === 'down';
          const color =
            ingestion.sla >= 99
              ? 'success.main'
              : ingestion.sla >= 90
                ? 'warning.main'
                : 'error.main';
          return (
            <Tooltip
              title={
                down
                  ? t('Down since {time}. Down {minutes} min in 7 days.', { time: new Date(ingestion.openSince!).toLocaleString(locale), minutes: ingestion.downMinutes })
                  : `${t('Up. Down {minutes} min in 7 days.', { minutes: ingestion.downMinutes })}${ingestion.lastCheckedAt ? ` ${t('Last checked {time}.', { time: new Date(ingestion.lastCheckedAt).toLocaleString(locale) })}` : ''}`
              }
            >
              <Box className="flex items-center gap-1.5">
                <Box
                  component="span"
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    bgcolor: down ? 'error.main' : 'success.main'
                  }}
                />
                <Box component="span" sx={{ color, fontWeight: 600 }}>
                  {ingestion.sla.toFixed(2)}%
                </Box>
                <Box component="span" className="text-xs" sx={{ color: 'text.secondary' }}>
                  {t(down ? 'Down' : 'Up')}
                </Box>
              </Box>
            </Tooltip>
          );
        }
      },
      {
        type: 'string',
        field: 'ingestionMethod',
        headerName: 'Ingestion Method',
        minWidth: 200,
        hideable: false
      },
      {
        type: 'string',
        field: 'query',
        headerName: 'Query',
        minWidth: 300
      },
      {
        type: 'number',
        field: 'threshold',
        headerName: 'Threshold (Hour)',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'sensitiveData',
        headerName: 'Sensitive Data',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'customer',
        headerName: 'Customer',
        minWidth: 150,
        valueGetter: (_value: never, row: IAsset): string =>
          `${row.customer!.code!} (${row.customer!.name!})`,
        renderCell: (
          params: GridRenderCellParams<IAsset, string>
        ): ReactElement => {
          const customer = params.row.customer;
          return (
            <Tooltip title={customer!.name}>
              <Box className="mt-1 mr-1">
                <Chip label={customer!.code} size="small" variant="outlined" />
              </Box>
            </Tooltip>
          );
        }
      },
      {
        type: 'string',
        field: 'isMonitored',
        headerName: 'Monitored',
        minWidth: 120,
        valueGetter: (_value: never, row: IAsset): string =>
          row.isMonitored ? 'Monitored' : 'Unmonitored',
        renderCell: (
          params: GridRenderCellParams<IAsset, string>
        ): ReactElement => (
          <Chip
            label={params.row.isMonitored ? 'Monitored' : 'Unmonitored'}
            size="small"
            color={params.row.isMonitored ? 'success' : 'default'}
          />
        )
      },
      {
        type: 'string',
        field: 'isSnoozed',
        headerName: 'Snoozed',
        minWidth: 120,
        valueGetter: (_value: never, row: IAsset): string =>
          row.isSnoozed ? 'Snoozed' : 'Unsnoozed',
        renderCell: (
          params: GridRenderCellParams<IAsset, string>
        ): ReactElement => (
          <Chip
            label={params.row.isSnoozed ? 'Snoozed' : 'Unsnoozed'}
            size="small"
            color={params.row.isSnoozed ? 'success' : 'default'}
          />
        )
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IAsset): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IAsset, string>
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
        valueGetter: (_value: never, row: IAsset): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IAsset, string>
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
        valueGetter: (_value: never, row: IAsset): string =>
          row.deletedAt ? 'Archived' : 'Active',
        renderCell: (
          params: GridRenderCellParams<IAsset, string>
        ): ReactElement | undefined => {
          if (!params.row.deletedAt) return;
          return <CustomTableDate date={params.row.deletedAt} />;
        }
      }
    ],
    [
      t,
      locale,
      canManage,
      router,
      handleToggleMonitored,
      handleToggleSnooze,
      handleDuplicate,
      handleToggleArchive
    ]
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box className="text-sm font-bold"><T>Asset</T></Box>
      </Breadcrumbs>
      {canManage && (
        <Box className="flex justify-end">
          <CustomButton
            label="Add"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={(): void => router.push('/demc/manage/asset/upsert')}
          />
        </Box>
      )}
      <Box>
        <CustomSelect
          label="Customers"
          name="customer"
          value={selectedCustomerId}
          isLoading={isLoadingCustomers || isLoading}
          handleAction={handleChangeCustomer}
          items={[
            <MenuItem key="all" value="all">
              <em><T>All</T></em>
            </MenuItem>,
            customers!
              .filter((customer: ICustomer): boolean => !!customer.isMonitored)
              .map((customer: ICustomer): ReactElement => (
                <MenuItem key={customer.id} value={customer.id!}>
                  {customer.name}
                </MenuItem>
              ))
          ]}
        />
      </Box>
      <Box>
        <CustomSelect
          label="Log Type"
          name="logType"
          value={selectedLogType}
          isLoading={isLoading}
          handleAction={handleChangeLogType}
          items={[
            <MenuItem key="all" value="all">
              <em><T>All</T></em>
            </MenuItem>,
            logTypes.map((logType: string): ReactElement => (
              <MenuItem key={logType} value={logType}>
                {logType}
              </MenuItem>
            ))
          ]}
        />
      </Box>
      <CustomTable<IAsset>
        columns={columns}
        data={filteredAssets}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false,
          vendor: false,
          product: false,
          version: false,
          location: false,
          sensitiveData: false
        }}
        initialStateFilter={{
          items: [{ field: 'deletedAt', operator: 'equals', value: 'Active' }]
        }}
      />
    </Box>
  );
}
