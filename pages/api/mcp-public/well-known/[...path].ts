import { publicEndpoint } from '@/utils/mcp-http';
import { authorizationServerMetadata, protectedResourceMetadata } from '@/utils/mcp-server';

// /.well-known/oauth-protected-resource[/mcp], /.well-known/oauth-authorization-server[/...],
// /.well-known/openid-configuration (some clients only look there).
export default publicEndpoint(['GET'], async (req, res) => {
  const path = Array.isArray(req.query.path) ? req.query.path : [String(req.query.path ?? '')];
  const kind = path[0];
  if (kind === 'oauth-protected-resource') {
    res.status(200).json(protectedResourceMetadata());
    return;
  }
  if (kind === 'oauth-authorization-server' || kind === 'openid-configuration') {
    res.status(200).json(authorizationServerMetadata());
    return;
  }
  res.status(404).json({ error: 'not_found' });
});
