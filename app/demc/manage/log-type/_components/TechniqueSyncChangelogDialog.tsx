'use client';

import { ITechniqueSyncChangelogEntry } from '@/interfaces/core';
import {
  Add as AddIcon,
  CheckCircle as CheckIcon,
  Close as CloseIcon,
  ExpandMore as ExpandMoreIcon,
  Remove as RemoveIcon,
  Shield as ShieldIcon
} from '@mui/icons-material';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Typography
} from '@mui/material';
import { ReactElement } from 'react';

interface TechniqueSyncChangelogDialogProps {
  open: boolean;
  onClose: () => void;
  data: {
    added: ITechniqueSyncChangelogEntry[];
    removed: ITechniqueSyncChangelogEntry[];
    preserved: number;
    manualPreserved: ITechniqueSyncChangelogEntry[];
  } | null;
}

function EntryList(props: {
  entries: ITechniqueSyncChangelogEntry[];
  strikethrough?: boolean;
}): ReactElement {
  return (
    <Box className="max-h-48 overflow-y-auto rounded border p-2">
      {props.entries.map(
        (entry: ITechniqueSyncChangelogEntry, index: number): ReactElement => (
          <Box key={index} className="flex items-center gap-2 py-1 text-sm">
            <Chip
              label={entry.dsCode}
              size="small"
              variant="outlined"
              className="min-w-[80px]"
            />
            <span className="text-gray-500">{entry.dsName}</span>
            <span>→</span>
            <Chip
              label={entry.techniqueCode}
              size="small"
              variant="outlined"
              color={props.strikethrough ? 'error' : 'default'}
              className={props.strikethrough ? 'line-through' : ''}
            />
            <span
              className={`text-xs text-gray-500 ${props.strikethrough ? 'line-through' : ''}`}
            >
              {entry.techniqueName}
            </span>
          </Box>
        )
      )}
    </Box>
  );
}

export default function TechniqueSyncChangelogDialog(
  props: TechniqueSyncChangelogDialogProps
): ReactElement {
  if (!props.data) return <></>;

  const { added, removed, preserved, manualPreserved } = props.data;

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle className="flex items-center justify-between">
        <span>Sync Data Quality — Technique Changelog</span>
        <IconButton onClick={props.onClose} size="small">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent className="space-y-3 pb-6">
        <Box className="flex flex-wrap gap-2">
          <Chip
            icon={<CheckIcon />}
            label={`${preserved} technique links unchanged`}
            variant="outlined"
            size="small"
          />
        </Box>

        {added.length > 0 && (
          <Box>
            <Typography
              variant="subtitle2"
              className="mb-1 flex items-center gap-1"
            >
              <AddIcon fontSize="small" color="success" />
              Added ({added.length})
            </Typography>
            <EntryList entries={added} />
          </Box>
        )}

        {removed.length > 0 && (
          <Box>
            <Typography
              variant="subtitle2"
              className="mb-1 flex items-center gap-1"
            >
              <RemoveIcon fontSize="small" color="error" />
              Removed ({removed.length})
            </Typography>
            <EntryList entries={removed} strikethrough />
          </Box>
        )}

        {added.length === 0 && removed.length === 0 && (
          <Typography variant="body2" className="text-gray-500 italic">
            No changes to technique mappings. Everything is up to date.
          </Typography>
        )}

        {manualPreserved.length > 0 && (
          <Accordion disableGutters elevation={0} className="rounded border">
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Box className="flex items-center gap-2">
                <ShieldIcon fontSize="small" color="success" />
                <Typography variant="subtitle2">
                  {manualPreserved.length} manual mappings preserved
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails className="pt-0">
              <EntryList entries={manualPreserved} />
            </AccordionDetails>
          </Accordion>
        )}
      </DialogContent>
    </Dialog>
  );
}
