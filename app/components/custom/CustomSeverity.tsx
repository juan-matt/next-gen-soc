import { labelCase } from '@/utils/label-case';
import { Box } from '@mui/material';

interface CustomSeverityProps {
  severity: string;
  riskScore: number;
}

export default function CustomSeverity(props: CustomSeverityProps) {
  const classes = {
    critical: {
      bg: 'bg-severity-critical',
      border: 'border-severity-critical',
      text: 'text-severity-critical'
    },
    high: {
      bg: 'bg-severity-high',
      border: 'border-severity-high',
      text: 'text-severity-high'
    },
    medium: {
      bg: 'bg-severity-medium',
      border: 'border-severity-medium',
      text: 'text-severity-medium'
    },
    low: {
      bg: 'bg-severity-low',
      border: 'border-severity-low',
      text: 'text-severity-low'
    }
  }[props.severity]!;

  return (
    <Box
      className={`flex flex-row items-center rounded-sm border text-xs ${classes.border}`}
    >
      <Box
        className={`flex min-w-[35px] justify-center px-1.5 py-1 text-white ${classes.bg}`}
      >
        {props.riskScore}
      </Box>
      <Box
        className={`flex min-w-[70px] px-1.5 py-1 font-semibold ${classes.text}`}
      >
        {labelCase(props.severity)}
      </Box>
    </Box>
  );
}
