import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import {
  abuseIpdbAxios,
  getAbuseChKey,
  getAbuseIpdbKey,
  getMispConfig,
  mispAxios,
  normaliseMispUrl
} from '@/utils/integrations';
import { builtinSearchConfig, checkHttpUrl,
  checkSecureUrl, getJiraConfig, getWebSearchConfig, jiraAxios, normaliseJiraUrl, WEB_SEARCH_PROVIDERS, WebSearchProvider } from '@/utils/integrations';
import { runSearch, SEARCH_PROVIDER_LABEL } from '@/utils/web-search';
import axios from 'axios';
import { apiBaseFor, checkRepository, cleanGithubBranch, getGithubSyncConfig, GithubKind, parseRepoUrl } from '@/utils/github-sync';
import { encrypt } from '@/utils/encryption';
import { emailInput } from '@/utils/mail/email-form';
import { checkEmails, getEmailConfig, IStoredEmail, sendWith } from '@/utils/mail/email-settings';

// Tries the values in the form (or the stored ones when a field is left
// empty) without saving them. Read-only calls only.
export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.type === 'github-sync') {
      const kind = String(body.kind ?? 'github') as GithubKind;
      if (kind !== 'github' && kind !== 'ghe') throw new ApiError(400, 'Choose GitHub.com or GitHub Enterprise.');
      const parsed = parseRepoUrl(bodyString(body, 'repoUrl', 500), kind);
      const stored = await getGithubSyncConfig();
      // The stored token is only sent to the stored repository.
      const token = bodyString(body, 'apiKey', 2000) || (stored && stored.repoUrl === parsed.repoUrl && stored.kind === kind ? stored.token : '');
      if (!token) throw new ApiError(400, 'Give the access token (a new repository needs the token again).');
      const branch = cleanGithubBranch(bodyString(body, 'branch', 100));
      const repo = await checkRepository({ apiBase: apiBaseFor(kind, parsed.host), token, owner: parsed.owner, repo: parsed.repo, branch });
      const problems = [
        !repo.isPrivate ? `the repository is ${repo.visibility}: GitHub Sync only writes to a private repository` : '',
        !repo.canPush ? 'the token cannot push to it' : '',
        !repo.branchExists ? `branch ${branch} does not exist` : ''
      ].filter(Boolean);
      if (problems.length) throw new ApiError(400, `Connected to ${repo.fullName}, but ${problems.join('; ')}.`);
      res.status(200).json({ isSuccess: true, message: `Connected to ${repo.fullName} (private, branch ${branch}, push allowed).` });
      return;
    }
    if (body.type === 'jira') {
      const stored = await getJiraConfig();
      const url = normaliseJiraUrl(bodyString(body, 'url', 500) || stored?.url || '');
      const username = bodyString(body, 'username', 200) || stored?.username || '';
      // The stored token is only sent to the stored Jira, never to a new URL.
      const apiKey = bodyString(body, 'apiKey', 2000) || (stored && stored.url === url ? stored.apiKey : '');
      if (!url || !username || !apiKey) throw new ApiError(400, 'Fill in the Jira URL, user and API token first (a new URL needs the token again).');
      checkSecureUrl(url, 'Jira URL');
      try {
        const { data } = await jiraAxios({ url, username, apiKey }, 20_000).get('rest/api/2/myself');
        res.status(200).json({
          isSuccess: true,
          message: `Connected to Jira as ${data?.displayName ?? username}.`,
          data: { displayName: data?.displayName ?? null }
        });
      } catch (error) {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        throw new ApiError(
          400,
          status === 401 || status === 403
            ? 'Jira rejected the user or API token.'
            : status === 404
              ? 'Jira answered 404: check the URL (for Jira Cloud: https://<site>.atlassian.net).'
              : `Could not reach Jira${status ? ` (${status})` : axios.isAxiosError(error) ? ` (${error.code})` : ''}.`
        );
      }
      return;
    }
    if (body.type === 'web-search') {
      const provider = String(body.provider ?? 'builtin') as WebSearchProvider;
      if (!WEB_SEARCH_PROVIDERS.includes(provider)) throw new ApiError(400, 'Choose a search backend first.');
      const builtin = builtinSearchConfig();
      if (provider === 'builtin' && !builtin) throw new ApiError(400, 'The built-in SearXNG is not part of this AgenticSOC stack (SEARXNG_URL is empty).');
      const stored = await getWebSearchConfig();
      const apiKey = bodyString(body, 'apiKey', 2000) || (stored?.provider === provider ? stored.apiKey : '');
      const url =
        provider === 'builtin'
          ? (builtin?.url ?? '')
          : provider === 'searxng'
            ? checkHttpUrl(bodyString(body, 'url', 500), 'SearXNG URL').replace(/\/+$/, '')
            : '';
      if ((provider === 'tavily' || provider === 'brave') && !apiKey) throw new ApiError(400, 'Enter the API key first.');
      try {
        const hits = await runSearch({ provider, apiKey, url }, 'latest cybersecurity news', 5);
        res.status(200).json({
          isSuccess: true,
          message: `${SEARCH_PROVIDER_LABEL[provider]} works: ${hits.length} result(s) for a test search.`,
          data: { results: hits.slice(0, 5).map((h) => ({ title: h.title, url: h.url })) }
        });
      } catch (error) {
        throw new ApiError(400, error instanceof Error ? error.message : 'The search failed.');
      }
      return;
    }
    if (body.type === 'abuseipdb') {
      const apiKey = bodyString(body, 'apiKey', 2000) || (await getAbuseIpdbKey()) || '';
      if (!apiKey) throw new ApiError(400, 'Enter the AbuseIPDB API key first.');
      try {
        // A lookup of a well-known public resolver: uses one check from the daily quota.
        const response = await abuseIpdbAxios(apiKey).get('check', { params: { ipAddress: '8.8.8.8', maxAgeInDays: 30 } });
        const remaining = response.headers['x-ratelimit-remaining'];
        const limit = response.headers['x-ratelimit-limit'];
        res.status(200).json({
          isSuccess: true,
          message: `AbuseIPDB works${remaining !== undefined ? `: ${remaining} of ${limit ?? '?'} checks left today` : ''}.`
        });
      } catch (error) {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        throw new ApiError(
          400,
          status === 401 || status === 403
            ? 'AbuseIPDB rejected the API key.'
            : status === 429
              ? 'AbuseIPDB daily quota is used up. Try again tomorrow.'
              : `Could not reach AbuseIPDB${status ? ` (${status})` : axios.isAxiosError(error) ? ` (${error.code})` : ''}.`
        );
      }
      return;
    }
    if (body.type === 'abusech') {
      const apiKey = bodyString(body, 'apiKey', 2000) || (await getAbuseChKey()) || '';
      if (!apiKey) throw new ApiError(400, 'Enter the abuse.ch Auth-Key first.');
      try {
        const response = await axios.post(
          'https://threatfox-api.abuse.ch/api/v1/',
          { query: 'get_iocs', days: 1 },
          { headers: { 'Auth-Key': apiKey }, timeout: 30_000 }
        );
        const status = (response.data as { query_status?: string })?.query_status;
        if (status && status !== 'ok' && status !== 'no_result') throw new ApiError(400, `abuse.ch answered: ${status}.`);
        res.status(200).json({ isSuccess: true, message: 'abuse.ch works: URLhaus and ThreatFox will be pulled with the Threat Feeds.' });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        throw new ApiError(400, status === 401 || status === 403 ? 'abuse.ch rejected the Auth-Key.' : `Could not reach abuse.ch${status ? ` (${status})` : ''}.`);
      }
      return;
    }
    if (body.type === 'misp') {
      const stored = await getMispConfig();
      const url = normaliseMispUrl(bodyString(body, 'url', 500) || stored?.url || '');
      // The stored key is only sent to the stored MISP, never to a new URL.
      const apiKey = bodyString(body, 'apiKey', 2000) || (stored && stored.url === url ? stored.apiKey : '');
      if (!url || !apiKey) throw new ApiError(400, 'Fill in the MISP URL and API key first (a new URL needs the key again).');
      checkSecureUrl(url, 'MISP URL');
      const client = mispAxios({ url, apiKey, verifyTls: body.verifyTls !== false });
      try {
        const { data: version } = await client.get('servers/getVersion');
        const me = await client.get('users/view/me').then((r) => r.data).catch(() => null);
        const org = me?.Organisation?.name;
        const role = me?.Role?.name;
        res.status(200).json({
          isSuccess: true,
          message: `Connected to MISP ${version?.version ?? ''}${org ? ` as ${org}` : ''}${role ? ` (role ${role})` : ''}.`.replace(/\s+\./, '.')
        });
      } catch (error) {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        const code = axios.isAxiosError(error) ? error.code : undefined;
        throw new ApiError(
          400,
          status === 401 || status === 403
            ? 'MISP rejected the API key.'
            : status === 404
              ? 'MISP answered 404: check the URL (the base URL of the MISP web interface).'
              : code && /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(code)
                ? `MISP's certificate is not trusted (${code}). If it uses its own certificate, turn off "Check the TLS certificate".`
                : `Could not reach MISP${status ? ` (${status})` : code ? ` (${code})` : ''}.`
        );
      }
      return;
    }
    // Sends one test email with the values in the form; empty secrets use
    // the stored ones (only for the same server or app).
    if (body.type === 'email') {
      const input = emailInput(body);
      let testTo = '';
      try {
        testTo = checkEmails(bodyString(body, 'testTo', 200), 'Send the test to');
      } catch (error) {
        throw new ApiError(400, error instanceof Error ? error.message : 'Give one address for the test.');
      }
      if (!testTo || testTo.includes(',')) throw new ApiError(400, 'Give one address to send the test to.');
      const stored = await getEmailConfig();
      const config: IStoredEmail = {
        ...input,
        smtp: {
          ...input.smtp,
          password: input.smtp.password ? encrypt(input.smtp.password) : stored?.smtp?.host === input.smtp.host ? stored?.smtp?.password : undefined
        },
        microsoft365: {
          ...input.microsoft365,
          clientSecret: input.microsoft365.clientSecret
            ? encrypt(input.microsoft365.clientSecret)
            : stored?.microsoft365?.clientId === input.microsoft365.clientId
              ? stored?.microsoft365?.clientSecret
              : undefined
        },
        mailtrap: { ...input.mailtrap, apiToken: input.mailtrap.apiToken ? encrypt(input.mailtrap.apiToken) : stored?.mailtrap?.apiToken }
      };
      try {
        await sendWith(config, {
          subject: 'AgenticSOC test email',
          html: `<p>This is a test email from AgenticSOC (Admin &gt; Integrations &gt; Email).</p><p>Sent through <b>${input.provider}</b> from <b>${input.fromEmail}</b> at ${new Date().toISOString()}.</p><p><em>This mailbox does not take replies.</em></p>`,
          to: [testTo]
        });
      } catch (error) {
        throw new ApiError(400, `The test email was not sent: ${error instanceof Error ? error.message : String(error)}`);
      }
      res.status(200).json({ isSuccess: true, message: `Test email sent to ${testTo}. Check the inbox (and the spam folder).` });
      return;
    }
    throw new ApiError(400, 'Unknown integration.');
  }
});
