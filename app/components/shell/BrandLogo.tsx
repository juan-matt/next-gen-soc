import { Box } from '@mui/material';
import { ReactElement } from 'react';

// AgenticSOC mark: a rounded tile with a signal line.
export function BrandMark(props: { size?: number }): ReactElement {
  const size = props.size ?? 32;
  return (
    <Box
      component="svg"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      sx={{ flexShrink: 0, color: 'primary.main' }}
    >
      <rect x="1" y="1" width="30" height="30" rx="8" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7 17h4l3-7 4 13 3-6h4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </Box>
  );
}

export default function BrandLogo(props: { size?: number; hideText?: boolean }): ReactElement {
  const size = props.size ?? 32;
  return (
    <Box className="flex items-center gap-2.5 select-none" aria-label="AgenticSOC">
      <BrandMark size={size} />
      {props.hideText ? null : (
        <Box
          className="font-heading leading-none font-bold whitespace-nowrap"
          sx={{ fontSize: Math.round(size * 0.58), color: 'text.primary' }}
        >
          Agentic
          <Box component="span" sx={{ color: 'primary.main' }}>
            SOC
          </Box>
        </Box>
      )}
    </Box>
  );
}
