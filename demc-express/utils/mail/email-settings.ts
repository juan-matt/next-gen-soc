import { decrypt } from '%/utils/encryption';
import prisma from '%/utils/prisma';
import axios from 'axios';
import nodemailer from 'nodemailer';

// The email sender set in Admin > Integrations > Email (integration_settings
// id "email", written by the Next app: app/utils/mail/email-settings.ts).
// Falls back to the MAIL_* / MS_* / MAILTRAP_* variables when nothing is
// saved. Read again every 30 s so a change reaches the schedulers without a
// restart.

export type EmailProvider = 'smtp' | 'microsoft365' | 'mailtrap';

export interface IEmailConfig {
  provider: EmailProvider;
  fromEmail: string;
  fromName: string;
  to: string[];
  cc: string[];
  ccLogAbsence: string[];
  smtp?: { host: string; port: number; security: 'tls' | 'starttls' | 'none'; username: string; password: string };
  microsoft365?: { tenantId: string; clientId: string; clientSecret: string };
  mailtrap?: { apiToken: string; category: string };
}

const list = (raw: string | undefined): string[] =>
  (raw ?? '')
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter(Boolean);
const safeDecrypt = (value: string | undefined): string => {
  if (!value) return '';
  try {
    return decrypt(value);
  } catch {
    return '';
  }
};

const fromEnv = (): IEmailConfig | null => {
  const base = {
    fromEmail: process.env.MAIL_FROM ?? '',
    fromName: process.env.MAIL_FROM_NAME ?? '',
    to: list(process.env.MAIL_TO),
    cc: list(process.env.MAIL_CC_FIXED),
    ccLogAbsence: list(process.env.MAIL_CC_FIXED_LOG_ABSENCE)
  };
  if (!base.fromEmail) return null;
  if (process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET && process.env.MS_TENANT_ID) {
    return {
      ...base,
      provider: 'microsoft365',
      microsoft365: {
        tenantId: process.env.MS_TENANT_ID,
        clientId: process.env.MS_CLIENT_ID,
        clientSecret: process.env.MS_CLIENT_SECRET
      }
    };
  }
  if (process.env.MAILTRAP_API_TOKEN) {
    return { ...base, provider: 'mailtrap', mailtrap: { apiToken: process.env.MAILTRAP_API_TOKEN, category: process.env.MAILTRAP_CATEGORY ?? '' } };
  }
  return null;
};

let cached: { at: number; value: IEmailConfig | null } | null = null;

export const getEmailConfig = async (): Promise<IEmailConfig | null> => {
  if (cached && Date.now() - cached.at < 30_000) return cached.value;
  let value: IEmailConfig | null = null;
  const row = await prisma.integrationSettings.findUnique({ where: { id: 'email' } }).catch(() => null);
  if (row) {
    try {
      const s = JSON.parse(row.config);
      value = {
        provider: s.provider,
        fromEmail: s.fromEmail ?? '',
        fromName: s.fromName ?? '',
        to: list(s.to),
        cc: list(s.cc),
        ccLogAbsence: list(s.ccLogAbsence),
        smtp: s.smtp ? { ...s.smtp, password: safeDecrypt(s.smtp.password) } : undefined,
        microsoft365: s.microsoft365 ? { ...s.microsoft365, clientSecret: safeDecrypt(s.microsoft365.clientSecret) } : undefined,
        mailtrap: s.mailtrap ? { apiToken: safeDecrypt(s.mailtrap.apiToken), category: s.mailtrap.category ?? '' } : undefined
      };
    } catch {
      value = null;
    }
  } else {
    value = fromEnv();
  }
  cached = { at: Date.now(), value };
  return value;
};

export const requireEmailConfig = async (): Promise<IEmailConfig> => {
  const config = await getEmailConfig();
  if (!config?.fromEmail) throw new Error('[MAIL] Email is not set up. Set the sender in Admin > Integrations > Email.');
  return config;
};

// Default recipients of the scheduled emails.
export const mailRecipients = async (): Promise<{ to: string[]; cc: string[]; ccLogAbsence: string[] }> => {
  const config = await requireEmailConfig();
  if (!config.to.length) throw new Error('[MAIL] No default recipient. Set "To" in Admin > Integrations > Email.');
  return { to: config.to, cc: config.cc, ccLogAbsence: config.ccLogAbsence };
};

// SMTP and Mailtrap. Microsoft 365 goes through sendMail in ./index.ts, which
// also replies to the previous email with the same subject.
export const sendGeneric = async (config: IEmailConfig, subject: string, html: string, to: string[], cc: string[]): Promise<void> => {
  if (config.provider === 'smtp') {
    const smtp = config.smtp;
    if (!smtp?.host) throw new Error('[MAIL] SMTP server is not set.');
    const transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port || 587,
      secure: smtp.security === 'tls',
      requireTLS: smtp.security === 'starttls',
      ignoreTLS: smtp.security === 'none',
      ...(smtp.username ? { auth: { user: smtp.username, pass: smtp.password } } : {}),
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 60_000
    });
    await transport.sendMail({
      from: config.fromName ? { name: config.fromName, address: config.fromEmail } : config.fromEmail,
      to,
      cc,
      subject,
      html
    });
    console.log('[MAIL] Send Mail - Success - Email sent through SMTP.');
    return;
  }
  if (config.provider === 'mailtrap') {
    if (!config.mailtrap?.apiToken) throw new Error('[MAIL] Mailtrap API token is not set.');
    await axios.post(
      'https://send.api.mailtrap.io/api/send',
      {
        from: { email: config.fromEmail, name: config.fromName || undefined },
        to: to.map((email) => ({ email })),
        ...(cc.length ? { cc: cc.map((email) => ({ email })) } : {}),
        subject,
        html,
        ...(config.mailtrap.category ? { category: config.mailtrap.category } : {})
      },
      { headers: { Authorization: `Bearer ${config.mailtrap.apiToken}` }, timeout: 60_000 }
    );
    console.log('[MAIL] Send Mail - Success - Email sent through Mailtrap.');
    return;
  }
  throw new Error(`[MAIL] Unknown email provider '${config.provider}'.`);
};
