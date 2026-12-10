'use client';

import { T } from '@/i18n';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import CustomTextField from '@/components/custom/CustomTextField';
import useAuditLog from '@/hooks/useAuditLog';
import useUser from '@/hooks/useUser';
import { IAuditLog, IUser } from '@/interfaces/core';
import { convertDateTime } from '@/utils/datetime';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Chip,
  MenuItem,
  SelectChangeEvent
} from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { ChangeEvent, ReactElement, useMemo, useState } from 'react';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export default function AdminAuditLogPage(): ReactElement {
  const [filters, setFilters] = useState<{
    userEmail: string;
    method: string;
    path: string;
  }>({
    userEmail: '',
    method: '',
    path: ''
  });
  const isFetch =
    filters.userEmail !== '' || filters.method !== '' || filters.path !== '';
  const {
    auditLogs = [],
    isLoading,
    isValidating
  } = useAuditLog({
    params: {
      userEmail: filters.userEmail === 'all' ? '' : filters.userEmail,
      method: filters.method === 'all' ? '' : filters.method,
      path: filters.path
    },
    isFetch
  });

  const { users = [], isLoading: isLoadingUser } = useUser();

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setFilters({ ...filters, [event.target.name]: event.target.value });
  };
  const handleChangeSelect = (event: SelectChangeEvent): void => {
    setFilters({ ...filters, [event.target.name]: event.target.value });
  };

  const columns = useMemo<GridColDef<IAuditLog>[]>(
    () => [
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Timestamp',
        minWidth: 150,
        valueGetter: (_value: never, row: IAuditLog): string =>
          row.createdAt ? convertDateTime(row.createdAt)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IAuditLog, string>
        ): ReactElement | undefined => {
          if (!params.row.createdAt) return;
          return <CustomTableDate date={params.row.createdAt} />;
        }
      },
      {
        type: 'string',
        field: 'userEmail',
        headerName: 'User',
        minWidth: 220,
        valueGetter: (_value: never, row: IAuditLog): string =>
          row.user?.email ?? 'Unauthorized'
      },
      {
        type: 'string',
        field: 'method',
        headerName: 'Request Method',
        minWidth: 120,
        renderCell: (
          params: GridRenderCellParams<IAuditLog, string>
        ): ReactElement => (
          <Chip
            label={params.row.method}
            size="small"
            color={
              params.row.method === 'GET'
                ? 'info'
                : params.row.method === 'DELETE'
                  ? 'error'
                  : 'warning'
            }
          />
        )
      },
      {
        type: 'string',
        field: 'path',
        headerName: 'Request Path',
        minWidth: 350
      },
      {
        type: 'string',
        field: 'action',
        headerName: 'Event',
        minWidth: 190,
        renderCell: (
          params: GridRenderCellParams<IAuditLog, string>
        ): ReactElement | null =>
          params.row.action ? (
            <Chip label={params.row.action} size="small" variant="outlined" color="secondary" />
          ) : null
      },
      {
        type: 'string',
        field: 'detail',
        headerName: 'Event Detail',
        minWidth: 350
      },
      {
        type: 'string',
        field: 'ipAddress',
        headerName: 'IP Address',
        minWidth: 130
      },
      {
        type: 'string',
        field: 'userAgent',
        headerName: 'User Agent',
        minWidth: 350
      },
      {
        type: 'number',
        field: 'statusCode',
        headerName: 'Response Code',
        minWidth: 90,
        renderCell: (
          params: GridRenderCellParams<IAuditLog, number>
        ): ReactElement => {
          const code = params.row.statusCode ?? null;
          if (code === null) return <Chip label="—" size="small" />;
          const color =
            code >= 500 ? 'error' : code >= 300 ? 'warning' : 'success';
          return <Chip label={code} size="small" color={color} />;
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
        <Box className="text-sm"><T>Admin</T></Box>
        <Box className="text-sm font-bold"><T>Audit Log</T></Box>
      </Breadcrumbs>
      <Box className="flex flex-col space-y-3 sm:flex-row sm:space-y-0 sm:space-x-3">
        <Box className="sm:w-1/3">
          <CustomSelect
            label="User Email"
            name="userEmail"
            value={filters.userEmail}
            isLoading={isLoadingUser}
            handleAction={handleChangeSelect}
            items={[
              <MenuItem key="all" value="all">
                All Users
              </MenuItem>,
              ...users!.map((user: IUser): ReactElement => (
                <MenuItem key={user.id!} value={user.email!}>
                  {user.email}
                </MenuItem>
              ))
            ]}
          />
        </Box>
        <Box className="sm:w-1/3">
          <CustomSelect
            label="Request Method"
            name="method"
            value={filters.method}
            isSort={false}
            handleAction={handleChangeSelect}
            items={[
              <MenuItem key="all" value="all">
                All Request Methods
              </MenuItem>,
              ...METHODS.map((method: string): ReactElement => (
                <MenuItem key={method} value={method}>
                  {method}
                </MenuItem>
              ))
            ]}
          />
        </Box>
        <Box className="sm:w-1/3">
          <CustomTextField
            label="Request Path"
            name="path"
            value={filters.path}
            handleChange={handleChange}
          />
        </Box>
      </Box>
      <CustomTable<IAuditLog>
        columns={columns}
        data={auditLogs}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false
        }}
      />
    </Box>
  );
}
