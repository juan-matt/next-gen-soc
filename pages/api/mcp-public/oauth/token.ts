import { publicEndpoint } from '@/utils/mcp-http';
import { exchangeToken } from '@/utils/mcp-server';

// OAuth token endpoint: authorization_code (with PKCE) and refresh_token (rotated).
export default publicEndpoint(['POST'], async (req, res) => {
  res.setHeader('Pragma', 'no-cache');
  res.status(200).json(await exchangeToken(req));
});
