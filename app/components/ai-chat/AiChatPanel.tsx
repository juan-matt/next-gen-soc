'use client';

import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import {
  AutoAwesome as AiIcon,
  Build as ToolIcon,
  CheckCircle as OkIcon,
  ErrorOutlined as ErrorIcon,
  Send as SendIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  IconButton,
  TextField,
  Tooltip
} from '@mui/material';
import { usePathname } from 'next/navigation';
import { KeyboardEvent, ReactElement, useEffect, useRef, useState } from 'react';

export interface IChatStepView {
  tool: string;
  label: string;
  args: Record<string, unknown>;
  ok: boolean;
  error?: string;
  ms: number;
}
export interface IChatMessageView {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  html: string | null;
  status: 'running' | 'done' | 'failed';
  error: string | null;
  provider: string | null;
  steps: IChatStepView[];
  createdAt: string;
}
export interface IChatView {
  id: string;
  title: string;
  messages: IChatMessageView[];
}
export interface IChatTools {
  provider: string | null;
  tools: { name: string; label: string; description: string }[];
}

const SUGGESTIONS: Record<'en' | 'id', string[]> = {
  en: [
    'Which clients send Windows event logs and how many assets do they have?',
    'Show the open critical cases in Google SecOps for client …',
    'Summarise the high priority threat intel articles from the last 7 days',
    'Which tenants are below their ingestion SLA target this week?'
  ],
  id: [
    'Client mana saja yang mengirim Windows event log dan berapa asset-nya?',
    'Tampilkan case critical yang masih open di Google SecOps untuk client …',
    'Ringkas artikel threat intel prioritas high 7 hari terakhir',
    'Tenant mana yang SLA ingestion-nya di bawah target minggu ini?'
  ]
};

const argsText = (args: Record<string, unknown>): string =>
  Object.entries(args)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(', ');

function Steps(props: { steps: IChatStepView[]; running: boolean }): ReactElement | null {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!props.steps.length) return null;
  const pending = props.steps.filter((s) => s.ms < 0);
  return (
    <Box className="mb-1">
      <Box
        className="flex cursor-pointer flex-wrap items-center gap-1 text-xs"
        sx={{ color: 'text.secondary' }}
        onClick={(): void => setOpen(!open)}
      >
        <ToolIcon sx={{ fontSize: 14 }} />
        {props.running && pending.length
          ? `${pending.map((s) => t(s.label)).join(', ')}...`
          : t('Used {count} data source(s)', { count: props.steps.length })}
        <span className="underline">{t(open ? 'hide' : 'details')}</span>
      </Box>
      {open ? (
        <Box className="mt-1 space-y-0.5 pl-1 text-xs" sx={{ color: 'text.secondary' }}>
          {props.steps.map((step, index) => (
            <Box key={index} className="flex items-start gap-1">
              {step.ms < 0 ? (
                <CircularProgress size={10} className="mt-0.5" />
              ) : step.ok ? (
                <OkIcon color="success" sx={{ fontSize: 12, mt: '2px' }} />
              ) : (
                <ErrorIcon color="error" sx={{ fontSize: 12, mt: '2px' }} />
              )}
              <Box className="break-all">
                <b>{step.tool}</b>
                {argsText(step.args) ? ` (${argsText(step.args)})` : ''}
                {step.error ? <Box sx={{ color: 'error.main' }}>{step.error}</Box> : null}
              </Box>
            </Box>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

function Message(props: { message: IChatMessageView }): ReactElement {
  const { t } = useI18n();
  const m = props.message;
  if (m.role === 'user') {
    return (
      <Box className="flex justify-end">
        <Box
          className="max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap"
          sx={{ bgcolor: 'secondary.main', color: 'secondary.contrastText', borderBottomRightRadius: 4 }}
        >
          {m.content}
        </Box>
      </Box>
    );
  }
  return (
    <Box className="flex gap-2">
      <Box
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
        sx={{ bgcolor: 'action.selected' }}
      >
        <AiIcon sx={{ fontSize: 16 }} color="secondary" />
      </Box>
      <Box className="min-w-0 flex-1">
        <Steps steps={m.steps} running={m.status === 'running'} />
        {m.status === 'running' ? (
          <Box className="flex items-center gap-2 text-sm" sx={{ color: 'text.secondary' }}>
            <CircularProgress size={14} color="secondary" /> {t('Thinking...')}
          </Box>
        ) : null}
        {m.status === 'failed' ? <Alert severity="error">{m.error ?? t('The AI request failed.')}</Alert> : null}
        {m.status === 'done' && m.html ? (
          <Box
            className="ai-chat-answer text-sm leading-relaxed"
            sx={{
              '& p': { my: 1 },
              '& ul, & ol': { pl: 2.5, my: 1 },
              '& ul': { listStyle: 'disc' },
              '& ol': { listStyle: 'decimal' },
              '& li': { my: 0.25 },
              '& h1, & h2, & h3, & h4': { fontWeight: 700, mt: 1.5, mb: 0.5 },
              '& table': { borderCollapse: 'collapse', my: 1, display: 'block', overflowX: 'auto', maxWidth: '100%' },
              '& th, & td': { border: 1, borderColor: 'divider', px: 1, py: 0.5, fontSize: 12, verticalAlign: 'top' },
              '& th': { bgcolor: 'action.hover', fontWeight: 700 },
              '& code': { fontFamily: 'monospace', fontSize: 12, bgcolor: 'action.hover', px: 0.5, borderRadius: 0.5 },
              '& pre': { bgcolor: 'action.hover', p: 1, borderRadius: 1, overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' },
              '& pre code': { bgcolor: 'transparent', p: 0 },
              '& a': { color: 'secondary.main', textDecoration: 'underline' }
            }}
            dangerouslySetInnerHTML={{ __html: m.html }}
          />
        ) : null}
      </Box>
    </Box>
  );
}

export default function AiChatPanel(props: {
  chatId: string | null;
  onChatId: (id: string) => void;
  // The chat no longer exists (deleted, or from the demo workspace): start a new one.
  onMissing?: () => void;
  autoFocus?: boolean;
  initialQuestion?: string | null; // sent once, in a new chat
  onInitialSent?: () => void;
}): ReactElement {
  const pathname = usePathname();
  const { t, lang } = useI18n();
  const { run } = useTiAction();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);
  const { data: chat, mutate } = useTiData<IChatView>(
    props.chatId ? `/api/ai-chat/${props.chatId}` : null,
    (latest) => (latest?.messages.some((m) => m.status === 'running') ? 1500 : 0),
    {
      onFail: (message): void => {
        if (/not found/i.test(message) && props.onMissing) props.onMissing();
        else setError(t(message));
      }
    }
  );
  const { data: tools } = useTiData<IChatTools>('/api/ai-chat/tools');
  const messages = props.chatId ? chat?.messages ?? [] : [];
  const busy = sending || messages.some((m) => m.status === 'running');
  const lastKey = `${messages.length}:${messages[messages.length - 1]?.status}:${messages[messages.length - 1]?.steps.length}`;

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lastKey]);

  const send = async (question?: string): Promise<void> => {
    const message = (question ?? text).trim();
    if (!message || busy) return;
    setSending(true);
    setError(null);
    const response = await run<{ chatId: string; messageId: string }>(
      'post',
      '/api/ai-chat',
      { chatId: props.chatId, message, pagePath: pathname, lang },
      '',
      { silent: true }
    );
    setSending(false);
    if (!response.isSuccess || !response.data) {
      setError(t(response.message));
      return;
    }
    setText('');
    if (response.data.chatId !== props.chatId) props.onChatId(response.data.chatId);
    else await mutate();
  };
  const initialSent = useRef<string | null>(null);
  useEffect(() => {
    const question = props.initialQuestion?.trim();
    if (!question || props.chatId || initialSent.current === question) return;
    initialSent.current = question;
    void send(question).then(() => props.onInitialSent?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.initialQuestion, props.chatId]);
  const onKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  };

  return (
    <Box className="flex h-full min-h-0 flex-col">
      <Box className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3">
        {messages.length === 0 ? (
          <Box className="space-y-3 pt-2">
            <Box className="text-sm">
              {t('Ask about AgenticSOC data: clients, assets, ingestion SLA, detection rules, threat intel, hunts, threat models, tickets, and Google SecOps cases, alerts and UDM search. Read-only.')}
            </Box>
            {tools && !tools.provider ? (
              <Alert severity="warning">{t('No AI provider is active. Add one in Admin > AI Provider.')}</Alert>
            ) : null}
            <Box className="flex flex-col gap-1.5">
              {SUGGESTIONS[lang].map((suggestion) => (
                <Chip
                  key={suggestion}
                  label={suggestion}
                  variant="outlined"
                  clickable
                  onClick={(): void => setText(suggestion)}
                  sx={{ height: 'auto', justifyContent: 'flex-start', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.75, textAlign: 'left' } }}
                />
              ))}
            </Box>
            {tools ? (
              <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                {tools.provider ? `AI: ${tools.provider}. ` : ''}
                {t('Data I can read for you')}: {tools.tools.map((x) => t(x.label).toLowerCase()).join(', ') || t('none (no permissions)')}.
              </Box>
            ) : null}
          </Box>
        ) : null}
        {messages.map((message) => (
          <Message key={message.id} message={message} />
        ))}
        <div ref={bottom} />
      </Box>
      {error ? (
        <Alert severity="error" onClose={(): void => setError(null)} className="mx-3 mb-2">
          {error}
        </Alert>
      ) : null}
      <Box className="flex items-end gap-1 border-t px-2 py-2" sx={{ borderColor: 'divider' }}>
        <TextField
          fullWidth
          multiline
          maxRows={6}
          size="small"
          placeholder={t('Ask AgenticSOC AI... (Enter to send, Shift+Enter for a new line)')}
          value={text}
          autoFocus={props.autoFocus}
          onChange={(event): void => setText(event.target.value)}
          onKeyDown={onKey}
        />
        <Tooltip title={t('Send')}>
          <span>
            <IconButton color="secondary" disabled={busy || !text.trim()} onClick={(): Promise<void> => send()}>
              {sending ? <CircularProgress size={20} /> : <SendIcon />}
            </IconButton>
          </span>
        </Tooltip>
      </Box>
    </Box>
  );
}
