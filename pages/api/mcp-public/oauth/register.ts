import { ipOf, publicEndpoint } from '@/utils/mcp-http';
import { registerClient } from '@/utils/mcp-server';

// OAuth dynamic client registration (RFC 7591), used by Claude / ChatGPT when a connector is added.
export default publicEndpoint(['POST'], async (req, res) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  res.status(201).json(await registerClient(body, ipOf(req)));
});
