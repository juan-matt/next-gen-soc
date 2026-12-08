'use client';

import useMenu from '@/hooks/useMenu';
import { useTiData } from '@/hooks/useThreatIntel';
import { IMenu } from '@/interfaces/core';

export interface IChatSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export const AI_CHAT_PATH = '/demc/other/ai-chat';
const LAST_CHAT_KEY = 'demc-ai-chat-last';

const hasPath = (menus: IMenu[] | undefined, path: string): boolean =>
  !!menus?.some((menu) => menu.path === path || hasPath(menu.subMenu, path));

// The AI Chat menu is only returned to users with the ai-chat.view permission.
export const useCanChat = (): boolean => {
  const { menus } = useMenu({ isFetch: true });
  return hasPath(menus, AI_CHAT_PATH);
};

export const useChatList = (enabled: boolean) => useTiData<IChatSummary[]>(enabled ? '/api/ai-chat' : null);

export const lastChatId = (): string | null =>
  typeof window === 'undefined' ? null : window.localStorage.getItem(LAST_CHAT_KEY);
export const rememberChatId = (id: string | null): void => {
  if (typeof window === 'undefined') return;
  if (id) window.localStorage.setItem(LAST_CHAT_KEY, id);
  else window.localStorage.removeItem(LAST_CHAT_KEY);
};

// Ask the floating chat a question from anywhere (e.g. the Home ask bar).
export const AI_ASK_EVENT = 'demc-ai-ask';
export const askAi = (question: string): void => {
  window.dispatchEvent(new CustomEvent<string>(AI_ASK_EVENT, { detail: question }));
};
