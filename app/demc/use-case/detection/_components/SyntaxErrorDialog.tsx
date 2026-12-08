'use client';

import {
  Close as CloseIcon,
  WarningAmberRounded as WarningIcon
} from '@mui/icons-material';
import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton
} from '@mui/material';
import { ReactElement } from 'react';

interface SyntaxErrorDialogProps {
  open: boolean;
  diagnostics: Record<string, any>[];
  onClose: () => void;
}

export const formatDiagnostics = (
  diagnostics: Record<string, any>[],
  fallbackMessage: string
): Record<string, any>[] =>
  diagnostics.length > 0
    ? diagnostics
    : [
        {
          severity: 'ERROR',
          message: fallbackMessage || 'Rule validation failed without details.'
        }
      ];

export default function SyntaxErrorDialog({
  open,
  diagnostics,
  onClose
}: SyntaxErrorDialogProps): ReactElement {
  return (
    <Dialog
      fullWidth
      keepMounted
      maxWidth="md"
      open={open}
      onClose={onClose}
      className="select-none"
    >
      <IconButton
        onClick={onClose}
        sx={{ position: 'absolute', top: 8, right: 8, color: 'grey.500' }}
      >
        <CloseIcon />
      </IconButton>
      <DialogTitle sx={{ paddingBottom: 0, pr: 6 }}>
        <Box className="flex items-start gap-3">
          <WarningIcon color="error" sx={{ fontSize: 48 }} />
          <Box>
            <Box className="font-bold">YARA-L Syntax Error</Box>
            <Box className="text-sm">
              The rule cannot be saved because it contains a syntax error.
              Please fix the issue and try again.
            </Box>
          </Box>
        </Box>
      </DialogTitle>
      <DialogContent dividers sx={{ mt: 2 }}>
        <Box className="space-y-2">
          {diagnostics.map(
            (diagnostic: Record<string, any>, index: number): ReactElement => (
              <Box
                key={index}
                className="rounded-md border p-3"
                sx={{ borderColor: 'error.main' }}
              >
                <Box className="mb-1 flex items-center gap-2">
                  <Box
                    className="rounded px-2 py-0.5 text-xs font-semibold text-white"
                    sx={{ backgroundColor: 'error.main' }}
                  >
                    {diagnostic.severity ?? 'ERROR'}
                  </Box>
                  {diagnostic.position && (
                    <Box
                      className="font-mono text-xs"
                      sx={{ color: 'text.secondary' }}
                    >
                      Line {diagnostic.position.startLine ?? '?'}, Col{' '}
                      {diagnostic.position.startColumn ?? '?'}
                    </Box>
                  )}
                </Box>
                <Box className="font-mono text-sm break-words">
                  {diagnostic.message ?? 'Unknown error'}
                </Box>
              </Box>
            )
          )}
        </Box>
      </DialogContent>
    </Dialog>
  );
}
