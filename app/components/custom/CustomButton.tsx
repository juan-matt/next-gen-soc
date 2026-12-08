import { useI18n } from '@/i18n';
import { Button } from '@mui/material';
import { ReactNode } from 'react';

interface CustomButtonProps {
  label: string;
  fullWidth?: boolean;
  type?: 'button' | 'submit';
  color?: 'inherit' | 'error' | 'primary' | 'success' | 'warning' | 'secondary';
  variant?: 'text' | 'outlined' | 'contained';
  size?: 'small' | 'medium' | 'large';
  isLoading?: boolean;
  isDisable?: boolean;
  startIcon?: ReactNode;
  sxHeightTall?: boolean;
  handleAction?: () => void | Promise<void>;
}

export default function CustomButton(props: CustomButtonProps) {
  const { t } = useI18n();
  const isIconOnly = props.label === '';

  return (
    <Button
      fullWidth={props.fullWidth ?? true}
      type={props.type ?? 'button'}
      color={props.color ?? 'secondary'}
      variant={props.variant ?? 'contained'}
      size={props.size ?? 'medium'}
      loading={props.isLoading}
      disabled={props.isDisable}
      startIcon={props.startIcon}
      sx={{
        minHeight: props.sxHeightTall ? 56 : 40,
        ...(isIconOnly && { '& .MuiButton-startIcon': { mx: 0 } })
      }}
      onClick={props.handleAction}
    >
      {typeof props.label === 'string' ? t(props.label) : props.label}
    </Button>
  );
}
