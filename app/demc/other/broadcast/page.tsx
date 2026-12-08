'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomButtonFile from '@/components/custom/CustomButtonFile';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomTextField from '@/components/custom/CustomTextField';
import useSession from '@/contexts/ContextSession';
import BroadcastEditor from '@/demc/other/broadcast/_components/BroadcastEditor';
import BroadcastRecipientPicker, {
  RecipientField
} from '@/demc/other/broadcast/_components/BroadcastRecipientPicker';
import useBroadcast from '@/hooks/useBroadcast';
import { IBroadcast } from '@/interfaces/core';
import {
  MAX_ATTACHMENT_COUNT,
  MAX_ATTACHMENT_TOTAL_SIZE,
  formatFileSize,
  sumAttachmentSize
} from '@/utils/mail/attachments';
import {
  MAX_BROADCAST_RECIPIENTS,
  addEmail,
  findInvalidEmail,
  parseEmailList,
  removeEmail
} from '@/utils/mail/recipients';
import {
  AttachFile as AttachFileIcon,
  Groups as GroupsIcon,
  NavigateNext as NavigateNextIcon,
  Send as SendIcon,
  Visibility as VisibilityIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle
} from '@mui/material';
import { ChangeEvent, ReactElement, useState } from 'react';

const EMPTY_FORM: IBroadcast = {
  to: '',
  cc: '',
  bcc: '',
  title: '',
  body: ''
};

export default function OtherBroadcastPage(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('broadcast.manage');
  const canPickCustomer = hasPermission('customer.view');

  const { isAction, handlePreview, handleSend } = useBroadcast();

  const [form, setForm] = useState<IBroadcast>(EMPTY_FORM);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [isOpenPicker, setIsOpenPicker] = useState<boolean>(false);
  const [isOpenDialog, setIsOpenDialog] = useState<boolean>(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [isPreviewEmpty, setIsPreviewEmpty] = useState<boolean>(false);

  const attachmentSize: number = sumAttachmentSize(
    attachments.map((file: File): number => file.size)
  );
  const isAttachmentOversized: boolean =
    attachmentSize > MAX_ATTACHMENT_TOTAL_SIZE;
  const isAttachmentOverCount: boolean =
    attachments.length > MAX_ATTACHMENT_COUNT;

  const recipients: string[] = parseEmailList(form.to);
  const carbonCopies: string[] = parseEmailList(form.cc);
  const blindCarbonCopies: string[] = parseEmailList(form.bcc);
  const invalidRecipient: string | undefined = findInvalidEmail(recipients);
  const invalidCarbonCopy: string | undefined = findInvalidEmail(carbonCopies);
  const invalidBlindCarbonCopy: string | undefined =
    findInvalidEmail(blindCarbonCopies);
  const isRecipientOverCount: boolean =
    recipients.length > MAX_BROADCAST_RECIPIENTS;
  const isCarbonCopyOverCount: boolean =
    carbonCopies.length > MAX_BROADCAST_RECIPIENTS;
  const isBlindCarbonCopyOverCount: boolean =
    blindCarbonCopies.length > MAX_BROADCAST_RECIPIENTS;

  const isReady: boolean =
    recipients.length > 0 &&
    !invalidRecipient &&
    !invalidCarbonCopy &&
    !invalidBlindCarbonCopy &&
    !isRecipientOverCount &&
    !isCarbonCopyOverCount &&
    !isBlindCarbonCopyOverCount &&
    (form.title ?? '').trim().length > 0 &&
    (form.body ?? '').trim().length > 0 &&
    !isAttachmentOversized &&
    !isAttachmentOverCount;

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };
  const handleChangeBody = (html: string): void => {
    setForm({ ...form, body: html });
  };

  // An email lives in exactly one field, so assigning it anywhere first clears
  // it from all three. A null field simply removes it.
  const handleToggleRecipient = (
    emails: string[],
    field: RecipientField | null
  ): void => {
    const next: IBroadcast = emails.reduce(
      (current: IBroadcast, email: string): IBroadcast => {
        const cleared: IBroadcast = {
          ...current,
          to: removeEmail(current.to, email),
          cc: removeEmail(current.cc, email),
          bcc: removeEmail(current.bcc, email)
        };
        if (!field) return cleared;
        return { ...cleared, [field]: addEmail(cleared[field], email) };
      },
      form
    );

    setForm(next);
  };

  const handleAddAttachments = (event: ChangeEvent<HTMLInputElement>): void => {
    const selected: File[] = Array.from(event.target.files ?? []);
    setAttachments([...attachments, ...selected]);
    event.target.value = '';
  };

  const handleRemoveAttachment = (removedIndex: number): void => {
    setAttachments(
      attachments.filter(
        (_: File, index: number): boolean => index !== removedIndex
      )
    );
  };

  const handleOpenPreview = async (): Promise<void> => {
    const preview = await handlePreview(form.body ?? '');
    if (!preview) return;
    setPreviewHtml(preview.html);
    setIsPreviewEmpty(preview.isEmpty);
  };

  const handleSendBroadcast = async (): Promise<void> => {
    const isSuccess = await handleSend(
      {
        to: form.to,
        cc: form.cc,
        bcc: form.bcc,
        title: form.title,
        body: form.body
      },
      attachments
    );
    setIsOpenDialog(false);
    if (isSuccess) {
      setForm(EMPTY_FORM);
      setAttachments([]);
    }
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Other</T></Box>
        <Box className="text-sm font-bold"><T>Broadcast</T></Box>
      </Breadcrumbs>

      <Box className="mt-4 flex flex-col space-y-4">
        <Box>
          <CustomButton
            label="Pick Customer Emails"
            variant="outlined"
            size="small"
            fullWidth={false}
            startIcon={<GroupsIcon />}
            isDisable={isAction || !canPickCustomer}
            handleAction={(): void => setIsOpenPicker(true)}
          />
          {!canPickCustomer && (
            <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
              You do not have permission to browse customer emails.
            </Box>
          )}
        </Box>
        <Box>
          <CustomTextField
            label="To"
            name="to"
            value={form.to ?? ''}
            placeholder="Separate multiple emails with a comma"
            isRequired
            isReadOnly={isAction}
            error={!!invalidRecipient || isRecipientOverCount}
            helperText={
              invalidRecipient
                ? `'${invalidRecipient}' is not a valid email.`
                : `${recipients.length}/${MAX_BROADCAST_RECIPIENTS} recipient(s)`
            }
            handleChange={handleChange}
          />
        </Box>
        <Box>
          <CustomTextField
            label="Cc"
            name="cc"
            value={form.cc ?? ''}
            placeholder="Separate multiple emails with a comma"
            isReadOnly={isAction}
            error={!!invalidCarbonCopy || isCarbonCopyOverCount}
            helperText={
              invalidCarbonCopy
                ? `'${invalidCarbonCopy}' is not a valid email.`
                : `${carbonCopies.length}/${MAX_BROADCAST_RECIPIENTS} carbon copy recipient(s)`
            }
            handleChange={handleChange}
          />
        </Box>
        <Box>
          <CustomTextField
            label="Bcc"
            name="bcc"
            value={form.bcc ?? ''}
            placeholder="Separate multiple emails with a comma"
            isReadOnly={isAction}
            error={!!invalidBlindCarbonCopy || isBlindCarbonCopyOverCount}
            helperText={
              invalidBlindCarbonCopy
                ? `'${invalidBlindCarbonCopy}' is not a valid email.`
                : `${blindCarbonCopies.length}/${MAX_BROADCAST_RECIPIENTS} blind carbon copy recipient(s)`
            }
            handleChange={handleChange}
          />
        </Box>
        <Box>
          <CustomTextField
            label="Title"
            name="title"
            value={form.title ?? ''}
            isRequired
            isReadOnly={isAction}
            handleChange={handleChange}
          />
        </Box>
        <Box>
          <Box className="mb-1 text-sm">Email</Box>
          <BroadcastEditor
            value={form.body ?? ''}
            isReadOnly={isAction}
            handleChange={handleChangeBody}
          />
        </Box>
        <Box>
          <Box className="mb-1 text-sm">Attachment</Box>
          <CustomButtonFile
            label="Add File"
            variant="outlined"
            size="small"
            fullWidth={false}
            isMultiple
            startIcon={<AttachFileIcon />}
            isDisable={isAction || !canManage}
            handleAction={handleAddAttachments}
          />
          {attachments.length > 0 && (
            <Box className="mt-2 flex flex-row flex-wrap gap-1">
              {attachments.map((file: File, index: number): ReactElement => (
                <Chip
                  key={`${file.name}-${index}`}
                  size="small"
                  label={`${file.name} (${formatFileSize(file.size)})`}
                  disabled={isAction}
                  onDelete={(): void => handleRemoveAttachment(index)}
                />
              ))}
            </Box>
          )}
          <Box
            className="mt-1 text-xs"
            sx={{
              color:
                isAttachmentOversized || isAttachmentOverCount
                  ? 'error.main'
                  : 'text.secondary'
            }}
          >
            {formatFileSize(attachmentSize)} of{' '}
            {formatFileSize(MAX_ATTACHMENT_TOTAL_SIZE)} used across{' '}
            {attachments.length}/{MAX_ATTACHMENT_COUNT} file(s)
          </Box>
        </Box>
        <Box className="flex flex-col gap-6">
          <CustomButton
            label="Preview Email"
            variant="outlined"
            startIcon={<VisibilityIcon />}
            isDisable={isAction || (form.body ?? '').trim().length === 0}
            handleAction={handleOpenPreview}
          />
          <CustomButton
            label="Send Broadcast"
            startIcon={<SendIcon />}
            isLoading={isAction}
            isDisable={!canManage || !isReady}
            handleAction={(): void => setIsOpenDialog(true)}
          />
        </Box>
        {!canManage && (
          <Box className="text-center text-xs" sx={{ color: 'text.secondary' }}>
            You do not have permission to send a broadcast.
          </Box>
        )}
      </Box>

      <BroadcastRecipientPicker
        isOpen={isOpenPicker}
        isReadOnly={isAction}
        to={form.to ?? ''}
        cc={form.cc ?? ''}
        bcc={form.bcc ?? ''}
        handleClose={(): void => setIsOpenPicker(false)}
        handleToggle={handleToggleRecipient}
      />

      <Dialog
        fullWidth
        maxWidth="md"
        open={previewHtml !== null}
        onClose={(): void => setPreviewHtml(null)}
      >
        <DialogTitle className="text-base">
          Preview — exactly what will be sent
        </DialogTitle>
        <DialogContent dividers>
          {isPreviewEmpty && (
            <Box className="mb-2 text-sm" sx={{ color: 'error.main' }}>
              Nothing here survives sanitising, so this email would be sent
              empty.
            </Box>
          )}
          <Box
            component="iframe"
            title="Broadcast preview"
            sandbox=""
            srcDoc={previewHtml ?? ''}
            sx={{ width: '100%', height: 460, border: 0 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={(): void => setPreviewHtml(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <CustomConfirmationDialog
        name={`Send broadcast to ${recipients.length} recipient(s)${
          carbonCopies.length > 0
            ? `, ${carbonCopies.length} in carbon copy`
            : ''
        }${
          blindCarbonCopies.length > 0
            ? `, ${blindCarbonCopies.length} in blind carbon copy`
            : ''
        }`}
        isOpenDialog={isOpenDialog}
        isLoading={isAction}
        handleClose={(): void => setIsOpenDialog(false)}
        handleAction={handleSendBroadcast}
      />
    </Box>
  );
}
