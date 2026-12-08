import { userPermissions } from '@/utils/ai-chat';
import { toolsForUser } from '@/utils/ai-chat-tools';
import { apiHandler } from '@/utils/api-handler';
import { getActiveLlm } from '@/utils/llm';

// What the chat can do for this user (shown in the chat panel).
export default apiHandler({
  GET: async (_req, res, session) => {
    const [permissions, llm] = await Promise.all([userPermissions(session.id), getActiveLlm()]);
    const tools = (await toolsForUser(permissions)).map((tool) => ({ name: tool.name, label: tool.label, description: tool.description }));
    res.status(200).json({
      isSuccess: true,
      message: `${tools.length} tool(s).`,
      data: { provider: llm ? `${llm.name} (${llm.model})` : null, tools }
    });
  }
});
