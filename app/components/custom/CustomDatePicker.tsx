import { useI18n } from '@/i18n';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs, { Dayjs } from 'dayjs';

interface CustomDatePickerProps {
  label?: string;
  name?: string;
  value?: Date | string | null;
  minDate?: Date | string | null;
  maxDate?: Date | string | null;
  onChange?: (date: Dayjs | null) => void;
}

export default function CustomDatePicker(props: CustomDatePickerProps) {
  const { t } = useI18n();
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <DatePicker
        label={typeof props.label === 'string' ? t(props.label) : props.label}
        name={props.name}
        value={props.value ? dayjs(props.value) : null}
        minDate={props.minDate ? dayjs(props.minDate).add(1, 'day') : undefined}
        maxDate={
          props.maxDate ? dayjs(props.maxDate).subtract(1, 'day') : undefined
        }
        slotProps={{
          textField: { fullWidth: true }
        }}
        onChange={props.onChange}
      />
    </LocalizationProvider>
  );
}
