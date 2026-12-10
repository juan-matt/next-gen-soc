import { isPrivateHost } from '@/utils/secure-url';
import { ApiError, bodyString } from '@/utils/api-handler';
import { checkEmails, EMAIL_PROVIDERS, EmailProvider, SmtpSecurity } from '@/utils/mail/email-settings';
import 'server-only';

// Email form → settings. Secrets: undefined keeps the stored one.
const emailInput = (body: Record<string, unknown>) => {
  const provider = String(body.provider ?? '') as EmailProvider;
  if (!EMAIL_PROVIDERS.includes(provider)) throw new ApiError(400, 'Choose how AgenticSOC sends email.');
  const smtp = (body.smtp ?? {}) as Record<string, unknown>;
  const m365 = (body.microsoft365 ?? {}) as Record<string, unknown>;
  const mailtrap = (body.mailtrap ?? {}) as Record<string, unknown>;
  const secret = (obj: Record<string, unknown>, key: string): string | undefined => bodyString(obj, key, 4000) || undefined;
  try {
    const fromEmail = checkEmails(bodyString(body, 'fromEmail', 200), 'From');
    if (!fromEmail || fromEmail.includes(',')) throw new Error('From: give one sender address, for example noreply@your-domain.');
    const port = Number(smtp.port) || 587;
    if (port < 1 || port > 65535) throw new Error('SMTP port must be between 1 and 65535.');
    const security = (['tls', 'starttls', 'none'] as SmtpSecurity[]).includes(smtp.security as SmtpSecurity)
      ? (smtp.security as SmtpSecurity)
      : 'starttls';
    const host = bodyString(smtp, 'host', 200).trim();
    if (provider === 'smtp' && !/^[a-z0-9.-]+$/i.test(host)) throw new Error('Give the SMTP server name, for example smtp.office365.com.');
    if (provider === 'smtp' && security === 'none' && bodyString(smtp, 'username', 200).trim() && !isPrivateHost(host)) {
      throw new Error('SMTP security "none" sends the password unencrypted: choose TLS or STARTTLS (none is only allowed for an internal mail relay).');
    }
    const tenantId = bodyString(m365, 'tenantId', 100).trim();
    const clientId = bodyString(m365, 'clientId', 100).trim();
    if (provider === 'microsoft365' && (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[0-9a-f-]{36}$/i.test(clientId))) {
      throw new Error('Tenant ID and client ID are the GUIDs of the Azure app registration.');
    }
    return {
      provider,
      fromEmail,
      fromName: bodyString(body, 'fromName', 100).trim(),
      to: checkEmails(bodyString(body, 'to', 2000), 'To'),
      cc: checkEmails(bodyString(body, 'cc', 2000), 'CC'),
      ccLogAbsence: checkEmails(bodyString(body, 'ccLogAbsence', 2000), 'CC for log absence'),
      smtp: { host, port, security, username: bodyString(smtp, 'username', 200).trim(), password: secret(smtp, 'password') },
      microsoft365: { tenantId, clientId, clientSecret: secret(m365, 'clientSecret') },
      mailtrap: { apiToken: secret(mailtrap, 'apiToken'), category: bodyString(mailtrap, 'category', 100).trim() }
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, error instanceof Error ? error.message : 'Email settings are not valid.');
  }
};
export { emailInput };
