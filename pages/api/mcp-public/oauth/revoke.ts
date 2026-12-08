import { publicEndpoint } from '@/utils/mcp-http';
import { revokeToken } from '@/utils/mcp-server';

// OAuth token revocation (RFC 7009): always 200.
export default publicEndpoint(['POST'], async (req, res) => {
  await revokeToken(req);
  res.status(200).json({});
});
