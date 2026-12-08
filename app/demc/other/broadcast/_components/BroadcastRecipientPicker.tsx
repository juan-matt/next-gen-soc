'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomTextField from '@/components/custom/CustomTextField';
import useCustomer from '@/hooks/useCustomer';
import { ICustomer } from '@/interfaces/core';
import { hasEmail, parseEmailList } from '@/utils/mail/recipients';
import { Close as CloseIcon } from '@mui/icons-material';
import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress
} from '@mui/material';
import { ChangeEvent, ReactElement, useState } from 'react';

export type RecipientField = 'to' | 'cc' | 'bcc';

const RECIPIENT_FIELDS: readonly RecipientField[] = ['to', 'cc', 'bcc'];

const RECIPIENT_LABELS: Record<RecipientField, string> = {
  to: 'To',
  cc: 'Cc',
  bcc: 'Bcc'
};

interface CustomerEntry {
  customer: ICustomer;
  emails: string[];
}

interface BroadcastRecipientPickerProps {
  isOpen: boolean;
  isReadOnly?: boolean;
  to: string;
  cc: string;
  bcc: string;
  handleClose: () => void;
  handleToggle: (emails: string[], field: RecipientField | null) => void;
}

export default function BroadcastRecipientPicker({
  isOpen,
  isReadOnly = false,
  to,
  cc,
  bcc,
  handleClose,
  handleToggle
}: BroadcastRecipientPickerProps): ReactElement {
  const { customers, isLoading } = useCustomer({ isFetch: isOpen });

  const [query, setQuery] = useState<string>('');

  const assigned: Record<RecipientField, string[]> = {
    to: parseEmailList(to),
    cc: parseEmailList(cc),
    bcc: parseEmailList(bcc)
  };

  const getAssignedField = (email: string): RecipientField | null =>
    RECIPIENT_FIELDS.find((field: RecipientField): boolean =>
      hasEmail(assigned[field], email)
    ) ?? null;

  // A group only shows a field as active when every email in it sits in that
  // same field.
  const getSharedField = (emails: string[]): RecipientField | null => {
    if (emails.length === 0) return null;

    const first: RecipientField | null = getAssignedField(emails[0]);
    if (!first) return null;

    return emails.every(
      (email: string): boolean => getAssignedField(email) === first
    )
      ? first
      : null;
  };

  const isMatchingQuery = (entry: CustomerEntry): boolean => {
    const keyword: string = query.trim().toLowerCase();
    if (keyword.length === 0) return true;

    return (
      (entry.customer.name ?? '').toLowerCase().includes(keyword) ||
      (entry.customer.code ?? '').toLowerCase().includes(keyword) ||
      entry.emails.some((email: string): boolean =>
        email.toLowerCase().includes(keyword)
      )
    );
  };

  const entries: CustomerEntry[] = (customers ?? [])
    .map((customer: ICustomer): CustomerEntry => ({
      customer: customer,
      emails: parseEmailList(customer.emails)
    }))
    .filter((entry: CustomerEntry): boolean => entry.emails.length > 0)
    .filter(isMatchingQuery);

  const visibleEmails: string[] = entries.flatMap(
    (entry: CustomerEntry): string[] => entry.emails
  );

  const renderFieldButtons = (
    emails: string[],
    value: RecipientField | null
  ): ReactElement => (
    <Box className="flex flex-row flex-wrap gap-1">
      {RECIPIENT_FIELDS.map((field: RecipientField): ReactElement => (
        <CustomButton
          key={field}
          label={RECIPIENT_LABELS[field]}
          fullWidth={false}
          size="small"
          color="primary"
          variant={value === field ? 'contained' : 'outlined'}
          isDisable={isReadOnly || emails.length === 0}
          handleAction={(): void =>
            handleToggle(emails, value === field ? null : field)
          }
        />
      ))}
    </Box>
  );

  return (
    <Dialog fullWidth maxWidth="md" open={isOpen} onClose={handleClose}>
      <IconButton
        onClick={handleClose}
        sx={{ position: 'absolute', top: 8, right: 8, color: 'grey.500' }}
      >
        <CloseIcon />
      </IconButton>
      <DialogTitle sx={{ pr: 6 }}>
        <Box>
          <Box>Customer Emails</Box>
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            To {assigned.to.length} · Cc {assigned.cc.length} · Bcc{' '}
            {assigned.bcc.length}
          </Box>
        </Box>
      </DialogTitle>
      <DialogContent dividers>
        <Box className="space-y-4">
          <Box className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <Box
              className="text-sm font-semibold"
              sx={{ color: 'text.primary' }}
            >
              Customers ({entries.length})
            </Box>
            <Box className="w-full sm:w-64">
              <CustomTextField
                label="Search"
                name="broadcast_customer_search"
                size="small"
                value={query}
                placeholder="Customer name, code, or email"
                handleChange={(event: ChangeEvent<HTMLInputElement>): void =>
                  setQuery(event.target.value)
                }
              />
            </Box>
          </Box>

          {isLoading && (
            <Box className="space-y-2">
              <LinearProgress />
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                Loading customers...
              </Box>
            </Box>
          )}

          {!isLoading && entries.length === 0 && (
            <Box
              className="rounded-md border border-dashed p-4 text-center text-sm"
              sx={{ borderColor: 'divider', color: 'text.secondary' }}
            >
              No customer with a registered email matches this search.
            </Box>
          )}

          {!isLoading && entries.length > 0 && (
            <Box
              className="flex flex-col justify-between gap-2 rounded-md border p-3 sm:flex-row sm:items-center"
              sx={{ borderColor: 'divider' }}
            >
              <Box>
                <Box
                  className="text-sm font-semibold"
                  sx={{ color: 'text.primary' }}
                >
                  Select All Customers
                </Box>
                <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                  {visibleEmails.length} email(s) across {entries.length}{' '}
                  customer(s)
                  {query.trim().length > 0 ? ' matching this search' : ''}
                </Box>
              </Box>
              <Box className="flex flex-row flex-wrap items-center gap-1">
                {renderFieldButtons(
                  visibleEmails,
                  getSharedField(visibleEmails)
                )}
                <CustomButton
                  label="Clear"
                  fullWidth={false}
                  size="small"
                  color="error"
                  variant="outlined"
                  isDisable={isReadOnly}
                  handleAction={(): void => handleToggle(visibleEmails, null)}
                />
              </Box>
            </Box>
          )}

          {!isLoading && entries.length > 0 && (
            <Box className="space-y-3">
              {entries.map((entry: CustomerEntry): ReactElement => (
                <Box
                  key={entry.customer.id}
                  className="space-y-2 rounded-md border p-3"
                  sx={{ borderColor: 'divider' }}
                >
                  <Box className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <Box>
                      <Box
                        className="text-sm font-semibold"
                        sx={{ color: 'text.primary' }}
                      >
                        {entry.customer.name}
                      </Box>
                      <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                        {entry.customer.code} · {entry.emails.length} email(s)
                      </Box>
                    </Box>
                    {entry.emails.length > 1 &&
                      renderFieldButtons(
                        entry.emails,
                        getSharedField(entry.emails)
                      )}
                  </Box>

                  <Box className="space-y-1">
                    {entry.emails.map((email: string): ReactElement => (
                      <Box
                        key={email}
                        className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center"
                      >
                        <Box className="text-sm break-all">{email}</Box>
                        {renderFieldButtons([email], getAssignedField(email))}
                      </Box>
                    ))}
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </Box>
      </DialogContent>
    </Dialog>
  );
}
