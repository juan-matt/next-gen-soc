import { DetectionsAiError, finishConnect } from '@/utils/detections-ai';
import type { NextApiRequest, NextApiResponse } from 'next';

// detections.ai sends the admin's browser back here after sign-in. Public in
// proxy.ts (a browser redirect has no bearer token); the one-time state from
// startConnect proves the sign-in was started from Admin > Integrations.
export default async function handler(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const back = (query: string): void => {
    res.redirect(302, `/demc/admin/integrations?${query}`);
  };
  if (req.method !== 'GET') {
    res.status(405).end();
    return;
  }
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (typeof req.query.error === 'string') {
    back(`detections-ai-error=${encodeURIComponent(String(req.query.error_description ?? req.query.error).slice(0, 200))}`);
    return;
  }
  if (!code || !state) {
    back('detections-ai-error=missing%20code');
    return;
  }
  try {
    await finishConnect(code, state);
    back('detections-ai=connected');
  } catch (error) {
    back(`detections-ai-error=${encodeURIComponent((error instanceof DetectionsAiError ? error.message : 'The connection failed.').slice(0, 200))}`);
  }
}
