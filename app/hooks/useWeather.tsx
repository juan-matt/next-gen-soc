import { IWeather, IWeatherHourly } from '@/interfaces/core';
import { axiosWeather } from '@/utils/axios/client';
import { useEffect, useState } from 'react';
import useSWR from 'swr';

export default function useWeather() {
  const [coordinate, setCoordinate] = useState<{ lat: number; lon: number }>();

  useEffect((): void => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((position) => {
      setCoordinate({
        lat: position.coords.latitude,
        lon: position.coords.longitude
      });
    });
  }, []);

  const { data, isLoading, isValidating } = useSWR<IWeather>(
    coordinate
      ? `/forecast?latitude=${coordinate.lat}&longitude=${coordinate.lon}&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,precipitation,uv_index&hourly=temperature_2m,weather_code,precipitation_probability&daily=sunrise,sunset,precipitation_sum&timezone=auto&forecast_days=1`
      : null,
    async (key: string): Promise<IWeather> => {
      const result = (await axiosWeather.get(key)).data;
      const currentTime: string = result?.current?.time ?? '';
      const currentHourPrefix = currentTime.substring(0, 13);

      return {
        temperature: result?.current?.temperature_2m,
        apparentTemperature: result?.current?.apparent_temperature,
        weatherCode: result?.current?.weather_code,
        humidity: result?.current?.relative_humidity_2m,
        precipitation: result?.daily?.precipitation_probability_max?.[0],
        uvIndex: result?.current?.uv_index,
        sunrise: result?.daily?.sunrise?.[0],
        sunset: result?.daily?.sunset?.[0],
        hourly: result?.hourly?.time
          ?.map((time: string, index: number): IWeatherHourly => ({
            time,
            temperature: result?.hourly?.temperature_2m?.[index],
            weatherCode: result?.hourly?.weather_code?.[index],
            precipitationProbability:
              result?.hourly?.precipitation_probability?.[index]
          }))
          ?.filter(
            (hourlyEntry: IWeatherHourly): boolean =>
              !!hourlyEntry.time &&
              hourlyEntry.time >= `${currentHourPrefix}:00`
          )
      };
    },
    { refreshInterval: 600_000 }
  );

  return {
    weather: data,
    isLoading: isLoading || !coordinate,
    isValidating
  };
}
