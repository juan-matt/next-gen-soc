import { startChatReply } from '@/utils/ai-chat';
import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';

// The current user's conversations, and sending a message.
export default apiHandler({
  GET: async (_req, res, session) => {
    const rows = await prisma.aiChats.findMany({
      select: { id: true, title: true, createdAt: true, updatedAt: true },
      where: { userId: session.id, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 200
    });
    res.status(200).json({ isSuccess: true, message: `Found ${rows.length} chat(s).`, data: rows });
  },
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = bodyString(body, 'message', 8000);
    if (!text) throw new ApiError(400, 'Type a question.');
    const pagePath = bodyString(body, 'pagePath', 300) || null;
    const lang = body.lang === 'id' ? 'id' : 'en';
    await requireLlm(); // fail before saving anything when no AI provider is active
    let chatId = bodyString(body, 'chatId', 25);
    if (chatId) {
      const chat = await prisma.aiChats.findFirst({
        select: { id: true },
        where: { id: chatId, userId: session.id, deletedAt: null }
      });
      if (!chat) throw new ApiError(404, 'Chat not found.');
      const busy = await prisma.aiChatMessages.count({ where: { chatId, status: 'running' } });
      if (busy) throw new ApiError(409, 'Wait for the current answer to finish.');
    } else {
      const title = text.replace(/\s+/g, ' ').slice(0, 80) + (text.length > 80 ? '…' : '');
      chatId = (await prisma.aiChats.create({ data: { userId: session.id, title } })).id;
    }
    await prisma.aiChatMessages.create({
      data: { chatId, role: 'user', content: text, status: 'done', pagePath }
    });
    await prisma.aiChats.update({ where: { id: chatId }, data: { updatedAt: new Date() } });
    const messageId = await startChatReply({ chatId, userId: session.id, question: text, pagePath, lang });
    res.status(202).json({ isSuccess: true, message: 'Thinking...', data: { chatId, messageId } });
  }
});
