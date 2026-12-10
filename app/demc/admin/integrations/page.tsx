'use client';

import GithubSyncSection, { IGithubSyncView } from '@/components/admin/GithubSyncSection';
import MdrIntegrationSection from '@/components/admin/MdrIntegrationSection';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs, Button, Chip, FormControlLabel, MenuItem, Paper, Switch, TextField } from '@mui/material';
import { ReactElement, ReactNode, useEffect, useState } from 'react';

type SearchProvider = 'builtin' | 'tavily' | 'brave' | 'searxng';

interface IIntegrations {
  jira: { url: string; username: string; hasKey: boolean; source: 'settings' | 'environment' | 'none' };
  webSearch: { provider: SearchProvider; url: string; hasKey: boolean; builtinAvailable: boolean };
  abuseIpdb: { hasKey: boolean };
  abuseCh: { hasKey: boolean };
  githubSync: IGithubSyncView;
  detectionsAi: { connected: boolean; connectedAt: string | null; connectedBy: string | null; lastError: string | null };
  misp: { url: string; hasKey: boolean; verifyTls: boolean; import: { enabled: boolean; days: number; tags: string[] } };
  email: {
    source: 'settings' | 'environment' | 'none';
    provider: EmailProvider;
    fromEmail: string;
    fromName: string;
    to: string;
    cc: string;
    ccLogAbsence: string;
    smtp: { host: string; port: number; security: 'tls' | 'starttls' | 'none'; username: string; hasPassword: boolean };
    microsoft365: { tenantId: string; clientId: string; hasSecret: boolean };
    mailtrap: { category: string; hasToken: boolean };
  };
}

type EmailProvider = 'smtp' | 'microsoft365' | 'mailtrap';
const EMAIL_OPTIONS: { value: EmailProvider; label: string; hint: string }[] = [
  {
    value: 'smtp',
    label: 'SMTP',
    hint: 'Any mail server: Google Workspace (smtp.gmail.com, app password), Microsoft 365 (smtp.office365.com), or your own server.'
  },
  {
    value: 'microsoft365',
    label: 'Microsoft 365 (Graph API)',
    hint: 'Sends from a Microsoft 365 mailbox through an Azure app registration with the Mail.Send application permission. No SMTP needed.'
  },
  {
    value: 'mailtrap',
    label: 'Mailtrap (Sending API)',
    hint: 'Mailtrap email sending. The sender domain must be verified in Mailtrap (SPF and DKIM records).'
  }
];
const SMTP_PRESETS: { label: string; host: string; port: number; security: 'tls' | 'starttls' | 'none' }[] = [
  { label: 'Microsoft 365', host: 'smtp.office365.com', port: 587, security: 'starttls' },
  { label: 'Google Workspace / Gmail', host: 'smtp.gmail.com', port: 587, security: 'starttls' },
  { label: 'Mailtrap SMTP', host: 'live.smtp.mailtrap.io', port: 587, security: 'starttls' }
];

type TestResult = { ok: boolean; text: string } | null;

function TestAlert(props: { result: TestResult }): ReactElement | null {
  if (!props.result) return null;
  return (
    <Alert severity={props.result.ok ? 'success' : 'error'} className="mt-3">
      {props.result.text}
    </Alert>
  );
}

const SEARCH_OPTIONS: { value: SearchProvider; label: string; hint: string }[] = [
  { value: 'builtin', label: 'SearXNG (built-in)', hint: 'The SearXNG server inside the AgenticSOC stack. No key needed. Recommended.' },
  { value: 'tavily', label: 'Tavily', hint: 'Search API made for AI research. Get a key at tavily.com (free monthly credits).' },
  { value: 'brave', label: 'Brave Search', hint: 'Brave Search API. Get a key at api-dashboard.search.brave.com.' },
  { value: 'searxng', label: 'SearXNG (other server)', hint: 'Another SearXNG server, with the JSON format turned on. No key needed.' }
];

function Section(props: { title: string; subtitle: string; status: ReactNode; children: ReactNode }): ReactElement {
  const { t } = useI18n();
  return (
    <Paper variant="outlined" className="p-4" sx={{ borderRadius: 3 }}>
      <Box className="flex flex-wrap items-center justify-between gap-2">
        <Box className="text-lg font-semibold">{t(props.title)}</Box>
        {props.status}
      </Box>
      <Box className="mt-0.5 mb-4 text-sm" sx={{ color: 'text.secondary' }}>
        {t(props.subtitle)}
      </Box>
      {props.children}
    </Paper>
  );
}

// Secret field: empty means "keep the stored key".
function KeyField(props: {
  label: string;
  value: string;
  hasKey: boolean;
  onChange: (value: string) => void;
  helper?: string;
}): ReactElement {
  const { t } = useI18n();
  return (
    <TextField
      size="small"
      fullWidth
      type="password"
      autoComplete="new-password"
      label={t(props.label)}
      value={props.value}
      onChange={(e): void => props.onChange(e.target.value)}
      placeholder={props.hasKey ? t('Stored. Leave empty to keep it.') : ''}
      slotProps={{ inputLabel: { shrink: true } }}
      helperText={props.helper ? t(props.helper) : undefined}
    />
  );
}

export default function IntegrationsPage(): ReactElement {
  const { t } = useI18n();
  const { run } = useTiAction();
  const { data, mutate } = useTiData<IIntegrations>('/api/integration');

  const [jira, setJira] = useState({ url: '', username: '', apiKey: '' });
  const [search, setSearch] = useState<{ provider: SearchProvider; url: string; apiKey: string }>({
    provider: 'builtin',
    url: '',
    apiKey: ''
  });
  const [abuseKey, setAbuseKey] = useState('');
  const [abuseTest, setAbuseTest] = useState<TestResult>(null);
  const [abuseChKey, setAbuseChKey] = useState('');
  const [abuseChTest, setAbuseChTest] = useState<TestResult>(null);
  const [detectionsTest, setDetectionsTest] = useState<TestResult>(null);

  // Back from the detections.ai sign-in (see api/integration/detections-ai/callback).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get('detections-ai-error');
    if (params.get('detections-ai') === 'connected') setDetectionsTest({ ok: true, text: t('detections.ai connected.') });
    else if (error) setDetectionsTest({ ok: false, text: error });
    if (params.has('detections-ai') || error) window.history.replaceState(null, '', window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [misp, setMisp] = useState({ url: '', apiKey: '', verifyTls: true, importEnabled: false, importDays: 7, importTags: '' });
  const [mispTest, setMispTest] = useState<TestResult>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState({
    provider: 'smtp' as EmailProvider,
    fromEmail: '',
    fromName: '',
    to: '',
    cc: '',
    ccLogAbsence: '',
    smtp: { host: '', port: 587, security: 'starttls' as 'tls' | 'starttls' | 'none', username: '', password: '' },
    microsoft365: { tenantId: '', clientId: '', clientSecret: '' },
    mailtrap: { apiToken: '', category: '' },
    testTo: ''
  });
  const [emailTest, setEmailTest] = useState<TestResult>(null);
  const [jiraTest, setJiraTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [searchTest, setSearchTest] = useState<{ ok: boolean; text: string; results?: { title: string; url: string }[] } | null>(null);

  useEffect(() => {
    if (!data) return;
    setJira({ url: data.jira.url, username: data.jira.username, apiKey: '' });
    setSearch({ provider: data.webSearch.provider, url: data.webSearch.url, apiKey: '' });
    setAbuseKey('');
    setEmail((current) => ({
      provider: data.email.provider,
      fromEmail: data.email.fromEmail,
      fromName: data.email.fromName,
      to: data.email.to,
      cc: data.email.cc,
      ccLogAbsence: data.email.ccLogAbsence,
      smtp: { host: data.email.smtp.host, port: data.email.smtp.port, security: data.email.smtp.security, username: data.email.smtp.username, password: '' },
      microsoft365: { tenantId: data.email.microsoft365.tenantId, clientId: data.email.microsoft365.clientId, clientSecret: '' },
      mailtrap: { apiToken: '', category: data.email.mailtrap.category },
      testTo: current.testTo
    }));
    setMisp({
      url: data.misp.url,
      apiKey: '',
      verifyTls: data.misp.verifyTls,
      importEnabled: data.misp.import.enabled,
      importDays: data.misp.import.days,
      importTags: data.misp.import.tags.join(', ')
    });
  }, [data]);

  const act = async (
    name: string,
    method: 'put' | 'post',
    url: string,
    body: Record<string, unknown>,
    label: string
  ): Promise<{ isSuccess: boolean; message: string; data?: unknown }> => {
    setBusy(name);
    const response = (await run(method, url, body, label)) as { isSuccess: boolean; message: string; data?: unknown };
    setBusy(null);
    return response;
  };

  const saveJira = async (clear = false): Promise<void> => {
    if (clear && !window.confirm(t('Remove the Jira connection? SOC Metrics, ticket checking and AI Chat stop using Jira.'))) return;
    const body = clear
      ? { type: 'jira', url: '', username: '', clearKey: true }
      : { type: 'jira', url: jira.url, username: jira.username, apiKey: jira.apiKey };
    const response = await act('jira-save', 'put', '/api/integration', body, 'Saving...');
    if (response.isSuccess) {
      setJiraTest(null);
      await mutate();
    }
  };

  const testJira = async (): Promise<void> => {
    const response = await act('jira-test', 'post', '/api/integration/test', { type: 'jira', ...jira }, 'Testing...');
    setJiraTest({ ok: response.isSuccess, text: response.message });
  };

  const saveSearch = async (): Promise<void> => {
    const response = await act('search-save', 'put', '/api/integration', { type: 'web-search', ...search }, 'Saving...');
    if (response.isSuccess) await mutate();
  };

  const testSearch = async (): Promise<void> => {
    const response = await act('search-test', 'post', '/api/integration/test', { type: 'web-search', ...search }, 'Testing...');
    const results = (response.data as { results?: { title: string; url: string }[] } | undefined)?.results;
    setSearchTest({ ok: response.isSuccess, text: response.message, results });
  };

  const saveAbuse = async (clear = false): Promise<void> => {
    if (clear && !window.confirm(t('Remove the AbuseIPDB connection?'))) return;
    const body = clear ? { type: 'abuseipdb', clearKey: true } : { type: 'abuseipdb', apiKey: abuseKey };
    const response = await act('abuse-save', 'put', '/api/integration', body, 'Saving...');
    if (response.isSuccess) {
      setAbuseTest(null);
      await mutate();
    }
  };

  const testAbuse = async (): Promise<void> => {
    const response = await act('abuse-test', 'post', '/api/integration/test', { type: 'abuseipdb', apiKey: abuseKey }, 'Testing...');
    setAbuseTest({ ok: response.isSuccess, text: response.message });
  };

  const saveAbuseCh = async (clear = false): Promise<void> => {
    if (clear && !window.confirm(t('Remove the abuse.ch key?'))) return;
    const body = clear ? { type: 'abusech', clearKey: true } : { type: 'abusech', apiKey: abuseChKey };
    const response = await act('abusech-save', 'put', '/api/integration', body, 'Saving...');
    if (response.isSuccess) {
      setAbuseChTest(null);
      setAbuseChKey('');
      await mutate();
    }
  };

  const testAbuseCh = async (): Promise<void> => {
    const response = await act('abusech-test', 'post', '/api/integration/test', { type: 'abusech', apiKey: abuseChKey }, 'Testing...');
    setAbuseChTest({ ok: response.isSuccess, text: response.message });
  };

  const detectionsAi = async (action: 'connect' | 'test' | 'disconnect'): Promise<void> => {
    if (action === 'disconnect' && !window.confirm(t('Disconnect detections.ai?'))) return;
    const response = await act(`detections-${action}`, 'post', '/api/integration/detections-ai/connect', { action }, action === 'connect' ? 'Opening detections.ai...' : 'Working...');
    if (action === 'connect' && response.isSuccess) {
      window.location.href = (response.data as { url: string }).url;
      return;
    }
    setDetectionsTest({ ok: response.isSuccess, text: response.message });
    if (action === 'disconnect') await mutate();
  };

  const saveMisp = async (clear = false): Promise<void> => {
    if (clear && !window.confirm(t('Remove the MISP connection?'))) return;
    const body = clear
      ? { type: 'misp', url: '', verifyTls: true, clearKey: true }
      : {
          type: 'misp',
          url: misp.url,
          apiKey: misp.apiKey,
          verifyTls: misp.verifyTls,
          import: { enabled: misp.importEnabled, days: misp.importDays, tags: misp.importTags }
        };
    const response = await act('misp-save', 'put', '/api/integration', body, 'Saving...');
    if (response.isSuccess) {
      setMispTest(null);
      await mutate();
    }
  };

  const testMisp = async (): Promise<void> => {
    const response = await act('misp-test', 'post', '/api/integration/test', { type: 'misp', ...misp }, 'Testing...');
    setMispTest({ ok: response.isSuccess, text: response.message });
  };

  const saveEmail = async (remove = false): Promise<void> => {
    if (remove && !window.confirm(t('Remove the email settings? AgenticSOC stops sending email (or goes back to the server environment).'))) return;
    const response = await act('email-save', 'put', '/api/integration', remove ? { type: 'email', remove: true } : { type: 'email', ...email }, 'Saving...');
    if (response.isSuccess) {
      setEmailTest(null);
      await mutate();
    }
  };
  const testEmail = async (): Promise<void> => {
    const response = await act('email-test', 'post', '/api/integration/test', { type: 'email', ...email }, 'Sending a test email...');
    setEmailTest({ ok: response.isSuccess, text: response.message });
  };

  const connectedChip = (connected: boolean): ReactElement =>
    connected ? (
      <Chip size="small" color="success" variant="outlined" label={t('Connected')} />
    ) : (
      <Chip size="small" label={t('Not connected')} />
    );

  const jiraStatus = !data ? null : data.jira.source === 'none' ? (
    <Chip size="small" label={t('Not connected')} />
  ) : (
    <Chip
      size="small"
      color="success"
      variant="outlined"
      label={data.jira.source === 'environment' ? t('Connected (from server environment)') : t('Connected')}
    />
  );
  const searchOption = SEARCH_OPTIONS.find((o) => o.value === search.provider) ?? SEARCH_OPTIONS[0];
  const searchReady =
    !!data &&
    (data.webSearch.provider === 'builtin'
      ? data.webSearch.builtinAvailable
      : data.webSearch.provider === 'searxng'
        ? !!data.webSearch.url
        : data.webSearch.hasKey);
  const sameProvider = data?.webSearch.provider === search.provider;

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Admin</T>
        </Box>
        <Box className="text-sm font-bold">
          <T>Integrations</T>
        </Box>
      </Breadcrumbs>
      <Box>
        <Box className="text-2xl font-bold">{t('Integrations')}</Box>
        <Box className="text-sm" sx={{ color: 'text.secondary' }}>
          {t('Connections to outside services. Keys are stored encrypted and are never shown again after saving.')}
        </Box>
      </Box>

      <Section
        title="Email"
        subtitle="One sender (for example noreply@your-domain) for every email AgenticSOC sends: Broadcast, secret key expiry reminders, SOAR update notices and log absence alerts."
        status={
          !data ? null : data.email.source === 'none' ? (
            <Chip size="small" label={t('Not set')} />
          ) : (
            <Chip
              size="small"
              color="success"
              variant="outlined"
              label={`${t(EMAIL_OPTIONS.find((o) => o.value === data.email.provider)?.label ?? '')}${data.email.source === 'environment' ? ` · ${t('from server environment')}` : ''}`}
            />
          )
        }
      >
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
          <TextField
            select
            size="small"
            label={t('Send with')}
            value={email.provider}
            onChange={(e): void => {
              setEmail({ ...email, provider: e.target.value as EmailProvider });
              setEmailTest(null);
            }}
            helperText={t(EMAIL_OPTIONS.find((o) => o.value === email.provider)?.hint ?? '')}
            sx={{ gridColumn: { md: '1 / span 2' } }}
          >
            {EMAIL_OPTIONS.map((o) => (
              <MenuItem key={o.value} value={o.value}>
                {t(o.label)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label={t('From (sender address)')}
            placeholder="noreply@your-domain.com"
            value={email.fromEmail}
            onChange={(e): void => setEmail({ ...email, fromEmail: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            helperText={
              email.provider === 'microsoft365'
                ? t('A Microsoft 365 mailbox (a shared mailbox works, no licence needed).')
                : email.provider === 'smtp'
                  ? t('Most servers only allow the address of the SMTP user or one of its aliases.')
                  : t('An address on the domain verified in Mailtrap.')
            }
          />
          <TextField
            size="small"
            label={t('Sender name')}
            placeholder="AgenticSOC - Security Operations"
            value={email.fromName}
            onChange={(e): void => setEmail({ ...email, fromName: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          {email.provider === 'smtp' ? (
            <>
              <Box className="flex flex-wrap items-center gap-1 text-xs" sx={{ gridColumn: { md: '1 / span 2' }, color: 'text.secondary' }}>
                {t('Presets:')}
                {SMTP_PRESETS.map((preset) => (
                  <Chip
                    key={preset.label}
                    size="small"
                    variant="outlined"
                    label={preset.label}
                    onClick={(): void => setEmail({ ...email, smtp: { ...email.smtp, host: preset.host, port: preset.port, security: preset.security } })}
                  />
                ))}
              </Box>
              <TextField
                size="small"
                label={t('SMTP server')}
                placeholder="smtp.office365.com"
                value={email.smtp.host}
                onChange={(e): void => setEmail({ ...email, smtp: { ...email.smtp, host: e.target.value } })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <Box className="grid grid-cols-2 gap-3">
                <TextField
                  size="small"
                  type="number"
                  label={t('Port')}
                  value={email.smtp.port}
                  onChange={(e): void => setEmail({ ...email, smtp: { ...email.smtp, port: Number(e.target.value) } })}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  select
                  size="small"
                  label={t('Security')}
                  value={email.smtp.security}
                  onChange={(e): void =>
                    setEmail({ ...email, smtp: { ...email.smtp, security: e.target.value as 'tls' | 'starttls' | 'none' } })
                  }
                >
                  <MenuItem value="starttls">STARTTLS (587)</MenuItem>
                  <MenuItem value="tls">SSL/TLS (465)</MenuItem>
                  <MenuItem value="none">{t('None (internal relay only)')}</MenuItem>
                </TextField>
              </Box>
              <TextField
                size="small"
                label={t('SMTP user')}
                placeholder="noreply@your-domain.com"
                value={email.smtp.username}
                onChange={(e): void => setEmail({ ...email, smtp: { ...email.smtp, username: e.target.value } })}
                slotProps={{ inputLabel: { shrink: true } }}
                helperText={t('Leave empty for a relay that needs no login.')}
              />
              <KeyField
                label="SMTP password"
                value={email.smtp.password}
                hasKey={!!data?.email.smtp.hasPassword && email.smtp.host === data?.email.smtp.host}
                onChange={(value): void => setEmail({ ...email, smtp: { ...email.smtp, password: value } })}
                helper="Google: an app password (2-step verification on). Microsoft 365: the mailbox password, with SMTP AUTH turned on for it."
              />
            </>
          ) : email.provider === 'microsoft365' ? (
            <>
              <TextField
                size="small"
                label={t('Tenant ID')}
                value={email.microsoft365.tenantId}
                onChange={(e): void => setEmail({ ...email, microsoft365: { ...email.microsoft365, tenantId: e.target.value } })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                size="small"
                label={t('Client ID (application ID)')}
                value={email.microsoft365.clientId}
                onChange={(e): void => setEmail({ ...email, microsoft365: { ...email.microsoft365, clientId: e.target.value } })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <Box sx={{ gridColumn: { md: '1 / span 2' } }}>
                <KeyField
                  label="Client secret"
                  value={email.microsoft365.clientSecret}
                  hasKey={!!data?.email.microsoft365.hasSecret && email.microsoft365.clientId === data?.email.microsoft365.clientId}
                  onChange={(value): void => setEmail({ ...email, microsoft365: { ...email.microsoft365, clientSecret: value } })}
                  helper="Azure portal > App registrations > your app > Certificates & secrets. API permissions: Microsoft Graph Mail.Send and Mail.Read (application), with admin consent."
                />
              </Box>
            </>
          ) : (
            <>
              <KeyField
                label="Mailtrap API token"
                value={email.mailtrap.apiToken}
                hasKey={!!data?.email.mailtrap.hasToken}
                onChange={(value): void => setEmail({ ...email, mailtrap: { ...email.mailtrap, apiToken: value } })}
                helper="Mailtrap > Sending Domains > your domain > Integration > API."
              />
              <TextField
                size="small"
                label={t('Category (optional)')}
                value={email.mailtrap.category}
                onChange={(e): void => setEmail({ ...email, mailtrap: { ...email.mailtrap, category: e.target.value } })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </>
          )}

          <Box className="mt-1 text-sm font-semibold" sx={{ gridColumn: { md: '1 / span 2' } }}>
            {t('Recipients of the scheduled emails')}
          </Box>
          <TextField
            size="small"
            label={t('To')}
            placeholder="soc-team@your-domain.com"
            value={email.to}
            onChange={(e): void => setEmail({ ...email, to: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            helperText={t('Comma-separated. Broadcast picks its own recipients.')}
          />
          <TextField
            size="small"
            label={t('CC')}
            value={email.cc}
            onChange={(e): void => setEmail({ ...email, cc: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            size="small"
            label={t('CC for log absence alerts')}
            value={email.ccLogAbsence}
            onChange={(e): void => setEmail({ ...email, ccLogAbsence: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            size="small"
            label={t('Send the test to')}
            placeholder="you@your-domain.com"
            value={email.testTo}
            onChange={(e): void => setEmail({ ...email, testTo: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Box>
        <TestAlert result={emailTest} />
        <Box className="mt-3 flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" loading={busy === 'email-save'} onClick={(): Promise<void> => saveEmail()}>
            {t('Save')}
          </Button>
          <Button variant="outlined" loading={busy === 'email-test'} disabled={!email.testTo.trim()} onClick={testEmail}>
            {t('Send test email')}
          </Button>
          {data?.email.source === 'settings' ? (
            <Button color="error" loading={busy === 'email-save'} onClick={(): Promise<void> => saveEmail(true)}>
              {t('Remove')}
            </Button>
          ) : null}
        </Box>
      </Section>

      <Section
        title="Jira"
        subtitle="Used by SOC Metrics, ticket checking, Jira backtest and AI Chat (read-only there)."
        status={jiraStatus}
      >
        {data?.jira.source === 'environment' ? (
          <Alert severity="info" className="mb-3">
            {t('Jira is connected through the server environment (JIRA_URL, JIRA_USERNAME, JIRA_KEY). Saving here takes over from it.')}
          </Alert>
        ) : null}
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
          <TextField
            size="small"
            label={t('Jira URL')}
            placeholder="https://your-site.atlassian.net"
            value={jira.url}
            onChange={(e): void => setJira({ ...jira, url: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            helperText={t('Jira Cloud: https://<site>.atlassian.net. Jira Server / Data Center: its base URL.')}
          />
          <TextField
            size="small"
            label={t('User (email for Jira Cloud)')}
            value={jira.username}
            onChange={(e): void => setJira({ ...jira, username: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Box sx={{ gridColumn: { md: '1 / span 2' } }}>
            <KeyField
              label="API token"
              value={jira.apiKey}
              hasKey={!!data?.jira.hasKey && jira.url.trim().replace(/\/+$/, '') === (data?.jira.url ?? '').replace(/\/+$/, '')}
              onChange={(value): void => setJira({ ...jira, apiKey: value })}
              helper="Jira Cloud: create one at id.atlassian.com > Security > API tokens. A new URL needs the token again."
            />
          </Box>
        </Box>
        {jiraTest ? (
          <Alert severity={jiraTest.ok ? 'success' : 'error'} className="mt-3">
            {jiraTest.text}
          </Alert>
        ) : null}
        <Box className="mt-3 flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" loading={busy === 'jira-save'} onClick={(): Promise<void> => saveJira()}>
            {t('Save')}
          </Button>
          <Button variant="outlined" loading={busy === 'jira-test'} onClick={testJira}>
            {t('Test connection')}
          </Button>
          {data && data.jira.source !== 'none' ? (
            <Button color="error" loading={busy === 'jira-save'} onClick={(): Promise<void> => saveJira(true)}>
              {t('Remove connection')}
            </Button>
          ) : null}
        </Box>
      </Section>

      <Section
        title="Web search"
        subtitle="Lets every AI model search the web for Threat Modelling and Find Articles with AI, directly or through a proxy. AgenticSOC searches, reads the top pages, and the default AI provider writes the notes. Providers with their own web search use it first."
        status={
          searchReady ? (
            <Chip size="small" color="success" variant="outlined" label={t(SEARCH_OPTIONS.find((o) => o.value === data?.webSearch.provider)?.label ?? '')} />
          ) : (
            <Chip size="small" label={t('Not set')} />
          )
        }
      >
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
          <TextField
            select
            size="small"
            label={t('Search backend')}
            value={search.provider}
            onChange={(e): void => {
              setSearch({ ...search, provider: e.target.value as SearchProvider, apiKey: '' });
              setSearchTest(null);
            }}
            helperText={t(searchOption.hint)}
          >
            {SEARCH_OPTIONS.map((o) => (
              <MenuItem key={o.value} value={o.value}>
                {t(o.label)}
              </MenuItem>
            ))}
          </TextField>
          {search.provider === 'searxng' ? (
            <TextField
              size="small"
              label={t('SearXNG URL')}
              placeholder="http://searxng:8080"
              value={search.url}
              onChange={(e): void => setSearch({ ...search, url: e.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          ) : search.provider !== 'builtin' ? (
            <KeyField
              label="API key"
              value={search.apiKey}
              hasKey={!!data?.webSearch.hasKey && sameProvider}
              onChange={(value): void => setSearch({ ...search, apiKey: value })}
            />
          ) : null}
        </Box>
        <Box className="mt-2 text-xs" sx={{ color: 'text.secondary' }}>
          {t('Only the search queries the AI writes go to the search service. For Threat Modelling these come from the company name, website, sector and countries; notes and files are never sent.')}
        </Box>
        {searchTest ? (
          <Alert severity={searchTest.ok ? 'success' : 'error'} className="mt-3">
            {searchTest.text}
            {searchTest.results?.length ? (
              <Box component="ul" className="mt-1 list-disc pl-5 text-xs">
                {searchTest.results.map((r) => (
                  <li key={r.url}>{r.title}</li>
                ))}
              </Box>
            ) : null}
          </Alert>
        ) : null}
        <Box className="mt-3 flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" loading={busy === 'search-save'} onClick={saveSearch}>
            {t('Save')}
          </Button>
          <Button variant="outlined" loading={busy === 'search-test'} onClick={testSearch}>
            {t('Test search')}
          </Button>
        </Box>
      </Section>

      <Section
        title="AbuseIPDB"
        subtitle="IP reputation: how often an IP address was reported for abuse, by whom and when. Only IP addresses are sent to AbuseIPDB."
        status={data ? connectedChip(data.abuseIpdb.hasKey) : null}
      >
        <KeyField
          label="API key"
          value={abuseKey}
          hasKey={!!data?.abuseIpdb.hasKey}
          onChange={setAbuseKey}
          helper="Create one at abuseipdb.com > Account > API. The free plan allows 1,000 checks a day."
        />
        <TestAlert result={abuseTest} />
        <Box className="mt-3 flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" loading={busy === 'abuse-save'} onClick={(): Promise<void> => saveAbuse()}>
            {t('Save')}
          </Button>
          <Button variant="outlined" loading={busy === 'abuse-test'} onClick={testAbuse}>
            {t('Test connection')}
          </Button>
          {data?.abuseIpdb.hasKey ? (
            <Button color="error" loading={busy === 'abuse-save'} onClick={(): Promise<void> => saveAbuse(true)}>
              {t('Remove connection')}
            </Button>
          ) : null}
        </Box>
      </Section>

      <Section
        title="abuse.ch (URLhaus, ThreatFox)"
        subtitle="Malware URLs and IOCs for Threat Intel > Threat Feeds and the IP / URL check. The lists are downloaded; checked values are not sent."
        status={data ? connectedChip(!!data.abuseCh?.hasKey) : null}
      >
        <KeyField
          label="Auth-Key"
          value={abuseChKey}
          hasKey={!!data?.abuseCh?.hasKey}
          onChange={setAbuseChKey}
          helper="Free: sign in at auth.abuse.ch and copy the Auth-Key. Without it URLhaus and ThreatFox are skipped."
        />
        <TestAlert result={abuseChTest} />
        <Box className="mt-3 flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" loading={busy === 'abusech-save'} onClick={(): Promise<void> => saveAbuseCh()}>
            {t('Save')}
          </Button>
          <Button variant="outlined" loading={busy === 'abusech-test'} onClick={testAbuseCh}>
            {t('Test connection')}
          </Button>
          {data?.abuseCh?.hasKey ? (
            <Button color="error" loading={busy === 'abusech-save'} onClick={(): Promise<void> => saveAbuseCh(true)}>
              {t('Remove connection')}
            </Button>
          ) : null}
        </Box>
      </Section>

      <GithubSyncSection data={data?.githubSync} onSaved={mutate} />

      <MdrIntegrationSection />

      <Section
        title="detections.ai"
        subtitle="Detection library used by Use Case > Rule Drafts: when a published rule exists for the behaviour, the AI starts from it and adapts it to the client. Only the rule name and MITRE technique ids are sent. Read-only."
        status={data ? connectedChip(!!data.detectionsAi?.connected) : null}
      >
        <Box className="text-sm">
          {data?.detectionsAi?.connected
            ? t('Connected by {who} on {date}.', { who: data.detectionsAi.connectedBy ?? '-', date: data.detectionsAi.connectedAt ? new Date(data.detectionsAi.connectedAt).toLocaleString() : '-' })
            : t('Connect signs you in to detections.ai and lets AgenticSOC read detections with your access. The token is stored encrypted and refreshed by AgenticSOC.')}
        </Box>
        {data?.detectionsAi?.lastError ? <Alert severity="warning" className="mt-2">{data.detectionsAi.lastError}</Alert> : null}
        <TestAlert result={detectionsTest} />
        <Box className="mt-3 flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" loading={busy === 'detections-connect'} onClick={(): Promise<void> => detectionsAi('connect')}>
            {t(data?.detectionsAi?.connected ? 'Reconnect' : 'Connect detections.ai')}
          </Button>
          {data?.detectionsAi?.connected ? (
            <>
              <Button variant="outlined" loading={busy === 'detections-test'} onClick={(): Promise<void> => detectionsAi('test')}>
                {t('Test connection')}
              </Button>
              <Button color="error" loading={busy === 'detections-disconnect'} onClick={(): Promise<void> => detectionsAi('disconnect')}>
                {t('Disconnect')}
              </Button>
            </>
          ) : null}
        </Box>
      </Section>

      <Section
        title="MISP"
        subtitle="Your MISP threat intelligence platform: events, attributes (IOCs), galaxies and sightings."
        status={data ? connectedChip(!!data.misp.url && data.misp.hasKey) : null}
      >
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
          <TextField
            size="small"
            label={t('MISP URL')}
            placeholder="https://misp.example.com"
            value={misp.url}
            onChange={(e): void => setMisp({ ...misp, url: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            helperText={t('The base URL of the MISP web interface.')}
          />
          <KeyField
            label="API key (auth key)"
            value={misp.apiKey}
            hasKey={!!data?.misp.hasKey && misp.url.trim().replace(/\/+$/, '') === (data?.misp.url ?? '').replace(/\/+$/, '')}
            onChange={(value): void => setMisp({ ...misp, apiKey: value })}
            helper="MISP > Administration > List Auth Keys > Add authentication key. A read-only user is enough to look up IOCs. A new URL needs the key again."
          />
        </Box>
        <FormControlLabel
          className="mt-1"
          control={<Switch checked={misp.verifyTls} onChange={(e): void => setMisp({ ...misp, verifyTls: e.target.checked })} />}
          label={t('Check the TLS certificate (turn off only for a MISP with its own self-signed certificate)')}
        />
        <Box className="mt-3 rounded-lg border p-3" sx={{ borderColor: 'divider' }}>
          <Box className="font-semibold">{t('Uses')}</Box>
          <Box component="ul" className="mt-1 list-disc pl-5 text-sm" sx={{ color: 'text.secondary' }}>
            <li>{t('Threat Hunting: IOCs of an article are looked up in MISP (events, tags, last seen).')}</li>
            <li>{t('Threat Intel: recent MISP events can be pulled in as articles, with their IDS attributes as IOCs.')}</li>
          </Box>
          <FormControlLabel
            className="mt-1"
            control={<Switch checked={misp.importEnabled} onChange={(e): void => setMisp({ ...misp, importEnabled: e.target.checked })} />}
            label={t('Pull MISP events into Threat Intel (with the news feeds, every 30 minutes)')}
          />
          {misp.importEnabled ? (
            <Box className="mt-2 grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: '160px 1fr' } }}>
              <TextField
                size="small"
                type="number"
                label={t('Days back')}
                value={misp.importDays}
                onChange={(e): void => setMisp({ ...misp, importDays: Number(e.target.value) })}
                slotProps={{ htmlInput: { min: 1, max: 90 }, inputLabel: { shrink: true } }}
              />
              <TextField
                size="small"
                label={t('Only events with these tags (optional)')}
                placeholder='tlp:clear, misp-galaxy:sector="Manufacturing"'
                value={misp.importTags}
                onChange={(e): void => setMisp({ ...misp, importTags: e.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
                helperText={t('Comma-separated MISP tag names. With tags, every published event with one of them is kept. Without tags, only events whose title or tags match a Threat Intel keyword are kept.')}
              />
            </Box>
          ) : null}
        </Box>
        <TestAlert result={mispTest} />
        <Box className="mt-3 flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" loading={busy === 'misp-save'} onClick={(): Promise<void> => saveMisp()}>
            {t('Save')}
          </Button>
          <Button variant="outlined" loading={busy === 'misp-test'} onClick={testMisp}>
            {t('Test connection')}
          </Button>
          {data?.misp.url ? (
            <Button color="error" loading={busy === 'misp-save'} onClick={(): Promise<void> => saveMisp(true)}>
              {t('Remove connection')}
            </Button>
          ) : null}
        </Box>
      </Section>
    </Box>
  );
}
