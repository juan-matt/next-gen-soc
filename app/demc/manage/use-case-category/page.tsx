'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import useUseCaseCategory from '@/hooks/useUseCaseCategory';
import { IUseCaseCategory } from '@/interfaces/core';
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

export default function ManageUseCaseCategoryPage(): ReactElement {
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('use-case-category.manage');

  const {
    useCaseCategories = [],
    isLoading,
    isValidating,
    handleToggleArchive
  } = useUseCaseCategory({ fetchAll: true, isFetch: true });

  const columns = useMemo<GridColDef<IUseCaseCategory>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (
                params: GridRowParams<IUseCaseCategory>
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
                          router.push(
                            `/demc/manage/use-case-category/upsert/${id}`
                          )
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
          ] as GridColDef<IUseCaseCategory>[])
        : []),
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'string',
        field: 'identifier',
        headerName: 'Identifier',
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
        field: 'description',
        headerName: 'Description',
        minWidth: 400
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IUseCaseCategory): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IUseCaseCategory, string>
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
        valueGetter: (_value: never, row: IUseCaseCategory): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IUseCaseCategory, string>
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
        valueGetter: (_value: never, row: IUseCaseCategory): string =>
          row.deletedAt ? 'Archived' : 'Active',
        renderCell: (
          params: GridRenderCellParams<IUseCaseCategory, string>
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
        <Box className="text-sm font-bold"><T>Use Case Category</T></Box>
      </Breadcrumbs>
      {canManage && (
        <Box className="flex justify-end">
          <CustomButton
            label="Add"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={(): void =>
              router.push('/demc/manage/use-case-category/upsert')
            }
          />
        </Box>
      )}
      <CustomTable<IUseCaseCategory>
        columns={columns}
        data={useCaseCategories!}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false,
          description: false
        }}
        initialStateFilter={{
          items: [{ field: 'deletedAt', operator: 'equals', value: 'Active' }]
        }}
      />
    </Box>
  );
}
