import { useI18n } from '@/i18n';
import { TextField } from '@mui/material';
import { ChangeEvent, KeyboardEvent } from 'react';

interface CustomTextFieldProps {
  label?: string;
  name?: string;
  value?: string;
  placeholder?: string;
  multiline?: boolean;
  type?: 'text' | 'number' | 'password';
  color?: 'primary' | 'secondary';
  variant?: 'outlined' | 'standard' | 'filled';
  size?: 'small' | 'medium';
  isAutoFocus?: boolean;
  isRequired?: boolean;
  isReadOnly?: boolean;
  error?: boolean;
  helperText?: string;
  handleChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  handleKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}

export default function CustomTextField(props: CustomTextFieldProps) {
  const { t } = useI18n();
  return (
    <TextField
      fullWidth
      label={typeof props.label === 'string' ? t(props.label) : props.label}
      name={props.name}
      value={props.value}
      placeholder={typeof props.placeholder === 'string' ? t(props.placeholder) : props.placeholder}
      multiline={props.multiline ?? false}
      minRows={props.multiline ? 4 : 0}
      maxRows={15}
      slotProps={props.multiline ? { htmlInput: { rows: 4 } } : undefined}
      type={props.type ?? 'text'}
      color={props.color ?? 'primary'}
      variant={props.variant ?? 'outlined'}
      size={props.size ?? 'medium'}
      autoFocus={props.isAutoFocus ?? false}
      required={props.isRequired ?? false}
      disabled={props.isReadOnly ?? false}
      error={props.error ?? false}
      helperText={typeof props.helperText === 'string' ? t(props.helperText) : props.helperText}
      onChange={props.handleChange}
      onKeyDown={props.handleKeyDown}
    />
  );
}
