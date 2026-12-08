import { convertDateTime } from '@/utils/datetime';
import { Box } from '@mui/material';

interface CustomTableDateProps {
  date: Date;
}

export default function CustomTableDate(props: CustomTableDateProps) {
  const dateTime = convertDateTime(props.date);
  return (
    <Box className="flex flex-col">
      <Box className="text-sm">{dateTime[0]}</Box>
      <Box className="text-xs italic" sx={{ color: 'text.secondary' }}>
        {dateTime[1]}
      </Box>
    </Box>
  );
}
