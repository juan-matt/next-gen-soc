import { ApiError, apiHandler } from '@/utils/api-handler';
import { isDemoMode } from '@/utils/demo';
import { DetectionsAiError, disconnect, startConnect, testDetectionsAi } from '@/utils/detections-ai';

// Admin > Integrations > detections.ai. POST {action}: connect returns the
// detections.ai sign-in URL; test lists the workspaces; disconnect revokes.
// Permission integrations.manage is checked by proxy.ts.
export default apiHandler({
  POST: async (req, res, session) => {
    if (isDemoMode()) throw new ApiError(400, 'detections.ai cannot be connected in the demo environment.');
    const action = String((req.body ?? {}).action ?? 'connect');
    try {
      if (action === 'connect') {
        const url = await startConnect(session.name || session.email);
        res.status(200).json({ isSuccess: true, message: 'OK', data: { url } });
      } else if (action === 'test') {
        res.status(200).json({ isSuccess: true, message: await testDetectionsAi() });
      } else if (action === 'disconnect') {
        await disconnect(session.id);
        res.status(200).json({ isSuccess: true, message: 'detections.ai disconnected.' });
      } else throw new ApiError(400, 'Unknown action.');
    } catch (error) {
      if (error instanceof DetectionsAiError) throw new ApiError(400, error.message);
      throw error;
    }
  }
});
