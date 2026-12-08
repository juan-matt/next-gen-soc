import { failStaleChatMessages, IChatStep } from '@/utils/ai-chat';
import { renderMarkdown } from '@/utils/ai-chat-render';
import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { parseJsonArray } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (req, res, session) => {
    await failStaleChatMessages();
    const chat = await prisma.aiChats.findFirst({
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
        messages: { orderBy: { createdAt: 'asc' } }
      },
      where: { id: queryId(req), userId: session.id, deletedAt: null }
    });
    if (!chat) throw new ApiError(404, 'Chat not found.');
    const messages = await Promise.all(
      chat.messages.map(async (m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        html: m.role === 'assistant' && m.status === 'done' ? await renderMarkdown(m.content) : null,
        status: m.status,
        error: m.error,
        provider: m.provider,
        steps: parseJsonArray<IChatStep>(m.steps),
        createdAt: m.createdAt
      }))
    );
    res.status(200).json({ isSuccess: true, message: 'Chat found.', data: { ...chat, messages } });
  },
  DELETE: async (req, res, session) => {
    const result = await prisma.aiChats.updateMany({
      where: { id: queryId(req), userId: session.id, deletedAt: null },
      data: { deletedAt: new Date() }
    });
    if (!result.count) throw new ApiError(404, 'Chat not found.');
    res.status(200).json({ isSuccess: true, message: 'Chat deleted.' });
  }
});
