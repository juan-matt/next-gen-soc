import { Box, Skeleton } from '@mui/material';

interface HeaderSessionProps {
  session: string | undefined;
}

export default function HeaderSession(props: HeaderSessionProps) {
  return (
    <Box className="flex items-center gap-2 pb-1">
      <Box
        className="text-right font-bold uppercase"
        sx={{ color: 'primary.main' }}
      >
        {!props.session ? (
          <Skeleton
            width={140}
            height={24}
            animation="wave"
            variant="rounded"
          />
        ) : (
          <Box>{props.session}</Box>
        )}
      </Box>
    </Box>
  );
}
