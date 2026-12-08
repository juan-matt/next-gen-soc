import useServerTime from '@/hooks/useServerTime';
import { convertTime } from '@/utils/datetime';
import { Box, Skeleton } from '@mui/material';
import { useEffect, useState } from 'react';

export default function HeaderClock() {
  const { serverTime } = useServerTime();
  const [time, setTime] = useState<Date>();

  useEffect(() => {
    if (serverTime) {
      const firstTime = new Date();
      const updateTime = setInterval((): void => {
        const currentTime = new Date();
        const diffTime = currentTime.getTime() - firstTime.getTime();
        setTime(new Date(serverTime.getTime() + diffTime));
      }, 1000);
      return (): void => {
        clearInterval(updateTime);
      };
    }
  }, [serverTime]);

  return (
    <Box className="text-sm font-semibold" sx={{ color: 'text.primary' }}>
      {time ? (
        <Box className="whitespace-nowrap">{convertTime(time)} WIB</Box>
      ) : (
        <Skeleton width={85} height={20} animation="wave" variant="rounded" />
      )}
    </Box>
  );
}
