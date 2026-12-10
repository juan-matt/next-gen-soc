import { Box, Button } from '@mui/material';
import Image from 'next/image';

interface CustomButtonLoginProps {
  isLoading: boolean;
  handleLogin: () => void;
}

export default function CustomButtonLogin(props: CustomButtonLoginProps) {
  return (
    <Button
      fullWidth
      type="submit"
      variant="contained"
      loading={props.isLoading}
      startIcon={
        <Image
          src="/microsoft.png"
          alt="Microsoft logo"
          width={20}
          height={20}
          priority
        />
      }
      sx={{ minHeight: 44 }}
      onClick={props.handleLogin}
    >
      <Box>Login with Microsoft</Box>
    </Button>
  );
}
