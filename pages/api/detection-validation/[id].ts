import { ApiError, apiHandler, bodyString, queryId } from '@/utils/api-handler';
import { BAS_RESULTS, BasResult, expectedRulesFor, serializeTest, summarizeTests, verifyRun } from '@/utils/bas';
import prisma from '@/utils/prisma';
import { connectedCustomerIds } from '@/utils/secops-mcp';

const MANUAL_RESULTS: BasResult[] = ['validated', 'detected_other', 'missed', 'gap'];

const loadRun = async (id: string) => {
  const run = await prisma.basRuns.findFirst({
    where: { id, deletedAt: null },
    include: { tests: { orderBy: { sortOrder: 'asc' } } }
  });
  if (!run) throw new ApiError(404, 'Validation run not found.');
  return run;
};

// One validation run. PATCH actions: execute, unexecute, skip, override,
// clear-override, notes, refresh-rules, verify, status. Nothing here writes to
// SecOps or runs anything on a host.
export default apiHandler({
  GET: async (req, res) => {
    const run = await loadRun(queryId(req));
    const [customer, creator, connected] = await Promise.all([
      prisma.customers.findFirst({ select: { name: true }, where: { id: run.customerId } }),
      run.createdById ? prisma.users.findFirst({ select: { name: true }, where: { id: run.createdById } }) : null,
      connectedCustomerIds()
    ]);
    res.status(200).json({
      isSuccess: true,
      message: 'OK',
      data: {
        id: run.id,
        name: run.name,
        customerId: run.customerId,
        customerName: customer?.name ?? '-',
        secopsConnected: connected.includes(run.customerId),
        hostName: run.hostName,
        platform: run.platform,
        status: run.status,
        windowMinutes: run.windowMinutes,
        notes: run.notes,
        verifiedAt: run.verifiedAt?.toISOString() ?? null,
        verifyMessage: run.verifyMessage,
        createdAt: run.createdAt.toISOString(),
        createdByName: creator?.name ?? null,
        summary: summarizeTests(run.tests),
        tests: run.tests.map(serializeTest)
      }
    });
  },
  PATCH: async (req, res) => {
    const run = await loadRun(queryId(req));
    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action ?? '');
    const testId = bodyString(body, 'testId', 25);
    const test = testId ? run.tests.find((candidate) => candidate.id === testId) : undefined;
    if (testId && !test) throw new ApiError(404, 'Test not found in this run.');
    const needTest = () => {
      if (!test) throw new ApiError(400, 'Choose the test.');
      return test;
    };
    const reply = (message: string) => res.status(200).json({ isSuccess: true, message });

    switch (action) {
      case 'execute': {
        const target = needTest();
        let executedAt = new Date();
        if (typeof body.executedAt === 'string' && body.executedAt) {
          const parsed = new Date(body.executedAt);
          if (Number.isNaN(parsed.getTime())) throw new ApiError(400, 'The execution time is not valid.');
          if (parsed.getTime() > Date.now() + 5 * 60 * 1000) throw new ApiError(400, 'The execution time is in the future.');
          if (parsed.getTime() < Date.now() - 30 * 24 * 60 * 60 * 1000) throw new ApiError(400, 'The execution time is more than 30 days ago.');
          executedAt = parsed;
        }
        await prisma.basRunTests.update({
          where: { id: target.id },
          data: { status: 'executed', executedAt, result: 'waiting', resultSource: null, matchedAlerts: null, latencySec: null, verifiedAt: null }
        });
        if (run.status === 'planned') await prisma.basRuns.update({ where: { id: run.id }, data: { status: 'in_progress' } });
        return reply('Marked as executed. Verify after the alerts have had time to arrive.');
      }
      case 'unexecute':
      case 'skip': {
        const target = needTest();
        await prisma.basRunTests.update({
          where: { id: target.id },
          data: {
            status: action === 'skip' ? 'skipped' : 'pending',
            executedAt: null,
            result: 'not_tested',
            resultSource: null,
            matchedAlerts: null,
            latencySec: null,
            verifiedAt: null
          }
        });
        return reply(action === 'skip' ? 'Test skipped.' : 'Test reset.');
      }
      case 'override': {
        const target = needTest();
        const result = String(body.result ?? '') as BasResult;
        if (!MANUAL_RESULTS.includes(result) || !BAS_RESULTS.includes(result)) throw new ApiError(400, 'Choose a result.');
        const notes = bodyString(body, 'notes', 2000);
        if (notes.length < 3) throw new ApiError(400, 'Say why you set the result by hand.');
        await prisma.basRunTests.update({
          where: { id: target.id },
          data: {
            result,
            resultSource: 'manual',
            notes,
            verifiedAt: new Date(),
            ...(target.status !== 'executed' && { status: 'executed', executedAt: target.executedAt ?? new Date() })
          }
        });
        return reply('Result saved.');
      }
      case 'clear-override': {
        const target = needTest();
        await prisma.basRunTests.update({
          where: { id: target.id },
          data: { result: target.status === 'executed' ? 'waiting' : 'not_tested', resultSource: null, verifiedAt: null }
        });
        return reply('Manual result removed. Verify again to score the test.');
      }
      case 'notes': {
        const notes = bodyString(body, 'notes', 5000) || null;
        if (test) await prisma.basRunTests.update({ where: { id: test.id }, data: { notes } });
        else await prisma.basRuns.update({ where: { id: run.id }, data: { notes } });
        return reply('Notes saved.');
      }
      case 'refresh-rules': {
        // Rules may have been deployed since the plan was made.
        for (const item of run.tests) {
          const expected = await expectedRulesFor(run.customerId, item.techniqueCode);
          await prisma.basRunTests.update({ where: { id: item.id }, data: { expectedRules: JSON.stringify(expected) } });
        }
        return reply('Expected rules refreshed.');
      }
      case 'verify': {
        const { message } = await verifyRun(run.id);
        return reply(message);
      }
      case 'status': {
        const status = String(body.status ?? '');
        if (!['planned', 'in_progress', 'completed'].includes(status)) throw new ApiError(400, 'Unknown status.');
        await prisma.basRuns.update({ where: { id: run.id }, data: { status } });
        return reply(status === 'completed' ? 'Run completed.' : 'Run reopened.');
      }
      default:
        throw new ApiError(400, 'Unknown action.');
    }
  },
  DELETE: async (req, res) => {
    const run = await loadRun(queryId(req));
    await prisma.basRuns.update({ where: { id: run.id }, data: { deletedAt: new Date() } });
    res.status(200).json({ isSuccess: true, message: 'Run deleted.' });
  }
});
