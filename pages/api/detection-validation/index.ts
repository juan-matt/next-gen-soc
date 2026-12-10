import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { BAS_PLATFORMS, BasPlatform, isCloudPlatform, expectedRulesFor, getAtomicCatalog, getAtomicTests, summarizeTests, TECHNIQUE_RE } from '@/utils/bas';
import prisma from '@/utils/prisma';

const MAX_TESTS = 50;

// Use Case > Detection Validation. GET lists runs; POST creates a run (a test
// plan) from chosen Atomic tests.
export default apiHandler({
  GET: async (_req, res) => {
    const runs = await prisma.basRuns.findMany({
      where: { deletedAt: null },
      include: { tests: { select: { status: true, result: true } } },
      orderBy: { createdAt: 'desc' }
    });
    const customers = await prisma.customers.findMany({
      select: { id: true, name: true },
      where: { id: { in: [...new Set(runs.map((run) => run.customerId))] } }
    });
    const users = await prisma.users.findMany({
      select: { id: true, name: true },
      where: { id: { in: runs.map((run) => run.createdById).filter((id): id is string => !!id) } }
    });
    const data = runs.map((run) => ({
      id: run.id,
      name: run.name,
      customerId: run.customerId,
      customerName: customers.find((c) => c.id === run.customerId)?.name ?? '-',
      hostName: run.hostName,
      platform: run.platform,
      status: run.status,
      windowMinutes: run.windowMinutes,
      verifiedAt: run.verifiedAt?.toISOString() ?? null,
      createdAt: run.createdAt.toISOString(),
      createdByName: users.find((u) => u.id === run.createdById)?.name ?? null,
      summary: summarizeTests(run.tests)
    }));
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} run(s).`, data });
  },
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = bodyString(body, 'name', 150);
    if (name.length < 3) throw new ApiError(400, 'Give the run a name (at least 3 characters).');
    const customerId = bodyString(body, 'customerId', 25);
    const customer = await prisma.customers.findFirst({ select: { id: true }, where: { id: customerId, deletedAt: null } });
    if (!customer) throw new ApiError(400, 'Choose the client.');
    const platform = String(body.platform ?? '') as BasPlatform;
    if (!BAS_PLATFORMS.includes(platform)) throw new ApiError(400, 'Choose the platform.');
    const hostName = bodyString(body, 'hostName', 255) || null;
    const windowMinutes = Math.min(Math.max(Math.round(Number(body.windowMinutes) || 60), 5), 1440);
    const notes = bodyString(body, 'notes', 5000) || null;
    if (body.authorized !== true) {
      throw new ApiError(400, 'Confirm that you are authorized to run these tests on the host.');
    }
    if (isCloudPlatform(platform) && body.testTenant !== true) {
      throw new ApiError(400, 'Cloud and SaaS tests change the tenant: confirm that this is a test tenant or account, not the client\'s production.');
    }

    const picked = (Array.isArray(body.tests) ? body.tests : [])
      .map((item) => item as Record<string, unknown>)
      .map((item) => ({ code: String(item.techniqueCode ?? '').toUpperCase(), guid: String(item.atomicGuid ?? '') }))
      .filter((item) => TECHNIQUE_RE.test(item.code) && /^[0-9a-f-]{36}$/i.test(item.guid));
    const unique = [...new Map(picked.map((item) => [item.guid, item])).values()];
    if (!unique.length) throw new ApiError(400, 'Choose at least one test.');
    if (unique.length > MAX_TESTS) throw new ApiError(400, `A run can hold at most ${MAX_TESTS} tests.`);

    // Re-read every test from Atomic Red Team: the browser only sends ids.
    const catalog = await getAtomicCatalog(platform);
    const rows = [];
    for (const [index, item] of unique.entries()) {
      const entry = catalog.find((technique) => technique.code === item.code);
      if (!entry) throw new ApiError(400, `Atomic Red Team has no ${platform} tests for ${item.code}.`);
      if (entry.blocked) throw new ApiError(400, `${item.code} is blocked: it destroys data, stops systems or locks people out.`);
      const atomics = await getAtomicTests(item.code, platform);
      const test = atomics.tests.find((candidate) => candidate.guid === item.guid);
      if (!test) throw new ApiError(400, `Test ${item.guid} was not found for ${item.code} on ${platform}.`);
      const expected = await expectedRulesFor(customerId, item.code);
      rows.push({
        sortOrder: index,
        techniqueCode: item.code,
        techniqueName: entry.name.slice(0, 255),
        tactic: entry.tactics.join(', ').slice(0, 50) || null,
        atomicGuid: test.guid,
        atomicName: test.name.slice(0, 255),
        description: test.description || null,
        executor: test.executor.slice(0, 30),
        elevationRequired: test.elevationRequired,
        command: test.command,
        cleanupCommand: test.cleanupCommand,
        prereqs: JSON.stringify(test.prereqs),
        warnings: JSON.stringify(test.warnings),
        expectedRules: JSON.stringify(expected)
      });
    }

    const run = await prisma.basRuns.create({
      data: {
        name,
        customerId,
        hostName,
        platform,
        windowMinutes,
        notes,
        createdById: session.id,
        tests: { create: rows }
      }
    });
    res.status(201).json({ isSuccess: true, message: `Run created with ${rows.length} test(s).`, data: { id: run.id } });
  }
});
