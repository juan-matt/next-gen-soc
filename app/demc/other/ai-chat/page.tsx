'use client';

import AiChatPanel from '@/components/ai-chat/AiChatPanel';
import { rememberChatId, useChatList } from '@/components/ai-chat/useAiChats';
import { useTiAction } from '@/hooks/useThreatIntel';
import { useI18n } from '@/i18n';
import { Add as NewIcon, DeleteOutlined as DeleteIcon, AutoAwesome as AiIcon } from '@mui/icons-material';
import {
  Box,
  Button,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  TextField,
  Tooltip
} from '@mui/material';
import { useRouter, useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useState } from 'react';

function AiChatPage(): ReactElement {
  const router = useRouter();
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const chatId = params?.get('chat') ?? null;
  const { run } = useTiAction();
  const [search, setSearch] = useState('');
  const { data: chats, mutate } = useChatList(true);

  const open = (id: string | null): void => {
    rememberChatId(id);
    router.replace(id ? `/demc/other/ai-chat?chat=${id}` : '/demc/other/ai-chat');
  };
  const remove = async (id: string): Promise<void> => {
    if (!window.confirm(t('Delete this chat?'))) return;
    const response = await run('delete', `/api/ai-chat/${id}`, undefined, t('Deleting...'));
    if (response.isSuccess) {
      if (id === chatId) open(null);
      await mutate();
    }
  };
  const shown = (chats ?? []).filter((c) => c.title.toLowerCase().includes(search.toLowerCase()));

  return (
    <Box className="flex flex-col gap-3 md:flex-row" sx={{ height: 'calc(100dvh - 180px)', minHeight: 520 }}>
      <Paper variant="outlined" className="flex w-full flex-col md:w-72 md:shrink-0">
        <Box className="space-y-2 p-2">
          <Button fullWidth variant="contained" color="secondary" startIcon={<NewIcon />} onClick={(): void => open(null)}>
            {t('New chat')}
          </Button>
          <TextField fullWidth size="small" placeholder={t('Search chats')} value={search} onChange={(e): void => setSearch(e.target.value)} />
        </Box>
        <List dense className="min-h-0 flex-1 overflow-y-auto" sx={{ maxHeight: { xs: 200, md: 'none' } }}>
          {shown.map((chat) => (
            <ListItemButton
              key={chat.id}
              selected={chat.id === chatId}
              onClick={(): void => open(chat.id)}
              sx={{ pr: 5, position: 'relative', '&:hover .chat-delete': { opacity: 1 } }}
            >
              <ListItemText
                primary={chat.title}
                secondary={new Date(chat.updatedAt).toLocaleString(locale)}
                slotProps={{ primary: { noWrap: true, sx: { fontSize: 13 } }, secondary: { sx: { fontSize: 11 } } }}
              />
              <Tooltip title={t('Delete')}>
                <IconButton
                  size="small"
                  className="chat-delete"
                  sx={{ position: 'absolute', right: 4, opacity: chat.id === chatId ? 1 : 0 }}
                  onClick={(event): void => {
                    event.stopPropagation();
                    void remove(chat.id);
                  }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </ListItemButton>
          ))}
          {chats && !shown.length ? (
            <Box className="px-3 py-2 text-xs" sx={{ color: 'text.secondary' }}>
              {t('No chats yet.')}
            </Box>
          ) : null}
        </List>
      </Paper>
      <Paper variant="outlined" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Box className="flex items-center gap-2 border-b px-3 py-2" sx={{ borderColor: 'divider' }}>
          <AiIcon color="secondary" fontSize="small" />
          <Box className="truncate text-sm font-semibold">
            {chatId ? chats?.find((c) => c.id === chatId)?.title ?? 'AgenticSOC AI' : t('New chat')}
          </Box>
          <Box className="ml-auto hidden text-xs sm:block" sx={{ color: 'text.secondary' }}>
            {t('Read-only. Tip: Ctrl+K opens the chat on any page.')}
          </Box>
        </Box>
        <Box className="min-h-0 flex-1">
          <AiChatPanel
            key={chatId ?? 'new'}
            chatId={chatId}
            autoFocus
            onChatId={(id): void => {
              open(id);
              void mutate();
            }}
            onMissing={(): void => open(null)}
          />
        </Box>
      </Paper>
    </Box>
  );
}

export default function Page(): ReactElement {
  return (
    <Suspense>
      <AiChatPage />
    </Suspense>
  );
}
