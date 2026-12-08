'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableColumnInfo from '@/components/custom/CustomTableColumnInfo';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import useCustomer from '@/hooks/useCustomer';
import { ICustomer } from '@/interfaces/core';
import { convertDateTime } from '@/utils/datetime';
import {
  Add as AddIcon,
  Archive as ArchiveIcon,
  Lock as LockIcon,
  LockOpen as LockOpenIcon,
  NavigateNext as NavigateNextIcon,
  Unarchive as UnarchiveIcon,
  Edit as UpdateIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon
} from '@mui/icons-material';
import { Box, Breadcrumbs } from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { MouseEvent, ReactElement, useMemo } from 'react';

export default function ManageCustomerPage(): ReactElement {
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('customer.manage');

  const {
    customers = [],
    isLoading,
    isValidating,
    handleToggle
  } = useCustomer({ fetchAll: true, isFetch: true });

  const handleRedirect = (event: MouseEvent, url: string): void => {
    event.stopPropagation();
    window.open(url, '_blank');
  };

  const columns = useMemo<GridColDef<ICustomer>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (
                params: GridRowParams<ICustomer>
              ): ReactElement[] => {
                const id = params.row.id!;
                return params.row.deletedAt
                  ? [
                      <GridActionsCellItem
                        showInMenu
                        key={1}
                        icon={<UnarchiveIcon />}
                        label="Unarchive"
                        onClick={(): Promise<boolean> => handleToggle(id)}
                      />
                    ]
                  : [
                      <GridActionsCellItem
                        showInMenu
                        key={2}
                        icon={<UpdateIcon />}
                        label="Update"
                        onClick={(): void =>
                          router.push(`/demc/manage/customer/upsert/${id}`)
                        }
                      />,
                      <GridActionsCellItem
                        showInMenu
                        key={3}
                        icon={
                          params.row.isMonitored ? (
                            <VisibilityOffIcon />
                          ) : (
                            <VisibilityIcon />
                          )
                        }
                        label={
                          params.row.isMonitored
                            ? 'Disable Monitoring'
                            : 'Enable Monitoring'
                        }
                        onClick={(): Promise<boolean> =>
                          handleToggle(id, 'isMonitored')
                        }
                      />,
                      <GridActionsCellItem
                        showInMenu
                        key={4}
                        icon={
                          params.row.isDataRBAC ? (
                            <LockOpenIcon />
                          ) : (
                            <LockIcon />
                          )
                        }
                        label={
                          params.row.isDataRBAC
                            ? 'Disable Data RBAC'
                            : 'Enable Data RBAC'
                        }
                        onClick={(): Promise<boolean> =>
                          handleToggle(id, 'isDataRBAC')
                        }
                      />,
                      <GridActionsCellItem
                        showInMenu
                        key={5}
                        icon={<ArchiveIcon />}
                        label="Archive"
                        onClick={(): Promise<boolean> => handleToggle(id)}
                      />
                    ];
              }
            }
          ] as GridColDef<ICustomer>[])
        : []),
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'boolean',
        field: 'isDataRBAC',
        headerName: 'Data RBAC',
        minWidth: 150,
        renderHeader: (): ReactElement => (
          <CustomTableColumnInfo
            label="Data RBAC"
            description={
              <Box className="space-y-1 py-1 text-xs">
                <Box>
                  Controls whether this customer&apos;s data is isolated to its
                  own namespace in Google SecOps.
                </Box>
                <Box className="font-semibold">When enabled:</Box>
                <Box component="ul" className="list-disc space-y-0.5 pl-4">
                  <Box component="li">
                    The customers and its detections will not appear on the Use
                    Case Detection customer selectors.
                  </Box>
                  <Box component="li">
                    Log absence queries are scoped to this customer&apos;s
                    namespace (metadata.base_labels.namespaces = customer_name).
                  </Box>
                </Box>
              </Box>
            }
          />
        )
      },
      {
        type: 'boolean',
        field: 'isMonitored',
        headerName: 'Monitored',
        minWidth: 150,
        renderHeader: (): ReactElement => (
          <CustomTableColumnInfo
            label="Monitored"
            description={
              <Box className="space-y-1 py-1 text-xs">
                <Box>
                  Controls whether the SOC actively monitors assets for this
                  customer.
                </Box>
                <Box className="font-semibold">When enabled:</Box>
                <Box component="ul" className="list-disc space-y-0.5 pl-4">
                  <Box component="li">
                    Regular and unmonitored log absence checks run for this
                    customer.
                  </Box>
                  <Box component="li">
                    The customer and its assets appear on the Manage Asset
                    customer selector.
                  </Box>
                </Box>
              </Box>
            }
          />
        )
      },
      {
        type: 'string',
        field: 'code',
        headerName: 'Code',
        minWidth: 25,
        hideable: false
      },
      {
        type: 'string',
        field: 'name',
        headerName: 'Name',
        minWidth: 300,
        hideable: false
      },
      {
        type: 'string',
        field: 'emails',
        headerName: 'Emails',
        minWidth: 400
      },
      {
        type: 'string',
        field: 'jiraProject',
        headerName: 'JIRA Project',
        minWidth: 150,
        hideable: false
      },
      {
        type: 'string',
        field: 'jiraOrganizationId',
        headerName: 'JIRA Organization ID',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'jiraPlatformIssueId',
        headerName: 'JIRA Platform Issue ID',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'jiraSecurityIncidentId',
        headerName: 'JIRA Security Incident ID',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'chronicle.name',
        headerName: 'GSO FE Path',
        minWidth: 200,
        valueGetter: (_value: never, row: ICustomer): string =>
          row.chronicle?.name
            ? `https://${row.chronicle?.name}.backstory.chronicle.security`
            : '',
        renderCell: (
          params: GridRenderCellParams<ICustomer, string>
        ): ReactElement => {
          return (
            <Box
              onClick={(event: MouseEvent): void =>
                handleRedirect(
                  event,
                  params.row.chronicle?.name
                    ? `https://${params.row.chronicle?.name}.backstory.chronicle.security`
                    : ''
                )
              }
              className="w-fit cursor-pointer hover:underline"
            >
              {params.row.chronicle?.name}
            </Box>
          );
        }
      },
      {
        type: 'string',
        field: 'chronicle.gCustomerId',
        headerName: 'GSO Customer ID',
        minWidth: 150,
        valueGetter: (_value: never, row: ICustomer): string =>
          row.chronicle?.gCustomerId ?? ''
      },
      {
        type: 'string',
        field: 'chronicle.gcpProjectNumber',
        headerName: 'GCP Project Number',
        minWidth: 150,
        valueGetter: (_value: never, row: ICustomer): string =>
          row.chronicle?.gcpProjectNumber ?? ''
      },
      {
        type: 'string',
        field: 'chronicle.region',
        headerName: 'GSO Region',
        minWidth: 150,
        valueGetter: (_value: never, row: ICustomer): string =>
          row.chronicle?.region ?? ''
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: ICustomer): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ICustomer, string>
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
        valueGetter: (_value: never, row: ICustomer): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ICustomer, string>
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
        valueGetter: (_value: never, row: ICustomer): string =>
          row.deletedAt ? 'Archived' : 'Active',
        renderCell: (
          params: GridRenderCellParams<ICustomer, string>
        ): ReactElement | undefined => {
          if (!params.row.deletedAt) return;
          return <CustomTableDate date={params.row.deletedAt} />;
        }
      }
    ],
    [canManage, router, handleToggle]
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box className="text-sm font-bold"><T>Customer</T></Box>
      </Breadcrumbs>
      {canManage && (
        <Box className="flex justify-end">
          <CustomButton
            label="Add"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={(): void =>
              router.push('/demc/manage/customer/upsert')
            }
          />
        </Box>
      )}
      <CustomTable<ICustomer>
        columns={columns}
        data={customers!}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false,
          jiraOrganizationId: false,
          jiraPlatformIssueId: false,
          jiraSecurityIncidentId: false,
          'chronicle.region': false,
          'chronicle.gCustomerId': false,
          'chronicle.gcpProjectNumber': false
        }}
        initialStateFilter={{
          items: [{ field: 'deletedAt', operator: 'equals', value: 'Active' }]
        }}
      />
    </Box>
  );
}
