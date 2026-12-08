'use client';

import CustomButton from '@/components/custom/CustomButton';
import { Search as SearchIcon } from '@mui/icons-material';
import {
  Box,
  Checkbox,
  Chip,
  InputAdornment,
  TextField,
  Tooltip
} from '@mui/material';
import { useMemo, useState } from 'react';

export interface DualSelectItem {
  id: string;
  code: string;
  name: string;
}

interface CustomDualSelectProps<T extends DualSelectItem> {
  allItems: T[];
  initialSelectedIds: string[];
  isLoading: boolean;
  isSaving: boolean;
  pageSize?: number;
  availableLabel?: string;
  selectedLabel?: string;
  searchAvailablePlaceholder?: string;
  searchSelectedPlaceholder?: string;
  onCancel: () => void;
  onSave: (selectedIds: string[]) => void | Promise<void>;
}

function filterItem<T extends DualSelectItem>(item: T, query: string): boolean {
  if (!query) return true;
  const normalizedQuery = query.toLowerCase();
  return (
    item.code.toLowerCase().includes(normalizedQuery) ||
    item.name.toLowerCase().includes(normalizedQuery)
  );
}

export default function CustomDualSelect<T extends DualSelectItem>(
  props: CustomDualSelectProps<T>
) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [searchAvailable, setSearchAvailable] = useState('');
  const [searchSelected, setSearchSelected] = useState('');
  const [showCountAvailable, setShowCountAvailable] = useState(
    props.pageSize ?? Number.POSITIVE_INFINITY
  );
  const [showCountSelected, setShowCountSelected] = useState(
    props.pageSize ?? Number.POSITIVE_INFINITY
  );
  const [previousAllItems, setPreviousAllItems] = useState(props.allItems);
  if (props.allItems !== previousAllItems && props.allItems.length > 0) {
    setPreviousAllItems(props.allItems);
    setSelected(new Set(props.initialSelectedIds));
  }

  const handleToggle = (id: string) => {
    setSelected((previousSelected) => {
      const next = new Set(previousSelected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = (ids: string[]) => {
    setSelected((previousSelected) => {
      const next = new Set(previousSelected);
      for (const id of ids) next.add(id);
      return next;
    });
  };

  const handleDeselectAll = (ids: string[]) => {
    setSelected((previousSelected) => {
      const next = new Set(previousSelected);
      for (const id of ids) next.delete(id);
      return next;
    });
  };

  const availableItems = useMemo(
    () =>
      props.allItems
        .filter(
          (item) => !selected.has(item.id) && filterItem(item, searchAvailable)
        )
        .sort((itemA, itemB) => itemA.code.localeCompare(itemB.code)),
    [props.allItems, selected, searchAvailable]
  );

  const selectedItems = useMemo(
    () =>
      props.allItems
        .filter(
          (item) => selected.has(item.id) && filterItem(item, searchSelected)
        )
        .sort((itemA, itemB) => itemA.code.localeCompare(itemB.code)),
    [props.allItems, selected, searchSelected]
  );

  const renderList = (
    list: T[],
    side: 'available' | 'selected',
    showCount: number,
    setShowCount: (updater: (previousCount: number) => number) => void
  ) => {
    const visible = list.slice(0, showCount);
    const remaining = list.length - showCount;
    const isSelected = side === 'selected';

    return (
      <Box
        className="h-[500px] overflow-y-auto rounded border"
        sx={{ borderColor: 'divider' }}
      >
        {list.length === 0 ? (
          <Box className="flex h-full items-center justify-center">
            <Box className="text-sm italic" sx={{ color: 'text.disabled' }}>
              {isSelected ? 'None selected' : 'No items available'}
            </Box>
          </Box>
        ) : (
          <>
            {visible.map((item) => (
              <Box
                key={item.id}
                role="button"
                tabIndex={0}
                className="flex items-center gap-2 px-2 py-1"
                sx={{
                  cursor: 'pointer',
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  '&:hover': { bgcolor: 'action.hover' }
                }}
                onClick={(): void => handleToggle(item.id)}
                onKeyDown={(event): void => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    handleToggle(item.id);
                  }
                }}
              >
                <Checkbox
                  size="small"
                  checked={isSelected}
                  tabIndex={-1}
                  disableRipple
                />
                <Tooltip title={item.name} placement="right">
                  <Box className="flex items-center gap-2 overflow-hidden">
                    <Chip
                      label={item.code}
                      size="small"
                      variant="outlined"
                      color={isSelected ? 'primary' : 'default'}
                    />
                    <Box
                      className="truncate text-sm"
                      sx={{ color: 'text.secondary' }}
                    >
                      {item.name}
                    </Box>
                  </Box>
                </Tooltip>
              </Box>
            ))}
            {Number.isFinite(showCount) && remaining > 0 && (
              <Box
                role="button"
                tabIndex={0}
                className="cursor-pointer p-2 text-center text-sm"
                sx={{
                  color: 'primary.main',
                  '&:hover': { bgcolor: 'action.hover' }
                }}
                onClick={(): void =>
                  setShowCount(
                    (previousCount) => previousCount + (props.pageSize ?? 100)
                  )
                }
                onKeyDown={(event): void => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setShowCount(
                      (previousCount) => previousCount + (props.pageSize ?? 100)
                    );
                  }
                }}
              >
                Show {Math.min(props.pageSize ?? 100, remaining)} more...
              </Box>
            )}
          </>
        )}
      </Box>
    );
  };

  return (
    <Box className="space-y-4">
      <Box className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Box>
          <Box className="mb-2 flex items-center justify-between">
            <Box className="text-sm font-medium">
              {props.availableLabel ?? 'Available'} ({availableItems.length})
            </Box>
            <CustomButton
              label="Select All"
              fullWidth={false}
              size="small"
              color="inherit"
              handleAction={(): void =>
                handleSelectAll(availableItems.map((item) => item.id))
              }
            />
          </Box>
          <TextField
            fullWidth
            size="small"
            placeholder={
              props.searchAvailablePlaceholder ?? 'Search available...'
            }
            value={searchAvailable}
            className="mb-2"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                )
              }
            }}
            onChange={(event): void => setSearchAvailable(event.target.value)}
          />
          {renderList(
            availableItems,
            'available',
            showCountAvailable,
            setShowCountAvailable
          )}
        </Box>

        <Box>
          <Box className="mb-2 flex items-center justify-between">
            <Box className="text-sm font-medium">
              {props.selectedLabel ?? 'Selected'} ({selectedItems.length})
            </Box>
            <CustomButton
              label="Deselect All"
              fullWidth={false}
              size="small"
              color="inherit"
              handleAction={(): void =>
                handleDeselectAll(selectedItems.map((item) => item.id))
              }
            />
          </Box>
          <TextField
            fullWidth
            size="small"
            placeholder={
              props.searchSelectedPlaceholder ?? 'Search selected...'
            }
            value={searchSelected}
            className="mb-2"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                )
              }
            }}
            onChange={(event): void => setSearchSelected(event.target.value)}
          />
          {renderList(
            selectedItems,
            'selected',
            showCountSelected,
            setShowCountSelected
          )}
        </Box>
      </Box>

      <Box className="flex justify-end gap-2">
        <CustomButton
          label="Cancel"
          fullWidth={false}
          color="inherit"
          isDisable={props.isSaving}
          handleAction={props.onCancel}
        />
        <CustomButton
          label="Save"
          fullWidth={false}
          isLoading={props.isSaving || props.isLoading}
          handleAction={(): void => {
            void props.onSave([...selected]);
          }}
        />
      </Box>
    </Box>
  );
}
