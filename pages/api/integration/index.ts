import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import {
  abuseChSettingsView,
  abuseIpdbSettingsView,
  checkHttpUrl,
  checkSecureUrl,
  mispSettingsView,
  saveAbuseChSettings,
  saveAbuseIpdbSettings,
  saveMispSettings,
  jiraSettingsView,
  saveJiraSettings,
  saveWebSearchSettings,
  WEB_SEARCH_PROVIDERS,
  WebSearchProvider,
  webSearchSettingsView
} from '@/utils/integrations';
import { detectionsAiStatus } from '@/utils/detections-ai';
import { GithubKind, githubSyncSettingsView, saveGithubSyncSettings } from '@/utils/github-sync';
import { emailInput } from '@/utils/mail/email-form';
import { emailSettingsView, removeEmailSettings, saveEmailSettings } from '@/utils/mail/email-settings';

// Admin > Integrations. Keys are write-only: the page only learns whether
// one is stored.
const view = async () => ({
  jira: await jiraSettingsView(),
  webSearch: await webSearchSettingsView(),
  abuseIpdb: await abuseIpdbSettingsView(),
  abuseCh: await abuseChSettingsView(),
  misp: await mispSettingsView(),
  email: await emailSettingsView(),
  detectionsAi: await detectionsAiStatus(),
  githubSync: await githubSyncSettingsView()
});

// undefined keeps the stored key, '' removes it.
const keyInput = (body: Record<string, unknown>): string | undefined => {
  if (body.clearKey === true) return '';
  const key = bodyString(body, 'apiKey', 2000);
  return key || undefined;
};

export default apiHandler({
  GET: async (_req, res) => {
    res.status(200).json({ isSuccess: true, message: 'OK', data: await view() });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.type === 'jira') {
      const url = bodyString(body, 'url', 500);
      const username = bodyString(body, 'username', 200);
      if (url) checkSecureUrl(url, 'Jira URL');
      if (url && !username) throw new ApiError(400, 'Give the Jira user (email for Jira Cloud).');
      await saveJiraSettings({ url, username, apiKey: keyInput(body) }, session.id);
      res.status(200).json({ isSuccess: true, message: url ? 'Jira connection saved.' : 'Jira connection removed.', data: await view() });
      return;
    }
    if (body.type === 'web-search') {
      const provider = String(body.provider ?? 'builtin') as WebSearchProvider;
      if (!WEB_SEARCH_PROVIDERS.includes(provider)) throw new ApiError(400, 'Unknown search backend.');
      const url = bodyString(body, 'url', 500);
      if (provider === 'searxng') checkHttpUrl(url, 'SearXNG URL');
      await saveWebSearchSettings({ provider, url: provider === 'searxng' ? url : '', apiKey: keyInput(body) }, session.id);
      res.status(200).json({ isSuccess: true, message: 'Web search settings saved.', data: await view() });
      return;
    }
    if (body.type === 'abuseipdb') {
      const apiKey = keyInput(body);
      await saveAbuseIpdbSettings({ apiKey }, session.id);
      res.status(200).json({
        isSuccess: true,
        message: apiKey === '' ? 'AbuseIPDB connection removed.' : 'AbuseIPDB connection saved.',
        data: await view()
      });
      return;
    }
    if (body.type === 'abusech') {
      const apiKey = keyInput(body);
      await saveAbuseChSettings({ apiKey }, session.id);
      res.status(200).json({
        isSuccess: true,
        message: apiKey === '' ? 'abuse.ch key removed.' : 'abuse.ch key saved.',
        data: await view()
      });
      return;
    }
    if (body.type === 'misp') {
      const url = bodyString(body, 'url', 500);
      if (url) checkSecureUrl(url, 'MISP URL');
      const raw = (body.import ?? {}) as Record<string, unknown>;
      const tags = (Array.isArray(raw.tags) ? raw.tags : String(raw.tags ?? '').split(','))
        .map((tag) => String(tag).trim().slice(0, 200))
        .filter(Boolean);
      await saveMispSettings(
        {
          url,
          apiKey: keyInput(body),
          verifyTls: body.verifyTls !== false,
          import: { enabled: raw.enabled === true, days: Number(raw.days) || 7, tags }
        },
        session.id
      );
      res.status(200).json({ isSuccess: true, message: url ? 'MISP connection saved.' : 'MISP connection removed.', data: await view() });
      return;
    }
    if (body.type === 'email') {
      if (body.remove === true) {
        await removeEmailSettings();
        res.status(200).json({ isSuccess: true, message: 'Email settings removed.', data: await view() });
        return;
      }
      await saveEmailSettings(emailInput(body), session.id);
      res.status(200).json({ isSuccess: true, message: 'Email settings saved.', data: await view() });
      return;
    }
    if (body.type === 'github-sync') {
      const kind = String(body.kind ?? 'github') as GithubKind;
      if (kind !== 'github' && kind !== 'ghe') throw new ApiError(400, 'Choose GitHub.com or GitHub Enterprise.');
      const repoUrl = bodyString(body, 'repoUrl', 500);
      await saveGithubSyncSettings({ kind, repoUrl, branch: bodyString(body, 'branch', 100), token: keyInput(body) }, session.id);
      res.status(200).json({
        isSuccess: true,
        message: repoUrl ? 'GitHub Sync settings saved.' : 'GitHub Sync settings removed.',
        data: await view()
      });
      return;
    }
    throw new ApiError(400, 'Unknown integration.');
  }
});
