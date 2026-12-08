import { OAuthError } from '@/utils/mcp-server';
import type { NextApiRequest, NextApiResponse } from 'next';
import 'server-only';

// CORS + error shape shared by the public MCP / OAuth endpoints. Only bearer
// tokens are used there (no cookies), so any origin may call them.
export const publicEndpoint =
  (methods: string[], handler: (req: NextApiRequest, res: NextApiResponse) => Promise<void>) =>
  async (req: NextApiRequest, res: NextApiResponse): Promise<void> => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', [...methods, 'OPTIONS'].join(', '));
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID');
    res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, Mcp-Session-Id');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    if (!methods.includes(req.method ?? '')) {
      res.setHeader('Allow', methods.join(', '));
      res.status(405).json({ error: 'method_not_allowed', error_description: `Use ${methods.join(' or ')}.` });
      return;
    }
    try {
      await handler(req, res);
    } catch (error) {
      if (error instanceof OAuthError) {
        res.status(error.status).json({ error: error.code, error_description: error.message });
        return;
      }
      console.error('[mcp]', error);
      res.status(500).json({ error: 'server_error', error_description: 'AgenticSOC could not handle the request.' });
    }
  };

export const ipOf = (req: NextApiRequest): string | null => {
  const header = req.headers['cf-connecting-ip'] ?? req.headers['x-forwarded-for'];
  const value = Array.isArray(header) ? header[0] : header;
  return value ? value.split(',')[0].trim() : req.socket?.remoteAddress ?? null;
};
