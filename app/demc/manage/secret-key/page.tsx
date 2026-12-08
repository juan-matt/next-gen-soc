'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import useSecretKey from '@/hooks/useSecretKey';
import { ISecretKey } from '@/interfaces/core';
import { convertDateTime } from '@/utils/datetime';
import {
  Add as AddIcon,
  Archive as ArchiveIcon,
  NavigateNext as NavigateNextIcon,
  Unarchive as UnarchiveIcon,
  Edit as UpdateIcon
} from '@mui/icons-material';
import { Box, Breadcrumbs } from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ReactElement, useMemo } from 'react';

export default function OtherSecretKeyPage(): ReactElement {
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('secret-key.manage');

  const {
    secretKeys = [],
    isLoading,
    isValidating,
    handleToggleArchive
  } = useSecretKey({ fetchAll: true, isFetch: true });

  const columns = useMemo<GridColDef<ISecretKey>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (
                params: GridRowParams<ISecretKey>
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
                      />
                    ]
                  : [
                      <GridActionsCellItem
                        showInMenu
                        key={2}
                        icon={<UpdateIcon />}
                        label="Update"
                        onClick={(): void =>
                          router.push(`/demc/manage/secret-key/upsert/${id}`)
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
          ] as GridColDef<ISecretKey>[])
        : []),
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'string',
        field: 'toolName',
        headerName: 'Tool Name',
        minWidth: 300,
        hideable: false
      },
      {
        type: 'string',
        field: 'tag',
        headerName: 'Tag',
        minWidth: 200,
        hideable: false
      },
      {
        type: 'string',
        field: 'participants',
        headerName: 'Participants',
        minWidth: 300,
        hideable: false
      },
      {
        type: 'string',
        field: 'startedAt',
        headerName: 'Started Date',
        minWidth: 150,
        valueGetter: (_value: never, row: ISecretKey): string =>
          row.startedAt ? convertDateTime(row.startedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ISecretKey, string>
        ): ReactElement | undefined => {
          if (!params.row.startedAt) return;
          return <CustomTableDate date={params.row.startedAt} />;
        }
      },
      {
        type: 'string',
        field: 'expiredAt',
        headerName: 'Expired Date',
        minWidth: 150,
        valueGetter: (_value: never, row: ISecretKey): string =>
          row.expiredAt ? convertDateTime(row.expiredAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ISecretKey, string>
        ): ReactElement | undefined => {
          if (!params.row.expiredAt) return;
          return <CustomTableDate date={params.row.expiredAt} />;
        }
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: ISecretKey): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ISecretKey, string>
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
        valueGetter: (_value: never, row: ISecretKey): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ISecretKey, string>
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
        valueGetter: (_value: never, row: ISecretKey): string =>
          row.deletedAt ? 'Archived' : 'Active',
        renderCell: (
          params: GridRenderCellParams<ISecretKey, string>
        ): ReactElement | undefined => {
          if (!params.row.deletedAt) return;
          return <CustomTableDate date={params.row.deletedAt} />;
        }
      }
    ],
    [canManage, router, handleToggleArchive]
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box className="text-sm font-bold"><T>Secret Key</T></Box>
      </Breadcrumbs>
      {canManage && (
        <Box className="flex justify-end">
          <CustomButton
            label="Add"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={(): void =>
              router.push('/demc/manage/secret-key/upsert')
            }
          />
        </Box>
      )}
      <CustomTable<ISecretKey>
        columns={columns}
        data={secretKeys!}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false
        }}
        initialStateFilter={{
          items: [{ field: 'deletedAt', operator: 'equals', value: 'Active' }]
        }}
      />
    </Box>
  );
}
