'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import useMDRCustomer from '@/hooks/useMDRCustomer';
import { useTiData } from '@/hooks/useThreatIntel';
import { ICustomer, ICustomerSite } from '@/interfaces/mdr';
import { convertDateTime } from '@/utils/datetime';
import {
  Add as AddIcon,
  Archive as ArchiveIcon,
  Delete as DeleteIcon,
  NavigateNext as NavigateNextIcon,
  Unarchive as UnarchiveIcon,
  Edit as UpdateIcon
} from '@mui/icons-material';
import { Box, Breadcrumbs, Chip, Tooltip } from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ReactElement, useMemo, useState } from 'react';

export default function MDRCustomerPage(): ReactElement {
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('mdr-customer.manage');
  // Console and AgenticSOC client each MDR customer resolves to.
  const { data: links } = useTiData<{ links: Record<string, { console: string | null; clientName: string | null }> }>(
    '/api/mdr/customer/regions'
  );

  const {
    customers = [],
    isLoading,
    isValidating,
    isAction,
    handleToggleArchive,
    handleDelete
  } = useMDRCustomer({ fetchAll: true, isFetch: true });

  const [selectedCustomer, setSelectedCustomer] = useState<ICustomer | null>(
    null
  );
  const [isOpenDeleteDialog, setIsOpenDeleteDialog] = useState<boolean>(false);
  const handleOpen = (customer: ICustomer): void => {
    setSelectedCustomer(customer);
    setIsOpenDeleteDialog(true);
  };
  const handleClose = (): void => {
    if (!(isLoading || isValidating || isAction)) {
      setSelectedCustomer(null);
      setIsOpenDeleteDialog(false);
    }
  };
  const handleDeleteDialog = async (): Promise<void> => {
    const isSuccess = await handleDelete(selectedCustomer!.id!);
    if (isSuccess) setIsOpenDeleteDialog(false);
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
                        onClick={(): Promise<boolean> =>
                          handleToggleArchive(id)
                        }
                      />,
                      <GridActionsCellItem
                        showInMenu
                        key={4}
                        icon={<DeleteIcon color="error" />}
                        label="Delete Permanently"
                        onClick={(): void => handleOpen(params.row)}
                      />
                    ]
                  : [
                      <GridActionsCellItem
                        showInMenu
                        key={2}
                        icon={<UpdateIcon />}
                        label="Update"
                        onClick={(): void =>
                          router.push(`/demc/mdr/customer/upsert/${id}`)
                        }
                      />,
                      <GridActionsCellItem
                        showInMenu
                        key={3}
                        icon={<ArchiveIcon />}
                        label="Archive"
                        onClick={(): Promise<boolean> =>
                          handleToggleArchive(id)
                        }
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
        field: 'region',
        headerName: 'Region',
        minWidth: 100
      },
      {
        type: 'string',
        field: 'console',
        headerName: 'SentinelOne console',
        minWidth: 190,
        sortable: false,
        valueGetter: (_value: never, row: ICustomer): string => links?.links[row.id ?? '']?.console ?? '',
        renderCell: (params: GridRenderCellParams<ICustomer, string>): ReactElement =>
          params.value ? (
            <Chip label={params.value} size="small" color="success" variant="outlined" />
          ) : (
            <Tooltip title="No console with this region code in Admin > Integrations > EDR / MDR">
              <Chip label="No console" size="small" color="warning" variant="outlined" />
            </Tooltip>
          )
      },
      {
        type: 'string',
        field: 'client',
        headerName: 'AgenticSOC client',
        minWidth: 190,
        sortable: false,
        valueGetter: (_value: never, row: ICustomer): string => links?.links[row.id ?? '']?.clientName ?? '',
        renderCell: (params: GridRenderCellParams<ICustomer, string>): ReactElement =>
          params.value ? (
            <span>{params.value}</span>
          ) : (
            <Tooltip title="No client in Manage > Clients has this code or name: MDR pages show it under the MDR name only">
              <Chip label="Not matched" size="small" variant="outlined" />
            </Tooltip>
          )
      },
      {
        type: 'string',
        field: 'accountId',
        headerName: 'Account ID',
        minWidth: 200
      },
      {
        type: 'string',
        field: 'sites',
        headerName: 'Sites',
        minWidth: 300,
        sortable: false,
        valueGetter: (_value: never, row: ICustomer): string =>
          row.customerSites
            ?.map((customerSite: ICustomerSite): string => customerSite.name!)
            .join(', ') || '',
        renderCell: (
          params: GridRenderCellParams<ICustomer, string>
        ): ReactElement | null => {
          const customerSites = params.row.customerSites ?? [];
          if (customerSites.length === 0) return null;
          return (
            <Box className="mb-1 flex flex-wrap">
              {customerSites.map(
                (customerSite: ICustomerSite): ReactElement => (
                  <Tooltip key={customerSite.id} title={customerSite.name}>
                    <Box className="mt-1 mr-1">
                      <Chip
                        label={customerSite.code}
                        size="small"
                        variant="outlined"
                      />
                    </Box>
                  </Tooltip>
                )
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
    [canManage, router, handleToggleArchive, links]
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>MDR</T></Box>
        <Box className="text-sm font-bold"><T>Customer</T></Box>
      </Breadcrumbs>
      {canManage && (
        <Box className="flex justify-end">
          <CustomButton
            label="Add"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={(): void => router.push('/demc/mdr/customer/upsert')}
          />
        </Box>
      )}
      <CustomTable<ICustomer>
        columns={columns}
        data={customers!}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false
        }}
        initialStateFilter={{
          items: [{ field: 'deletedAt', operator: 'equals', value: 'Active' }]
        }}
      />
      <CustomConfirmationDialog
        name="Delete Permanently MDR Customer"
        isOpenDialog={isOpenDeleteDialog}
        isLoading={isLoading || isValidating || isAction}
        handleClose={handleClose}
        handleAction={handleDeleteDialog}
      />
    </Box>
  );
}
