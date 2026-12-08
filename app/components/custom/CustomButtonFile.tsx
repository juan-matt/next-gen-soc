import { useI18n } from '@/i18n';
import { Button } from '@mui/material';
import { styled } from '@mui/material/styles';
import { ChangeEvent, ReactNode } from 'react';

interface CustomButtonFileProps {
  label: string;
  fullWidth?: boolean;
  color?: 'inherit' | 'error' | 'primary' | 'success' | 'warning' | 'secondary';
  variant?: 'text' | 'outlined' | 'contained';
  size?: 'small' | 'medium' | 'large';
  isLoading?: boolean;
  isDisable?: boolean;
  startIcon?: ReactNode;
  isMultiple?: boolean;
  sxHeightTall?: boolean;
  handleAction?: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
}

const VisuallyHiddenInput = styled('input')({
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
  height: 1,
  overflow: 'hidden',
  position: 'absolute',
  bottom: 0,
  left: 0,
  whiteSpace: 'nowrap',
  width: 1
});

export default function CustomButtonFile(props: CustomButtonFileProps) {
  const { t } = useI18n();
  const isIconOnly = props.label === '';

  return (
    <Button
      component="label"
      fullWidth={props.fullWidth ?? true}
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
    >
      {typeof props.label === 'string' ? t(props.label) : props.label}
      <VisuallyHiddenInput
        type="file"
        multiple={props.isMultiple ?? false}
        onChange={props.handleAction}
      />
    </Button>
  );
}
