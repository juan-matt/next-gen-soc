'use client';

import CustomChipToggle from '@/components/custom/CustomChipToggle';
import CustomTable from '@/components/custom/CustomTable';
import { IDataSource, IDataSourceLogType } from '@/interfaces/core';
import { Edit as EditIcon } from '@mui/icons-material';
import { Box, Chip } from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { ReactElement, useMemo } from 'react';

interface IDSEntry {
  id: string;
  dsId: string;
  dsCode: string;
  dsName: string;
  source: string;
  isEdit: boolean;
  deletedAt: Date | null;
}

interface ILogTypeMappingRow {
  id: string;
  logType: string;
  dataSources: IDSEntry[];
}

interface LogTypeMappingTabProps {
  dataSources: IDataSource[];
  isLoading: boolean;
  canManage: boolean;
}

function activeWorking(entries: IDSEntry[]): IDSEntry[] {
  return entries.filter(
    (entry: IDSEntry): boolean => entry.isEdit && !entry.deletedAt
  );
}

function activeBaseline(entries: IDSEntry[]): IDSEntry[] {
  return entries.filter(
    (entry: IDSEntry): boolean => !entry.isEdit && !entry.deletedAt
  );
}

export default function LogTypeMappingTab(
  props: LogTypeMappingTabProps
): ReactElement {
  const router = useRouter();

  const handleOpenEdit = (mappingId: string): void => {
    router.push(`/demc/manage/log-type/data-source/${mappingId}?mode=edit`);
  };

  const rows = useMemo((): ILogTypeMappingRow[] => {
    const groupMap = new Map<string, IDSEntry[]>();

    (props.dataSources ?? []).forEach((dataSource: IDataSource): void => {
      (dataSource.dataSourceLogTypes ?? []).forEach(
        (dataSourceLogType: IDataSourceLogType): void => {
          const logType = dataSourceLogType.logType!;
          if (!groupMap.has(logType)) groupMap.set(logType, []);
          groupMap.get(logType)!.push({
            id: dataSourceLogType.id!,
            dsId: dataSource.id!,
            dsCode: dataSource.code!,
            dsName: dataSource.name!,
            source: dataSourceLogType.source ?? 'sync',
            isEdit: dataSourceLogType.isEdit ?? false,
            deletedAt: dataSourceLogType.deletedAt ?? null
          });
        }
      );
    });

    return [...groupMap.entries()]
      .map(([logType, dataSources]): ILogTypeMappingRow => ({
        id: logType,
        logType,
        dataSources
      }))
      .filter(
        (row: ILogTypeMappingRow): boolean =>
          activeWorking(row.dataSources).length > 0
      )
      .sort((a, b): number => a.logType.localeCompare(b.logType));
  }, [props.dataSources]);

  const columns = useMemo<GridColDef<ILogTypeMappingRow>[]>(
    () => [
      ...(props.canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (
                params: GridRowParams<ILogTypeMappingRow>
              ): ReactElement[] => {
                const firstWorking: IDSEntry | undefined = activeWorking(
                  params.row.dataSources
                )[0];
                return firstWorking
                  ? [
                      <GridActionsCellItem
                        showInMenu
                        key={1}
                        icon={<EditIcon />}
                        label="Change Data Sources"
                        onClick={(): void => handleOpenEdit(firstWorking.id)}
                      />
                    ]
                  : [];
              }
            }
          ] as GridColDef<ILogTypeMappingRow>[])
        : []),
      {
        type: 'string',
        field: 'logType',
        headerName: 'Log Type',
        minWidth: 280,
        hideable: false
      },
      {
        type: 'string',
        field: 'dataSources',
        headerName: 'Data Source',
        minWidth: 350,
        flex: 1,
        hideable: false,
        sortable: false,
        filterable: false,
        valueGetter: (_value: IDSEntry[], row: ILogTypeMappingRow): string =>
          activeWorking(row.dataSources)
            .map(
              (entry: IDSEntry): string => `${entry.dsCode} - ${entry.dsName}`
            )
            .join(', '),
        renderCell: (
          params: GridRenderCellParams<ILogTypeMappingRow>
        ): ReactElement | undefined => {
          const working = activeWorking(params.row.dataSources);
          if (working.length === 0) return;
          return (
            <CustomChipToggle
              data={working}
              count={5}
              getKey={(entry: IDSEntry): string => entry.id}
              getLabel={(entry: IDSEntry): string =>
                `${entry.dsCode} - ${entry.dsName}`
              }
              getTooltip={(entry: IDSEntry): string => entry.dsName}
            />
          );
        }
      },
      {
        type: 'string',
        field: 'baseline',
        headerName: 'Baseline',
        minWidth: 300,
        flex: 1,
        sortable: false,
        filterable: false,
        valueGetter: (_value: never, row: ILogTypeMappingRow): string =>
          activeBaseline(row.dataSources)
            .map(
              (entry: IDSEntry): string => `${entry.dsCode} - ${entry.dsName}`
            )
            .join(', '),
        renderCell: (
          params: GridRenderCellParams<ILogTypeMappingRow>
        ): ReactElement | undefined => {
          const baseline = activeBaseline(params.row.dataSources);
          if (baseline.length === 0) return;
          return (
            <CustomChipToggle
              data={baseline}
              count={3}
              getKey={(entry: IDSEntry): string => entry.id}
              getLabel={(entry: IDSEntry): string =>
                `${entry.dsCode} - ${entry.dsName}`
              }
              getTooltip={(entry: IDSEntry): string => entry.dsName}
            />
          );
        }
      },
      {
        type: 'string',
        field: 'source',
        headerName: 'Source',
        minWidth: 150,
        sortable: false,
        filterable: false,
        renderCell: (
          params: GridRenderCellParams<ILogTypeMappingRow>
        ): ReactElement => {
          const sources = [
            ...new Set(
              activeWorking(params.row.dataSources).map(
                (entry: IDSEntry): string => entry.source
              )
            )
          ];
          return (
            <Box className="flex flex-wrap items-center gap-1">
              {sources.map((source: string): ReactElement => (
                <Chip
                  key={source}
                  label={source === 'manual' ? 'Manual' : 'Sync'}
                  size="small"
                  color={source === 'manual' ? 'warning' : 'default'}
                  variant="outlined"
                />
              ))}
            </Box>
          );
        }
      }
    ],
    [props.canManage]
  );

  return (
    <CustomTable<ILogTypeMappingRow>
      columns={columns}
      data={rows}
      isLoading={props.isLoading}
    />
  );
}
