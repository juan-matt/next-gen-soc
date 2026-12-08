import { useI18n } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import { WarningRounded as WarningIcon } from '@mui/icons-material';
import {
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle
} from '@mui/material';

interface CustomConfirmationDialogProps {
  name: string;
  isOpenDialog: boolean;
  isLoading: boolean;
  handleClose: () => void;
  handleAction: () => void | Promise<void>;
}

export default function CustomConfirmationDialog(
  props: CustomConfirmationDialogProps
) {
  const { t } = useI18n();
  return (
    <Dialog
      keepMounted
      open={props.isOpenDialog}
      className="select-none"
      onClose={props.handleClose}
    >
      <DialogTitle
        className="mx-10 mt-10 max-w-[400px] min-w-fit sm:mx-0 sm:max-w-full sm:min-w-[400px]"
        sx={{ paddingBottom: 0 }}
      >
        <Box className="relative flex items-center">
          <Box className="mr-2">
            <WarningIcon color="error" sx={{ fontSize: '90px' }} />
          </Box>
          <Box color="error.main">
            <Box className="font-bold">{t('Confirmation')}</Box>
            <Box>{props.name}</Box>
          </Box>
        </Box>
      </DialogTitle>
      <DialogContent className="ml-2" sx={{ paddingBottom: 1 }}>
        <Box className="text-lg font-semibold">
          {t('Are you sure you want to proceed?')}
        </Box>
        <Box className="mt-0.5 text-sm">
          {t('This action is irreversible and cannot be undone.')}
        </Box>
      </DialogContent>
      <DialogActions className="mx-5 mb-5">
        <CustomButton
          label="Proceed"
          color="error"
          isLoading={props.isLoading}
          handleAction={props.handleAction}
        />
      </DialogActions>
    </Dialog>
  );
}
