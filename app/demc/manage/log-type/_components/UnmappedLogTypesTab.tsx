'use client';

import CustomTable from '@/components/custom/CustomTable';
import { Add as AddIcon } from '@mui/icons-material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ReactElement, useMemo } from 'react';

interface IUnmappedRow {
  id: string;
  logType: string;
}

interface UnmappedLogTypesTabProps {
  unmappedLogTypes: string[];
  isLoading: boolean;
  canManage: boolean;
}

export default function UnmappedLogTypesTab(
  props: UnmappedLogTypesTabProps
): ReactElement {
  const router = useRouter();

  const handleOpen = (logType: string): void => {
    router.push(
      `/demc/manage/log-type/data-source/new?mode=add&logType=${encodeURIComponent(logType)}`
    );
  };

  const rows = useMemo(
    (): IUnmappedRow[] =>
      (props.unmappedLogTypes ?? []).map(
        (logType: string, index: number): IUnmappedRow => ({
          id: `unmapped-${index}`,
          logType
        })
      ),
    [props.unmappedLogTypes]
  );

  const columns = useMemo<GridColDef<IUnmappedRow>[]>(
    () => [
      ...(props.canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (
                params: GridRowParams<IUnmappedRow>
              ): ReactElement[] => [
                <GridActionsCellItem
                  showInMenu
                  key={1}
                  icon={<AddIcon />}
                  label="Map to Data Source"
                  onClick={(): void => handleOpen(params.row.logType)}
                />
              ]
            }
          ] as GridColDef<IUnmappedRow>[])
        : []),
      {
        type: 'string',
        field: 'logType',
        headerName: 'Log Type',
        minWidth: 350,
        hideable: false
      }
    ],
    [props.canManage]
  );

  return (
    <CustomTable<IUnmappedRow>
      columns={columns}
      data={rows}
      isLoading={props.isLoading}
    />
  );
}
