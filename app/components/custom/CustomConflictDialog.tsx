import CustomButton from '@/components/custom/CustomButton';
import { Close as CloseIcon } from '@mui/icons-material';
import {
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton
} from '@mui/material';
import { diffLines } from 'diff';

interface DiffLine {
  text: string;
  type: 'normal' | 'added' | 'removed' | 'empty';
}

const DIFF_STYLE: Record<DiffLine['type'], { bg: string; prefix: string }> = {
  normal: { bg: 'transparent', prefix: '  ' },
  added: { bg: 'rgba(46,160,67,0.2)', prefix: '+ ' },
  removed: { bg: 'rgba(229,72,77,0.2)', prefix: '- ' },
  empty: { bg: 'rgba(127,140,160,0.12)', prefix: '  ' }
};

function splitText(text: string): string[] {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

const buildDiff = (leftContent: string, rightContent: string) => {
  const left: DiffLine[] = [];
  const right: DiffLine[] = [];

  const normalize = (text: string) =>
    text
      .replace(/\r/g, '')
      .split('\n')
      .map((line): string => line.trimEnd())
      .join('\n')
      .trim();

  const changes = diffLines(normalize(leftContent), normalize(rightContent));
  for (let index = 0; index < changes.length; index++) {
    const change = changes[index];

    if (!change.added && !change.removed) {
      splitText(change.value).forEach((line): void => {
        left.push({ text: line, type: 'normal' });
        right.push({ text: line, type: 'normal' });
      });
      continue;
    }

    if (change.removed) {
      const removedLines = splitText(change.value);
      const next = changes[index + 1];
      const addedLines = next?.added ? splitText(next.value) : [];
      const maxLength = Math.max(removedLines.length, addedLines.length);

      for (let indexChange = 0; indexChange < maxLength; indexChange++) {
        left.push(
          indexChange < removedLines.length
            ? { text: removedLines[indexChange], type: 'removed' }
            : { text: '', type: 'empty' }
        );
        right.push(
          indexChange < addedLines.length
            ? { text: addedLines[indexChange], type: 'added' }
            : { text: '', type: 'empty' }
        );
      }
      if (next?.added) index++;
      continue;
    }
    splitText(change.value).forEach((line): void => {
      left.push({ text: '', type: 'empty' });
      right.push({ text: line, type: 'added' });
    });
  }
  return { left, right };
};

function DiffPane({ lines }: { lines: DiffLine[] }) {
  return (
    <Box className="flex-1 overflow-auto font-mono text-xs">
      {lines.map((line, index) => {
        const { bg, prefix } = DIFF_STYLE[line.type];
        return (
          <Box
            key={`${index}-${line.type}-${line.text.slice(0, 10)}`}
            className="flex leading-6 whitespace-pre"
            sx={{ backgroundColor: bg }}
          >
            <Box
              className="border-r pr-1 pl-2.5"
              sx={{ borderColor: 'divider' }}
            >
              {prefix}
            </Box>
            <Box className="pl-2.5">{line.text}</Box>
          </Box>
        );
      })}
    </Box>
  );
}

interface CustomConflictDialogProps {
  title: string;
  path?: string;
  leftLabel: string;
  rightLabel: string;
  leftContent?: string;
  rightContent?: string;
  conflictIndex: number;
  conflictsLength: number;
  isLoading: boolean;
  handleClose: () => Promise<void>;
  handleAction: (source: 'left' | 'right') => Promise<void>;
}

export default function CustomConflictDialog(props: CustomConflictDialogProps) {
  const { left, right } = buildDiff(
    props.leftContent ?? '',
    props.rightContent ?? ''
  );

  return (
    <Dialog open fullWidth maxWidth="xl" onClose={props.handleClose}>
      <IconButton
        aria-label="Close"
        sx={{
          position: 'absolute',
          top: 8,
          right: 8,
          color: 'grey.500'
        }}
        onClick={props.handleClose}
      >
        <CloseIcon />
      </IconButton>
      <DialogTitle sx={{ pr: 7 }}>
        <Box className="flex items-center justify-between space-x-3">
          <Box className="whitespace-nowrap">
            <Box>Sync {props.title}</Box>
            <Box className="text-sm">
              (Conflict {props.conflictIndex + 1}/{props.conflictsLength})
            </Box>
          </Box>
          {props.path && (
            <Box className="text-xs break-all">
              Path {props.title}: {props.path}
            </Box>
          )}
        </Box>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        <Box
          className="flex border-b-2 text-sm font-medium"
          sx={{ borderColor: 'divider' }}
        >
          <Box className="flex-1 px-3 py-2">{props.leftLabel}</Box>
          <Box
            className="flex-1 border-l px-3 py-2"
            sx={{ borderColor: 'divider' }}
          >
            {props.rightLabel}
          </Box>
        </Box>
        <Box className="flex" sx={{ maxHeight: '60vh', overflow: 'hidden' }}>
          <DiffPane lines={left} />
          <Divider orientation="vertical" flexItem />
          <DiffPane lines={right} />
        </Box>
      </DialogContent>
      <DialogActions className="m-3">
        <CustomButton
          label={`Override / Use ${props.leftLabel} (Left)`}
          fullWidth={false}
          color="primary"
          variant="contained"
          isLoading={props.isLoading}
          handleAction={(): Promise<void> => props.handleAction('left')}
        />
        <CustomButton
          label={`Skip / Use ${props.rightLabel} (Right)`}
          fullWidth={false}
          color="inherit"
          variant="outlined"
          isLoading={props.isLoading}
          handleAction={(): Promise<void> => props.handleAction('right')}
        />
      </DialogActions>
    </Dialog>
  );
}
