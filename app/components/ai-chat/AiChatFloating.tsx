'use client';

import AiChatPanel from '@/components/ai-chat/AiChatPanel';
import {
  AI_ASK_EVENT,
  AI_CHAT_PATH,
  lastChatId,
  rememberChatId,
  useCanChat,
  useChatList
} from '@/components/ai-chat/useAiChats';
import { useI18n } from '@/i18n';
import {
  AutoAwesome as AiIcon,
  Close as CloseIcon,
  History as HistoryIcon,
  OpenInFull as OpenIcon,
  Add as NewIcon
} from '@mui/icons-material';
import { Box, Fab, IconButton, ListItemText, Menu, MenuItem, Paper, Tooltip, Zoom } from '@mui/material';
import { usePathname, useRouter } from 'next/navigation';
import { ReactElement, useEffect, useState } from 'react';

// Floating "Ask AI" button at the bottom right of every AgenticSOC page.
// Ctrl+K (Cmd+K on Mac) opens it too.
export default function AiChatFloating(): ReactElement | null {
  const pathname = usePathname();
  const router = useRouter();
  const { t, locale } = useI18n();
  const canChat = useCanChat();
  const [open, setOpen] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [historyAnchor, setHistoryAnchor] = useState<HTMLElement | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const { data: chats, mutate } = useChatList(canChat && open);

  useEffect(() => {
    setChatId(lastChatId());
  }, []);
  useEffect(() => {
    if (!canChat) return;
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === 'Escape') setOpen(false);
    };
    const onAsk = (event: Event): void => {
      const question = (event as CustomEvent<string>).detail;
      if (!question?.trim()) return;
      setChatId(null);
      rememberChatId(null);
      setPending(question);
      setOpen(true);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(AI_ASK_EVENT, onAsk);
    return (): void => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(AI_ASK_EVENT, onAsk);
    };
  }, [canChat]);

  if (!canChat || pathname?.startsWith(AI_CHAT_PATH)) return null;

  const choose = (id: string | null): void => {
    setChatId(id);
    rememberChatId(id);
  };

  return (
    <>
      <Zoom in={!open}>
        <Tooltip title={t('Ask AgenticSOC AI (Ctrl+K)')} placement="left">
          <Fab
            color="primary"
            onClick={(): void => setOpen(true)}
            sx={{ position: 'fixed', right: 24, bottom: 24, zIndex: 1300 }}
          >
            <AiIcon />
          </Fab>
        </Tooltip>
      </Zoom>
      {open ? (
        <Paper
          elevation={12}
          className="flex flex-col overflow-hidden"
          sx={{
            position: 'fixed',
            zIndex: 1300,
            right: { xs: 0, sm: 24 },
            bottom: { xs: 0, sm: 24 },
            width: { xs: '100vw', sm: 440 },
            height: { xs: '100dvh', sm: 'min(680px, calc(100dvh - 48px))' },
            borderRadius: { xs: 0, sm: 3 }
          }}
        >
          <Box
            className="flex items-center gap-1 px-3 py-1.5"
            sx={{ bgcolor: 'secondary.main', color: 'secondary.contrastText' }}
          >
            <AiIcon fontSize="small" />
            <Box className="flex-1 truncate text-sm font-semibold">
              {chatId ? chats?.find((c) => c.id === chatId)?.title ?? 'AgenticSOC AI' : 'AgenticSOC AI'}
            </Box>
            <Tooltip title={t('New chat')}>
              <IconButton size="small" color="inherit" onClick={(): void => choose(null)}>
                <NewIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('Earlier chats')}>
              <IconButton
                size="small"
                color="inherit"
                onClick={(event): void => {
                  setHistoryAnchor(event.currentTarget);
                  void mutate();
                }}
              >
                <HistoryIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('Open full page')}>
              <IconButton
                size="small"
                color="inherit"
                onClick={(): void => {
                  setOpen(false);
                  router.push(chatId ? `${AI_CHAT_PATH}?chat=${chatId}` : AI_CHAT_PATH);
                }}
              >
                <OpenIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('Close (Esc)')}>
              <IconButton size="small" color="inherit" onClick={(): void => setOpen(false)}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
          <Menu
            anchorEl={historyAnchor}
            open={!!historyAnchor}
            onClose={(): void => setHistoryAnchor(null)}
            sx={{ zIndex: 1400 }}
            slotProps={{ paper: { sx: { maxHeight: 400, width: 360 } } }}
          >
            {!chats?.length ? <MenuItem disabled>{t('No earlier chats')}</MenuItem> : null}
            {chats?.slice(0, 30).map((chat) => (
              <MenuItem
                key={chat.id}
                selected={chat.id === chatId}
                onClick={(): void => {
                  choose(chat.id);
                  setHistoryAnchor(null);
                }}
              >
                <ListItemText
                  primary={chat.title}
                  secondary={new Date(chat.updatedAt).toLocaleString(locale)}
                  slotProps={{ primary: { noWrap: true, sx: { fontSize: 13 } }, secondary: { sx: { fontSize: 11 } } }}
                />
              </MenuItem>
            ))}
          </Menu>
          <Box className="min-h-0 flex-1">
            <AiChatPanel
              chatId={chatId}
              autoFocus
              initialQuestion={pending}
              onInitialSent={(): void => setPending(null)}
              onChatId={(id): void => {
                choose(id);
                void mutate();
              }}
              onMissing={(): void => choose(null)}
            />
          </Box>
        </Paper>
      ) : null}
    </>
  );
}
