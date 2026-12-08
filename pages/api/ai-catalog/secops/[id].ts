import { secopsServerTools } from '@/utils/ai-catalog';
import { ApiError, apiHandler } from '@/utils/api-handler';

// Live tools/list of one client's Google SecOps MCP server (read only).
export default apiHandler({
  GET: async (req, res) => {
    const id = String(req.query.id ?? '');
    if (!id) throw new ApiError(400, 'Choose a client.');
    const data = await secopsServerTools(id);
    res.status(200).json({ isSuccess: true, message: `${data.length} tool(s).`, data });
  }
});
