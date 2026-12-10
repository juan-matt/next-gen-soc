import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { generateJson, requireLlm } from '@/utils/llm';
import { callSecops, findTool, getSecopsTargetVia, parseVia, pick } from '@/utils/secops-mcp';

// Natural language -> UDM query. Uses SecOps' own translator when the MCP
// server has one, otherwise the configured AI provider (also with the
// Chronicle API: its translate method is a POST, which is not sent).
export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = bodyString(body, 'text', 2000);
    if (text.length < 3) throw new ApiError(400, 'Describe what to search for.');
    const target = await getSecopsTargetVia(bodyString(body, 'customerId', 25), parseVia(body.via));
    if (target.via !== 'api' && (await findTool(target, 'translateUdm'))) {
      const result = await callSecops(target, 'translateUdm', { text });
      const query =
        typeof result === 'string' ? result : pick(result, ['query', 'udmQuery', 'udm_query', 'translatedQuery']);
      if (query) {
        return res.status(200).json({ isSuccess: true, message: 'Translated by Google SecOps.', data: { query } });
      }
    }
    const llm = await requireLlm();
    const result = await generateJson<{ query: string }>(llm, {
      system:
        'You translate a security analyst request into one Google SecOps UDM SEARCH query (not YARA-L). Use UDM field paths such as metadata.event_type, principal.hostname, target.ip, network.dns.questions.name, and = / != / regex /x/ nocase. No comments.',
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['query'],
        properties: { query: { type: 'string' } }
      },
      maxTokens: 2000,
      content: [{ type: 'text', text }]
    });
    res.status(200).json({ isSuccess: true, message: `Translated by ${llm.name}.`, data: { query: result.query } });
  }
});
