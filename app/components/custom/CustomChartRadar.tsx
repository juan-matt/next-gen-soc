import { useTheme } from '@mui/material/styles';
import { RadarChart } from '@mui/x-charts/RadarChart';

interface CustomChartRadarProps {
  id?: string;
  divisions?: number;
  seriesData: number[];
  radarMetrics: string[];
}

export default function CustomChartRadar(props: CustomChartRadarProps) {
  const theme = useTheme();
  const rawMax = Math.max(0, ...props.seriesData);
  const dynamicMax = Math.max(10, Math.ceil((rawMax * 1.1) / 5) * 5);

  return (
    <RadarChart
      height={420}
      margin={{ top: 40, right: 80, bottom: 40, left: 80 }}
      stripeColor={null}
      id={props.id}
      divisions={props.divisions ?? 5}
      series={[
        {
          fillArea: true,
          color: theme.palette.primary.main,
          data: props.seriesData
        }
      ]}
      radar={{
        max: dynamicMax,
        metrics: props.radarMetrics
      }}
      sx={{ backgroundColor: 'background.paper' }}
    />
  );
}
