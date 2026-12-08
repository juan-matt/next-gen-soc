export const getWeatherConditionText = (
  code: number | null | undefined
): string => {
  if (code == null) return '-';
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rainy';
  if (code <= 77) return 'Snowy';
  if (code <= 82) return 'Rain Showers';
  if (code <= 86) return 'Snow Showers';
  return 'Thunderstorm';
};

export const getUvLabel = (code: number | null | undefined): string => {
  if (code == null) return '-';
  if (code < 3) return 'Low';
  if (code < 6) return 'Moderate';
  if (code < 8) return 'High';
  if (code < 11) return 'Very High';
  return 'Extreme';
};

export const formatWeatherHour = (
  time: string | null | undefined,
  isFirst: boolean
): string => {
  if (!time) return '-';
  if (isFirst) return 'Now';
  const hour: number = parseInt(time.split('T')[1].split(':')[0], 10);
  return `${hour.toString().padStart(2, '0')}:00`;
};

export const formatWeatherTime = (time: string | null | undefined): string => {
  if (!time) return '-';
  const [hourStr, minuteStr] = time.split('T')[1].split(':');
  const hour: string = hourStr.padStart(2, '0');
  const minute: string = minuteStr.padStart(2, '0');
  return `${hour}:${minute}`;
};
