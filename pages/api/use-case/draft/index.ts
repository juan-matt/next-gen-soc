import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { getActiveLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { draftNames, failStaleDrafts, serializeDraft, SEVERITIES, startDraftGeneration } from '@/utils/rule-draft';

// Use Case > Rule Drafts. GET lists drafts (?threatModelId= for one profile);
// POST creates one and, when an AI provider is active, writes the rule.
export default apiHandler({
  GET: async (req, res) => {
    // ?options=1: what the "new draft" form needs (platforms and clients).
    if (req.query.options) {
      const [tools, clients] = await Promise.all([
        prisma.tools.findMany({ select: { id: true, name: true }, where: { deletedAt: null }, orderBy: { name: 'asc' } }),
        prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null }, orderBy: { name: 'asc' } })
      ]);
      res.status(200).json({ isSuccess: true, message: 'OK', data: { tools, clients } });
      return;
    }
    await failStaleDrafts();
    const threatModelId = typeof req.query.threatModelId === 'string' ? req.query.threatModelId : undefined;
    const rows = await prisma.ruleDrafts.findMany({
      where: { deletedAt: null, ...(threatModelId && { threatModelId }) },
      orderBy: { updatedAt: 'desc' }
    });
    const names = await draftNames(rows.map((r) => r.useCaseId));
    const data = rows.map((row) => serializeDraft(row, names));
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} draft(s).`, data });
  },
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = bodyString(body, 'name', 150).trim();
    if (name.length < 3) throw new ApiError(400, 'Give the rule a name (at least 3 characters).');
    const description = bodyString(body, 'description', 5000).trim();
    const toolId = bodyString(body, 'toolId', 25);
    const tool = await prisma.tools.findFirst({ select: { id: true }, where: { id: toolId, deletedAt: null } });
    if (!tool) throw new ApiError(400, 'Choose the platform (tool) for the rule.');
    const techniques = (Array.isArray(body.techniques) ? body.techniques : [])
      .map((t) => String(t).trim().toUpperCase())
      .filter((t) => /^T\d{4}(\.\d{3})?$/.test(t))
      .slice(0, 10);
    const severity = (SEVERITIES as readonly string[]).includes(String(body.severity)) ? String(body.severity) : 'medium';
    const customerId = bodyString(body, 'customerId', 25) || null;
    if (customerId && !(await prisma.customers.findFirst({ select: { id: true }, where: { id: customerId, deletedAt: null } }))) {
      throw new ApiError(400, 'Client not found.');
    }
    const threatModelId = bodyString(body, 'threatModelId', 25) || null;
    const source = ['threat-model', 'coverage'].includes(String(body.source)) ? String(body.source) : 'manual';

    // One draft per rule name and threat profile: asking again opens the same draft.
    if (threatModelId) {
      const existing = await prisma.ruleDrafts.findFirst({
        select: { id: true },
        where: { threatModelId, name, toolId, deletedAt: null }
      });
      if (existing) {
        res.status(200).json({ isSuccess: true, message: 'This rule was already drafted.', data: { id: existing.id } });
        return;
      }
    }

    const draft = await prisma.ruleDrafts.create({
      data: {
        name,
        description: description || null,
        techniques: JSON.stringify(techniques),
        toolId,
        severity,
        detection: bodyString(body, 'detection', 200_000) || null,
        source,
        threatModelId,
        customerId,
        createdById: session.id
      }
    });
    const generate = body.generate !== false && !!(await getActiveLlm());
    if (generate) await startDraftGeneration(draft.id, session.name || 'AgenticSOC');
    res.status(201).json({
      isSuccess: true,
      message: generate ? 'Draft created. AI is writing the rule.' : 'Draft created.',
      data: { id: draft.id }
    });
  }
});
