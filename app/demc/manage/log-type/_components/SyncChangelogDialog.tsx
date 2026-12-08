'use client';

import { ISyncChangelogEntry } from '@/interfaces/core';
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

interface SyncChangelogDialogProps {
  open: boolean;
  onClose: () => void;
  data: {
    dataSourcesUpserted: number;
    logTypes: {
      added: ISyncChangelogEntry[];
      removed: ISyncChangelogEntry[];
      preserved: number;
      manualPreserved: ISyncChangelogEntry[];
    };
  } | null;
}

function EntryList(props: {
  entries: ISyncChangelogEntry[];
  strikethrough?: boolean;
}): ReactElement {
  return (
    <Box className="max-h-48 overflow-y-auto rounded border p-2">
      {props.entries.map(
        (entry: ISyncChangelogEntry, index: number): ReactElement => (
          <Box key={index} className="flex items-center gap-2 py-1 text-sm">
            <Chip
              label={entry.dsCode}
              size="small"
              variant="outlined"
              className="min-w-[80px]"
            />
            <span className="text-gray-500">{entry.dsName}</span>
            <span>→</span>
            <span
              className={`font-mono text-xs ${props.strikethrough ? 'line-through' : ''}`}
            >
              {entry.logType}
            </span>
          </Box>
        )
      )}
    </Box>
  );
}

export default function SyncChangelogDialog(
  props: SyncChangelogDialogProps
): ReactElement {
  if (!props.data) return <></>;

  const { dataSourcesUpserted, logTypes } = props.data;

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle className="flex items-center justify-between">
        <span>Sync Data Quality — Log Type Changelog</span>
        <IconButton onClick={props.onClose} size="small">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent className="space-y-3 pb-6">
        <Box className="flex flex-wrap gap-2">
          <Chip
            icon={<CheckIcon />}
            label={`${dataSourcesUpserted} data sources synced`}
            color="info"
            variant="outlined"
            size="small"
          />
          <Chip
            icon={<CheckIcon />}
            label={`${logTypes.preserved} log types unchanged`}
            variant="outlined"
            size="small"
          />
        </Box>

        {logTypes.added.length > 0 && (
          <Box>
            <Typography
              variant="subtitle2"
              className="mb-1 flex items-center gap-1"
            >
              <AddIcon fontSize="small" color="success" />
              Added ({logTypes.added.length})
            </Typography>
            <EntryList entries={logTypes.added} />
          </Box>
        )}

        {logTypes.removed.length > 0 && (
          <Box>
            <Typography
              variant="subtitle2"
              className="mb-1 flex items-center gap-1"
            >
              <RemoveIcon fontSize="small" color="error" />
              Removed ({logTypes.removed.length})
            </Typography>
            <EntryList entries={logTypes.removed} strikethrough />
          </Box>
        )}

        {logTypes.added.length === 0 && logTypes.removed.length === 0 && (
          <Typography variant="body2" className="text-gray-500 italic">
            No changes to log type mappings. Everything is up to date.
          </Typography>
        )}

        {logTypes.manualPreserved.length > 0 && (
          <Accordion disableGutters elevation={0} className="rounded border">
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Box className="flex items-center gap-2">
                <ShieldIcon fontSize="small" color="success" />
                <Typography variant="subtitle2">
                  {logTypes.manualPreserved.length} manual mappings preserved
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails className="pt-0">
              <EntryList entries={logTypes.manualPreserved} />
            </AccordionDetails>
          </Accordion>
        )}
      </DialogContent>
    </Dialog>
  );
}
