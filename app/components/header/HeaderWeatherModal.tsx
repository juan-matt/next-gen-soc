import { IWeather } from '@/interfaces/core';
import {
  formatWeatherHour,
  formatWeatherTime,
  getUvLabel,
  getWeatherConditionText
} from '@/utils/weather';
import {
  Close as CloseIcon,
  Cloud as CloudIcon,
  Foggy as FoggyIcon,
  Grain as HailIcon,
  Opacity as OpacityIcon,
  WaterDrop as RainIcon,
  AcUnit as SnowIcon,
  WbSunny as SunnyIcon,
  Thunderstorm as ThunderstormIcon,
  Umbrella as UmbrellaIcon,
  WbTwilight as WbTwilightIcon
} from '@mui/icons-material';
import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton
} from '@mui/material';

const getWeatherIcon = (
  code: number | null | undefined,
  isLarge: boolean = false
) => {
  if (code == null)
    return (
      <ThunderstormIcon
        sx={{ color: 'primary.main', fontSize: isLarge ? 45 : 30 }}
      />
    );
  if (code === 0)
    return (
      <SunnyIcon sx={{ color: 'warning.main', fontSize: isLarge ? 45 : 30 }} />
    );
  if (code <= 3)
    return (
      <CloudIcon sx={{ color: 'grey.500', fontSize: isLarge ? 45 : 30 }} />
    );
  if (code <= 48)
    return (
      <FoggyIcon sx={{ color: 'grey.500', fontSize: isLarge ? 45 : 30 }} />
    );
  if (code <= 67)
    return (
      <RainIcon sx={{ color: 'info.main', fontSize: isLarge ? 45 : 30 }} />
    );
  if (code <= 77)
    return (
      <SnowIcon sx={{ color: 'info.light', fontSize: isLarge ? 45 : 30 }} />
    );
  if (code <= 82)
    return (
      <HailIcon sx={{ color: 'info.main', fontSize: isLarge ? 45 : 30 }} />
    );
  if (code <= 86)
    return (
      <SnowIcon sx={{ color: 'info.light', fontSize: isLarge ? 45 : 30 }} />
    );
  return (
    <ThunderstormIcon
      sx={{ color: 'primary.main', fontSize: isLarge ? 45 : 30 }}
    />
  );
};

interface HeaderWeatherModalProps {
  weather: IWeather | undefined;
  isOpenModal: boolean;
  handleClose: () => void;
}

export default function HeaderWeatherModal(props: HeaderWeatherModalProps) {
  return (
    <Dialog
      fullWidth
      maxWidth="md"
      open={props.isOpenModal}
      className="select-none"
      onClose={props.handleClose}
    >
      <IconButton
        aria-label="Close"
        sx={{ position: 'absolute', top: 8, right: 8, color: 'grey.500' }}
        onClick={props.handleClose}
      >
        <CloseIcon />
      </IconButton>
      <DialogTitle>
        <Box className="flex flex-col gap-1">
          <Box className="text-sm font-bold uppercase">Current Weather</Box>
          <Box className="flex items-center gap-2">
            <Box className="text-5xl font-bold">
              {getWeatherIcon(props.weather?.weatherCode ?? 0, true)}
            </Box>
            <Box className="text-5xl font-semibold">
              {Math.round(props.weather?.temperature ?? 0)}°
            </Box>
            <Box className="flex flex-col">
              <Box className="text-sm font-semibold">
                {getWeatherConditionText(props.weather?.weatherCode)}
              </Box>
              <Box className="text-sm">
                Feels like {Math.round(props.weather?.apparentTemperature ?? 0)}
                °
              </Box>
            </Box>
          </Box>
        </Box>
      </DialogTitle>
      <DialogContent>
        <Box className="pt-2 pb-4">
          <Box className="mb-2 text-sm font-semibold uppercase">
            Hourly Forecast
          </Box>
          <Box className="flex gap-2 overflow-x-auto">
            {props.weather?.hourly?.map((hourly, index) => (
              <Box
                key={hourly.time ?? index}
                className="flex min-w-[90px] flex-col items-center rounded-xl border px-3 py-3"
                sx={{
                  backgroundColor: 'action.hover',
                  borderColor: 'divider'
                }}
              >
                <Box className="mb-2 text-sm">
                  {formatWeatherHour(hourly.time, index === 0)}
                </Box>
                {getWeatherIcon(hourly.weatherCode)}
                <Box className="text-sm font-semibold">
                  {Math.round(hourly.temperature ?? 0)}°
                </Box>
                <Box
                  className="mt-1 flex items-center gap-0.5 text-xs font-medium"
                  sx={{ color: 'info.main' }}
                >
                  <OpacityIcon sx={{ fontSize: 14 }} />
                  {hourly.precipitationProbability ?? 0}%
                </Box>
              </Box>
            ))}
          </Box>
        </Box>
        <Box className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Box
            className="flex flex-col gap-1 rounded-xl border p-3"
            sx={{
              backgroundColor: 'action.hover',
              borderColor: 'divider'
            }}
          >
            <Box className="flex items-center gap-1 text-xs font-semibold uppercase">
              <RainIcon sx={{ fontSize: 14 }} /> Humidity
            </Box>
            <Box className="text-xl font-bold">
              {props.weather?.humidity ?? '-'}%
            </Box>
          </Box>
          <Box
            className="flex flex-col gap-1 rounded-xl border p-3"
            sx={{
              backgroundColor: 'action.hover',
              borderColor: 'divider'
            }}
          >
            <Box className="flex items-center gap-1 text-xs font-semibold uppercase">
              <SunnyIcon sx={{ fontSize: 14 }} /> UV Index
            </Box>
            <Box className="text-xl font-bold">
              {props.weather?.uvIndex == null
                ? '-'
                : Math.round(props.weather.uvIndex)}
            </Box>
            <Box className="text-xs" sx={{ color: 'text.secondary' }}>
              {getUvLabel(props.weather?.uvIndex)}
            </Box>
          </Box>
          <Box
            className="flex flex-col gap-1 rounded-xl border p-3"
            sx={{
              backgroundColor: 'action.hover',
              borderColor: 'divider'
            }}
          >
            <Box className="flex items-center gap-1 text-xs font-semibold uppercase">
              <UmbrellaIcon sx={{ fontSize: 14 }} /> Raining Chance
            </Box>
            <Box className="text-xl font-bold">
              {props.weather?.precipitation ?? 0}%
            </Box>
          </Box>
          <Box
            className="flex flex-col gap-1 rounded-xl border p-3"
            sx={{
              backgroundColor: 'action.hover',
              borderColor: 'divider'
            }}
          >
            <Box className="flex items-center gap-1 text-xs font-semibold uppercase">
              <WbTwilightIcon sx={{ fontSize: 14 }} /> Sun
            </Box>
            <Box className="text-sm font-bold">
              ↑ {formatWeatherTime(props.weather?.sunrise)}
            </Box>
            <Box className="text-sm font-bold">
              ↓ {formatWeatherTime(props.weather?.sunset)}
            </Box>
          </Box>
        </Box>
      </DialogContent>
    </Dialog>
  );
}
