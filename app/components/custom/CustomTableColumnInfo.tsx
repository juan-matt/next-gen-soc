import { InfoOutlined as InfoOutlinedIcon } from '@mui/icons-material';
import { Box, Tooltip } from '@mui/material';
import { ReactElement, ReactNode } from 'react';

interface CustomTableColumnInfoProps {
  label: string;
  description: ReactNode;
}

export default function CustomTableColumnInfo({
  label,
  description
}: CustomTableColumnInfoProps): ReactElement {
  return (
    <Box className="flex items-center gap-1">
      <span className="font-medium">{label}</span>
      <Tooltip title={description} arrow>
        <InfoOutlinedIcon
          fontSize="small"
          className="cursor-help text-gray-400"
        />
      </Tooltip>
    </Box>
  );
}
