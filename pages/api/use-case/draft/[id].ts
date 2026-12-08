import { ApiError, apiHandler, bodyString, queryId } from '@/utils/api-handler';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import {
  draftNames,
  failStaleDrafts,
  isSecOpsTool,
  promoteDraft,
  RULE_DRAFT_STATUSES,
  serializeDraft,
  SEVERITIES,
  startDraftGeneration,
  syncDraftLibrary,
  verifyYaraL
} from '@/utils/rule-draft';

const find = async (id: string) => {
  const row = await prisma.ruleDrafts.findFirst({ where: { id, deletedAt: null } });
  if (!row) throw new ApiError(404, 'Draft not found.');
  return row;
};

export default apiHandler({
  GET: async (req, res) => {
    await failStaleDrafts();
    const row = await find(queryId(req));
    res.status(200).json({ isSuccess: true, message: 'OK', data: serializeDraft(row, await draftNames([row.useCaseId])) });
  },
  // Save the engineer's edits.
  PUT: async (req, res) => {
    const id = queryId(req);
    const row = await find(id);
    if (row.useCaseId) throw new ApiError(409, 'This draft is already in the library: edit it in Use Case > Detection.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = bodyString(body, 'name', 150).trim();
    if (name.length < 3) throw new ApiError(400, 'Give the rule a name (at least 3 characters).');
    const status = String(body.status ?? row.status);
    if (!(RULE_DRAFT_STATUSES as readonly string[]).includes(status) || status === 'promoted') {
      throw new ApiError(400, 'Status is not valid.');
    }
    const detection = bodyString(body, 'detection', 200_000);
    await prisma.ruleDrafts.update({
      where: { id },
      data: {
        name,
        description: bodyString(body, 'description', 5000).trim() || null,
        severity: (SEVERITIES as readonly string[]).includes(String(body.severity)) ? String(body.severity) : row.severity,
        detection: detection || null,
        status,
        // The compile result belongs to the text it checked.
        ...(detection !== (row.detection ?? '') && { verify: null })
      }
    });
    res.status(200).json({ isSuccess: true, message: 'Draft saved.' });
  },
  // action: regenerate | verify | promote
  PATCH: async (req, res, session) => {
    const id = queryId(req);
    const row = await find(id);
    const action = String((req.body ?? {}).action ?? '');
    if (action === 'regenerate') {
      if (row.useCaseId) throw new ApiError(409, 'This draft is already in the library.');
      if (row.aiStatus === 'running') throw new ApiError(409, 'AI is already writing this rule.');
      await requireLlm();
      await startDraftGeneration(id, session.name || 'AgenticSOC');
      res.status(202).json({ isSuccess: true, message: 'AI is writing the rule again.' });
      return;
    }
    if (action === 'verify') {
      const tool = await prisma.tools.findUnique({ select: { name: true }, where: { id: row.toolId } });
      if (!isSecOpsTool(tool?.name ?? '')) throw new ApiError(400, 'Syntax check is available for Google SecOps rules only.');
      if (!row.detection?.trim()) throw new ApiError(400, 'The draft has no rule text yet.');
      let verify;
      try {
        verify = await verifyYaraL(row.detection, row.customerId);
      } catch (error) {
        throw new ApiError(400, error instanceof Error ? error.message : 'The syntax check could not run.');
      }
      await prisma.ruleDrafts.update({ where: { id }, data: { verify: JSON.stringify(verify) } });
      res.status(200).json({
        isSuccess: verify.isValid,
        message: verify.isValid
          ? `The rule compiles in Google SecOps (${verify.customerName}).`
          : `The rule does not compile: ${verify.diagnostics[0] ?? 'see the messages'}`,
        data: verify
      });
      return;
    }
    if (action === 'promote') {
      try {
        const { useCaseId, missing } = await promoteDraft(id, session.id);
        res.status(200).json({
          isSuccess: true,
          message: `Added to the library as a new use case.${missing.length ? ` Not linked (not in Manage > MITRE ATT&CK): ${missing.join(', ')}.` : ''}`,
          data: { useCaseId }
        });
      } catch (error) {
        throw new ApiError(400, error instanceof Error ? error.message : 'Could not add the draft to the library.');
      }
      return;
    }
    if (action === 'sync') {
      try {
        const state = await syncDraftLibrary(id);
        res.status(200).json({
          isSuccess: true,
          message:
            state === 'archived'
              ? 'The rule was archived in Use Case > Detection. The draft is back to Approved and can be added again.'
              : 'The rule no longer exists in Use Case > Detection. The draft is back to Approved and can be added again.'
        });
      } catch (error) {
        throw new ApiError(400, error instanceof Error ? error.message : 'Could not sync the draft.');
      }
      return;
    }
    throw new ApiError(400, 'Unknown action.');
  },
  DELETE: async (req, res) => {
    const id = queryId(req);
    await find(id);
    await prisma.ruleDrafts.update({ where: { id }, data: { deletedAt: new Date() } });
    res.status(200).json({ isSuccess: true, message: 'Draft deleted.' });
  }
});
