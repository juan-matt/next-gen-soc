'use client';

// Threat model versions: the version picker, the "Refine threat model" dialog
// (new internal information -> new version), and "What changed".

import CustomButton from '@/components/custom/CustomButton';
import { fmtDate, JobStatusChip } from '@/components/threat-intel/TiShared';
import { ITiDemoPreset, ITiThreatModel, useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { IProfileChanges, PROFILE_SECTIONS } from '@/utils/threat-profile-types';
import { AttachFile as AttachIcon, Close as CloseIcon, ExpandMore as MoreIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Menu,
  Paper,
  TextField
} from '@mui/material';
import Link from 'next/link';
import { ChangeEvent, ReactElement, useState } from 'react';

const MAX_TOTAL = 8 * 1024 * 1024;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.drawio,.svg,.html';
const fmtSize = (bytes: number): string => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

export function VersionMenu(props: { model: ITiThreatModel }): ReactElement | null {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const versions = props.model.versions ?? [];
  if (versions.length < 2) return null;
  return (
    <>
      <Button size="small" variant="outlined" endIcon={<MoreIcon />} onClick={(e): void => setAnchor(e.currentTarget)} sx={{ textTransform: 'none' }}>
        Version {props.model.version} of {versions.length}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={(): void => setAnchor(null)} slotProps={{ paper: { sx: { maxWidth: 460 } } }}>
        <Box className="px-4 pt-1 pb-2 text-sm font-semibold">Versions</Box>
        {[...versions].reverse().map((v) => {
          const current = v.id === props.model.id;
          return (
            <Box key={v.id} className="px-4 py-2" sx={{ borderTop: 1, borderColor: 'divider', bgcolor: current ? 'action.selected' : undefined }}>
              <Box className="flex items-center gap-2 text-sm">
                <b>Version {v.version}</b>
                {v.mode ? <span>· {v.mode === 'full' ? 'redrafted in full' : 'refined'}</span> : null}
                {v.status !== 'done' ? <JobStatusChip status={v.status} error={null} /> : null}
                <Box className="flex-1" />
                {current ? (
                  <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                    This version
                  </Box>
                ) : (
                  <Link href={`/demc/threat-intel/modelling/${v.id}`} className="text-xs font-semibold underline" onClick={(): void => setAnchor(null)}>
                    Open
                  </Link>
                )}
              </Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {fmtDate(v.createdAt)}
                {v.by ? ` · started by ${v.by}` : ''}
              </Box>
              {v.changed.length || v.addedFiles.length || v.note ? (
                <Box className="mt-0.5 text-xs" sx={{ color: 'text.secondary' }}>
                  {v.changed.length ? `Changed: ${v.changed.join(', ')}` : ''}
                  {v.addedFiles.length || v.note ? ` · Added: ${[...v.addedFiles, ...(v.note ? ['a note'] : [])].join(', ')}` : ''}
                </Box>
              ) : null}
            </Box>
          );
        })}
      </Menu>
    </>
  );
}

export function RefineDialog(props: { open: boolean; onClose: () => void; model: ITiThreatModel; onStarted: (id: string) => void }): ReactElement {
  const { run, isAction } = useTiAction();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [searchWeb, setSearchWeb] = useState(false);
  const presets = useTiData<ITiDemoPreset[]>(props.model.demoPreset ? '/api/threat-model/demo-presets' : null).data ?? [];
  const preset = presets.find((p) => p.key === props.model.demoPreset);
  const total = files.reduce((s, f) => s + f.size, 0);

  const addFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    setFiles([...files, ...Array.from(event.target.files ?? [])].slice(0, 10));
    event.target.value = '';
  };
  const usePrepared = async (): Promise<void> => {
    if (!preset) return;
    setNote(preset.refine.note);
    const loaded = await Promise.all(
      preset.refine.files.map(async (f) => {
        const blob = await (await fetch(f.url)).blob();
        return new File([blob], f.name, { type: blob.type || 'image/png' });
      })
    );
    setFiles(loaded);
  };
  const submit = async (mode: 'refine' | 'full'): Promise<void> => {
    const body = new FormData();
    body.append('note', note);
    body.append('searchWeb', String(searchWeb));
    body.append('mode', mode);
    files.forEach((f) => body.append('files', f, f.name));
    const response = await run<{ id: string }>('post', `/api/threat-model/refine/${props.model.id}`, body, 'Uploading...', { multipart: true });
    if (response.isSuccess && response.data) {
      setFiles([]);
      setNote('');
      props.onStarted(response.data.id);
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Refine threat model</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-1">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            Share internal information from onboarding: network diagrams, the crown jewels and systems exposed to the internet, and the detections the client already has. The AI reassesses the threat model with it and saves a new version; it rewrites only the sections the new information changes, and redraws the attack map when a diagram is added.
          </Box>
          {preset ? (
            <Alert
              severity="success"
              action={
                <Button color="inherit" size="small" onClick={(): void => void usePrepared()}>
                  Use it
                </Button>
              }
            >
              Demo: a prepared update is ready (network diagram rev 3 with a new distribution centre, and a note). Version 2 appears in about 15 seconds.
            </Alert>
          ) : null}
          <Box>
            <Box className="mb-1 text-sm font-bold">Files (optional)</Box>
            <Box className="flex flex-wrap items-center gap-2">
              <CustomButton label="Choose files" variant="outlined" fullWidth={false} startIcon={<AttachIcon />} handleAction={(): void => document.getElementById('tm-refine-files')?.click()} />
              <input id="tm-refine-files" type="file" multiple hidden accept={ACCEPT} onChange={addFiles} />
              {files.map((f, i) => (
                <Chip key={`${f.name}-${i}`} label={`${f.name} (${fmtSize(f.size)})`} onDelete={(): void => setFiles(files.filter((_x, j) => j !== i))} deleteIcon={<CloseIcon />} />
              ))}
            </Box>
            <Box className="mt-1 text-xs" sx={{ color: 'text.secondary' }}>
              Diagrams (PNG, JPEG, PDF, draw.io), asset or crown jewel lists, exposed systems, detection lists (CSV, TXT, JSON). Up to 10 files, 8 MB in all.
            </Box>
            {total > MAX_TOTAL ? <Alert severity="error" className="mt-2">Files are {fmtSize(total)} in total; the limit is 8 MB.</Alert> : null}
          </Box>
          <TextField
            fullWidth
            multiline
            minRows={3}
            label="What is new? (optional)"
            value={note}
            onChange={(e): void => setNote(e.target.value)}
            helperText={`What changed at ${props.model.company}, in your own words: a new system or site, an incident, detections already in place.`}
          />
          <Box>
            <FormControlLabel control={<Checkbox checked={searchWeb} onChange={(e): void => setSearchWeb(e.target.checked)} />} label="Search the web again" />
            <Box className="ml-8 text-xs" sx={{ color: 'text.secondary' }}>
              Sends only the company&apos;s name, website, sector and countries to the web search. Your note and files are not sent.
            </Box>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions className="flex-wrap">
        <Button size="small" onClick={(): void => void submit('full')} disabled={isAction || total > MAX_TOTAL} sx={{ textTransform: 'none', mr: 'auto' }}>
          Redraft in full
        </Button>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton
          label="Refine"
          fullWidth={false}
          isLoading={isAction}
          isDisable={total > MAX_TOTAL || (!files.length && !note.trim() && !searchWeb)}
          handleAction={(): Promise<void> => submit('refine')}
        />
      </DialogActions>
    </Dialog>
  );
}

export function ChangesPanel(props: { changes: IProfileChanges; version: number }): ReactElement {
  const c = props.changes;
  const [open, setOpen] = useState(true);
  const total = c.sections.reduce((acc, s) => ({ added: acc.added + s.added, updated: acc.updated + s.updated, removed: acc.removed + s.removed, unchanged: acc.unchanged + s.unchanged }), { added: 0, updated: 0, removed: 0, unchanged: 0 });
  const counts = (x: { added: number; updated: number; removed: number; unchanged: number }): string =>
    [x.added && `${x.added} row${x.added === 1 ? '' : 's'} added`, x.updated && `${x.updated} updated`, x.removed && `${x.removed} removed`, x.unchanged && `${x.unchanged} unchanged`].filter(Boolean).join(' · ');
  const sectionCount = c.sections.filter((s) => s.key !== 'attackMap').length;
  const added = [...c.addedFiles, ...(c.note ? ['a note'] : [])];
  return (
    <Paper variant="outlined" className="p-4" sx={{ borderRadius: 3 }}>
      <Box className="flex flex-wrap items-center gap-2 text-sm">
        <Box className="font-semibold">What changed in version {props.version}</Box>
        <Box sx={{ color: 'text.secondary' }}>
          {c.mode === 'full' ? 'Redrafted in full · ' : ''}
          {sectionCount} of {PROFILE_SECTIONS.length} sections changed{c.sections.some((s) => s.key === 'attackMap') ? ' · attack map redrawn' : ''}
          {added.length ? ` · Added: ${added.join(', ')}` : ''}
        </Box>
        <Box className="flex-1" />
        <Button size="small" onClick={(): void => setOpen(!open)} sx={{ textTransform: 'none' }}>
          {open ? 'Hide details' : 'Show details'}
        </Button>
      </Box>
      {open ? (
        <Box className="mt-3 space-y-3">
          {c.sections.map((s) => (
            <Box key={s.key}>
              <Box className="text-sm">
                <b>{s.label}</b>: {s.summary}
              </Box>
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {s.key === 'attackMap' ? `${s.added} system(s) added · ${s.removed} removed · ${s.unchanged} unchanged` : counts(s)}
              </Box>
            </Box>
          ))}
          <Box className="text-sm">In the sections that changed: {counts(total) || 'no rows'}.</Box>
          {c.unchanged.length ? (
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              Unchanged: {c.unchanged.join(', ')}
            </Box>
          ) : null}
        </Box>
      ) : null}
    </Paper>
  );
}
