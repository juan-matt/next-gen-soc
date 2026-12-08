import { publicEndpoint } from '@/utils/mcp-http';
import { OAuthError, startAuthorize } from '@/utils/mcp-server';

// OAuth authorize: checks the request, then sends the browser to the AgenticSOC
// consent page (login and 2FA first if needed).
export default publicEndpoint(['GET'], async (req, res) => {
  try {
    res.redirect(302, await startAuthorize(req.query));
  } catch (error) {
    if (!(error instanceof OAuthError)) throw error;
    // Unknown client or redirect: never redirect to an unchecked URL.
    res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
    const text = error.message.replace(/[<>&"]/g, '');
    res.end(`<!doctype html><meta charset="utf-8"><title>AgenticSOC</title><body style="font-family:sans-serif;max-width:560px;margin:60px auto"><h3>AgenticSOC could not start the connection</h3><p>${text}</p></body>`);
  }
});
