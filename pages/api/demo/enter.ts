import { ApiError, apiHandler } from '@/utils/api-handler';
import { demoCookie, isDemoMode, syncUserToDemo } from '@/utils/demo';

// Other > Demo Environment: copy the user into the demo database, then set the
// cookie that makes Traefik send the browser to the demo container.
// Permission demo.view is checked by proxy.ts.
export default apiHandler({
  POST: async (_req, res, session) => {
    if (isDemoMode()) throw new ApiError(400, 'You are already in the demo environment.');
    await syncUserToDemo(session.id);
    res.setHeader('Set-Cookie', demoCookie(true));
    res.status(200).json({ isSuccess: true, message: 'OK' });
  }
});
