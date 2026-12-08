import { useI18n } from '@/i18n';
import { Box } from '@mui/material';
import { DataGrid, GridColDef, GridFilterModel } from '@mui/x-data-grid';

interface CustomTableProps<TData extends object> {
  columns: GridColDef<TData>[];
  data: TData[];
  isLoading?: boolean;
  initialStateColumnVisibility?: Record<string, boolean>;
  initialStateFilter?: GridFilterModel;
}

export default function CustomTable<TData extends object>(
  props: CustomTableProps<TData>
) {
  const { t } = useI18n();
  const columns = props.columns.map((rawColumn) => {
    const column = rawColumn.headerName ? { ...rawColumn, headerName: t(rawColumn.headerName) } : rawColumn;
    if (column.field?.endsWith('At') && column.type === 'string') {
      return {
        ...column,
        sortComparator: (dateStringA: string, dateStringB: string): number => {
          if (!dateStringA && !dateStringB) return 0;
          if (!dateStringA) return -1;
          if (!dateStringB) return 1;
          const dateA = new Date(dateStringA).getTime();
          const dateB = new Date(dateStringB).getTime();
          if (isNaN(dateA) || isNaN(dateB)) {
            return dateStringA.localeCompare(dateStringB);
          }
          return dateA - dateB;
        }
      };
    }
    return column;
  });

  return (
    <Box className="h-[800px]">
      <DataGrid
        showToolbar
        disableRowSelectionOnClick
        columns={columns}
        rows={props.data}
        loading={props.isLoading}
        getRowHeight={() => 'auto'}
        pageSizeOptions={[10, 25, 50, 100, { value: -1, label: t('All') }]}
        initialState={{
          pagination: {
            paginationModel: { pageSize: 25 }
          },
          columns: {
            columnVisibilityModel: props.initialStateColumnVisibility
          },
          filter: {
            filterModel: props.initialStateFilter
          }
        }}
        sx={{
          '& .MuiDataGrid-cell': {
            display: 'flex',
            alignItems: 'center'
          }
        }}
      />
    </Box>
  );
}
