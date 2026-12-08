import { Box, Chip, Tooltip } from '@mui/material';
import { MouseEvent, useState } from 'react';

interface CustomChipToggleProps<TData> {
  data: TData[];
  count?: number;
  getKey: (item: TData) => string;
  getLabel: (item: TData) => string;
  getTooltip?: (item: TData) => string;
  onClick?: (event: MouseEvent, item: TData) => void;
}

export default function CustomChipToggle<TData>(
  props: CustomChipToggleProps<TData>
) {
  const maxVisible = props.count ?? 3;
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const handleToggle = () => setIsExpanded(() => !isExpanded);

  const visibleData = isExpanded ? props.data : props.data.slice(0, maxVisible);
  const remainingCount = props.data.length - maxVisible;

  return (
    <Box className="mb-1 flex flex-wrap items-center">
      {visibleData.map((item) => (
        <Tooltip
          key={props.getKey(item)}
          title={props.getTooltip?.(item) ?? props.getLabel(item)}
        >
          <Box
            className={`mt-1 mr-1 ${props.onClick ? 'cursor-pointer' : ''}`}
            {...(props.onClick
              ? {
                  onClick: (event: MouseEvent): void =>
                    props.onClick!(event, item)
                }
              : {})}
          >
            <Chip
              label={props.getLabel(item)}
              size="small"
              variant="outlined"
            />
          </Box>
        </Tooltip>
      ))}
      {!isExpanded && remainingCount > 0 && (
        <Box
          role="button"
          tabIndex={0}
          className="mt-1 ml-1 cursor-pointer text-sm text-blue-600 underline"
          onClick={handleToggle}
          onKeyDown={(event): void => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              handleToggle();
            }
          }}
        >
          +{remainingCount} more
        </Box>
      )}
      {isExpanded && props.data.length > maxVisible && (
        <Box
          role="button"
          tabIndex={0}
          className="mt-1 ml-1 cursor-pointer text-sm text-blue-600 underline"
          onClick={handleToggle}
          onKeyDown={(event): void => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              handleToggle();
            }
          }}
        >
          Hide
        </Box>
      )}
    </Box>
  );
}
