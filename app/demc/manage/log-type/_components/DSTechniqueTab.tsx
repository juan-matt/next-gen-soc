'use client';

import CustomChipToggle from '@/components/custom/CustomChipToggle';
import CustomTable from '@/components/custom/CustomTable';
import { IDataSource, IDataSourceTechnique } from '@/interfaces/core';
import { Edit as EditIcon } from '@mui/icons-material';
import { Box, Chip } from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { MouseEvent, ReactElement, useMemo } from 'react';

interface IDSTechniqueEntry {
  id: string;
  techId: string;
  techCode: string;
  techName: string;
  techUrl: string;
  source: string;
  isEdit: boolean;
  deletedAt: Date | null;
}

interface IDSTechniqueRow {
  id: string;
  dsCode: string;
  dsName: string;
  techniqueCount: number;
  techniques: IDSTechniqueEntry[];
}

interface DSTechniqueTabProps {
  dataSources: IDataSource[];
  isLoading: boolean;
  canManage: boolean;
}

function activeWorking(entries: IDSTechniqueEntry[]): IDSTechniqueEntry[] {
  return entries.filter(
    (entry: IDSTechniqueEntry): boolean => entry.isEdit && !entry.deletedAt
  );
}

function activeBaseline(entries: IDSTechniqueEntry[]): IDSTechniqueEntry[] {
  return entries.filter(
    (entry: IDSTechniqueEntry): boolean => !entry.isEdit && !entry.deletedAt
  );
}

export default function DSTechniqueTab(
  props: DSTechniqueTabProps
): ReactElement {
  const router = useRouter();

  const handleOpenEdit = (dataSourceId: string): void => {
    router.push(`/demc/manage/log-type/technique/${dataSourceId}`);
  };

  const rows = useMemo((): IDSTechniqueRow[] => {
    return (props.dataSources ?? []).map(
      (dataSource: IDataSource): IDSTechniqueRow => {
        const techniques = (dataSource.dataSourceTechniques ?? []).map(
          (dataSourceTechnique: IDataSourceTechnique): IDSTechniqueEntry => ({
            id: dataSourceTechnique.id!,
            techId: dataSourceTechnique.technique?.id ?? '',
            techCode: dataSourceTechnique.technique?.code ?? '',
            techName: dataSourceTechnique.technique?.name ?? '',
            techUrl: dataSourceTechnique.technique?.url ?? '',
            source: dataSourceTechnique.source ?? 'sync',
            isEdit: dataSourceTechnique.isEdit ?? false,
            deletedAt: dataSourceTechnique.deletedAt ?? null
          })
        );
        return {
          id: dataSource.id!,
          dsCode: dataSource.code!,
          dsName: dataSource.name!,
          techniqueCount: activeWorking(techniques).length,
          techniques
        };
      }
    );
  }, [props.dataSources]);

  const columns = useMemo<GridColDef<IDSTechniqueRow>[]>(
    () => [
      ...(props.canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (
                params: GridRowParams<IDSTechniqueRow>
              ): ReactElement[] => [
                <GridActionsCellItem
                  showInMenu
                  key={1}
                  icon={<EditIcon />}
                  label="Edit Techniques"
                  onClick={(): void => handleOpenEdit(params.row.id)}
                />
              ]
            }
          ] as GridColDef<IDSTechniqueRow>[])
        : []),
      {
        type: 'string',
        field: 'dsName',
        headerName: 'Data Source',
        minWidth: 250,
        hideable: false,
        renderCell: (
          params: GridRenderCellParams<IDSTechniqueRow>
        ): ReactElement => (
          <Chip
            label={`${params.row.dsCode} - ${params.row.dsName}`}
            size="small"
            variant="outlined"
          />
        )
      },
      {
        type: 'number',
        field: 'techniqueCount',
        headerName: 'Count',
        minWidth: 80
      },
      {
        type: 'string',
        field: 'techniques',
        headerName: 'Techniques',
        minWidth: 350,
        flex: 1,
        sortable: false,
        filterable: false,
        valueGetter: (
          _value: IDSTechniqueEntry[],
          row: IDSTechniqueRow
        ): string =>
          activeWorking(row.techniques)
            .map((entry: IDSTechniqueEntry): string => entry.techCode)
            .join(', '),
        renderCell: (
          params: GridRenderCellParams<IDSTechniqueRow>
        ): ReactElement | undefined => {
          const working = activeWorking(params.row.techniques);
          if (working.length === 0) return;
          return (
            <CustomChipToggle
              data={working}
              count={3}
              getKey={(entry: IDSTechniqueEntry): string => entry.id}
              getLabel={(entry: IDSTechniqueEntry): string => entry.techCode}
              getTooltip={(entry: IDSTechniqueEntry): string => entry.techName}
              onClick={(event: MouseEvent, entry: IDSTechniqueEntry): void => {
                event.stopPropagation();
                window.open(entry.techUrl, '_blank');
              }}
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
        valueGetter: (_value: never, row: IDSTechniqueRow): string =>
          activeBaseline(row.techniques)
            .map((entry: IDSTechniqueEntry): string => entry.techCode)
            .join(', '),
        renderCell: (
          params: GridRenderCellParams<IDSTechniqueRow>
        ): ReactElement | undefined => {
          const baseline = activeBaseline(params.row.techniques);
          if (baseline.length === 0) return;
          return (
            <CustomChipToggle
              data={baseline}
              count={3}
              getKey={(entry: IDSTechniqueEntry): string => entry.id}
              getLabel={(entry: IDSTechniqueEntry): string => entry.techCode}
              getTooltip={(entry: IDSTechniqueEntry): string => entry.techName}
              onClick={(event: MouseEvent, entry: IDSTechniqueEntry): void => {
                event.stopPropagation();
                window.open(entry.techUrl, '_blank');
              }}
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
          params: GridRenderCellParams<IDSTechniqueRow>
        ): ReactElement => {
          const sources = [
            ...new Set(
              activeWorking(params.row.techniques).map(
                (entry: IDSTechniqueEntry): string => entry.source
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
    <CustomTable<IDSTechniqueRow>
      columns={columns}
      data={rows}
      isLoading={props.isLoading}
    />
  );
}
