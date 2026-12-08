import HeaderWeatherModal from '@/components/header/HeaderWeatherModal';
import useWeather from '@/hooks/useWeather';
import {
  Cloud as CloudIcon,
  Foggy as FoggyIcon,
  Grain as HailIcon,
  WaterDrop as RainIcon,
  AcUnit as SnowIcon,
  WbSunny as SunnyIcon,
  Thunderstorm as ThunderstormIcon
} from '@mui/icons-material';
import { Box, Skeleton } from '@mui/material';
import { useState } from 'react';

const getWeatherIcon = (code: number | null | undefined) => {
  if (code == null) return <ThunderstormIcon sx={{ fontSize: 14 }} />;
  if (code === 0) return <SunnyIcon sx={{ fontSize: 14 }} />;
  if (code <= 3) return <CloudIcon sx={{ fontSize: 14 }} />;
  if (code <= 48) return <FoggyIcon sx={{ fontSize: 14 }} />;
  if (code <= 67) return <RainIcon sx={{ fontSize: 14 }} />;
  if (code <= 77) return <SnowIcon sx={{ fontSize: 14 }} />;
  if (code <= 82) return <HailIcon sx={{ fontSize: 14 }} />;
  if (code <= 86) return <SnowIcon sx={{ fontSize: 14 }} />;
  return <ThunderstormIcon sx={{ fontSize: 14 }} />;
};

export default function HeaderWeather() {
  const { weather } = useWeather();

  const [isOpenModal, setIsOpenModal] = useState<boolean>(false);
  const handleOpenModal = () => {
    if (weather) {
      setIsOpenModal(true);
    }
  };
  const handleCloseModal = () => setIsOpenModal(false);

  return (
    <>
      <Box
        role="button"
        tabIndex={0}
        aria-label="View weather details"
        className={`flex items-center gap-1 text-sm font-semibold ${weather ? 'cursor-pointer transition-opacity hover:opacity-70' : ''}`}
        sx={{ color: 'text.primary' }}
        onClick={handleOpenModal}
        onKeyDown={(event): void => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleOpenModal();
          }
        }}
      >
        {weather ? (
          <>
            <Box className="h-fit pb-0.5">
              {getWeatherIcon(weather.weatherCode)}
            </Box>
            <Box className="whitespace-nowrap">
              {Math.round(weather.temperature ?? 0)}°C &#8226;
            </Box>
          </>
        ) : (
          <Skeleton width={70} height={20} animation="wave" variant="rounded" />
        )}
      </Box>
      <HeaderWeatherModal
        weather={weather}
        isOpenModal={isOpenModal}
        handleClose={handleCloseModal}
      />
    </>
  );
}
