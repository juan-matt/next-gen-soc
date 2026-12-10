import useServerTime from '@/hooks/useServerTime';
import { useI18n } from '@/i18n';
import { convertTime } from '@/utils/datetime';
import { Box, Skeleton, Tooltip } from '@mui/material';
import { useEffect, useState } from 'react';

// Server clock (WIB). serverTime is already shifted to Jakarta time, so its
// local fields are the Jakarta date and time.
export default function HeaderClock() {
  const { serverTime } = useServerTime();
  const { t, locale } = useI18n();
  const [time, setTime] = useState<Date>();

  useEffect(() => {
    if (serverTime) {
      const firstTime = new Date();
      const tick = (): void => setTime(new Date(serverTime.getTime() + (Date.now() - firstTime.getTime())));
      tick();
      const updateTime = setInterval(tick, 1000);
      return (): void => {
        clearInterval(updateTime);
      };
    }
  }, [serverTime]);

  if (!time) return <Skeleton width={170} height={32} animation="wave" variant="rounded" />;

  const date = time.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  return (
    <Tooltip title={t('Server time, WIB (UTC+7)')}>
      <Box className="flex flex-col items-end leading-tight whitespace-nowrap select-none">
        <Box className="font-mono text-sm font-medium" sx={{ color: 'text.primary' }}>
          {convertTime(time)} WIB
        </Box>
        <Box className="text-[11px]" sx={{ color: 'text.secondary' }}>
          {date} · {t('Server time')}
        </Box>
      </Box>
    </Tooltip>
  );
}
