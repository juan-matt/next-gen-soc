import { ApiError, apiHandler } from '@/utils/api-handler';
import { BAS_PLATFORMS, BasPlatform, expectedRulesFor, getAtomicCatalog, getAtomicTests } from '@/utils/bas';

// GET ?technique=T1059.001&platform=windows[&customerId=]: the Atomic tests of
// one technique, and the client's rules expected to fire.
export default apiHandler({
  GET: async (req, res) => {
    const code = String(req.query.technique ?? '').trim().toUpperCase();
    const platform = String(req.query.platform ?? '') as BasPlatform;
    if (!BAS_PLATFORMS.includes(platform)) throw new ApiError(400, 'Choose the platform.');
    const catalog = await getAtomicCatalog(platform);
    const entry = catalog.find((technique) => technique.code === code);
    if (entry?.blocked) throw new ApiError(400, `${code} is blocked: it destroys data, stops systems or locks people out.`);
    const atomics = await getAtomicTests(code, platform);
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    const expectedRules = customerId ? await expectedRulesFor(customerId, code) : [];
    res.status(200).json({
      isSuccess: true,
      message: `Found ${atomics.tests.length} test(s).`,
      data: { ...atomics, tactics: entry?.tactics ?? [], expectedRules }
    });
  }
});
