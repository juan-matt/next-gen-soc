import { decrypt, encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { ConfidentialClientApplication } from '@azure/msal-node';
import axios from 'axios';
import fs from 'fs';
import nodemailer from 'nodemailer';
import 'server-only';

// Email sender set in Admin > Integrations (integration_settings id "email").
// One sender for every AgenticSOC email: Broadcast here, and the reminders and
// alerts of the Express schedulers (demc-express/utils/mail/email-settings.ts
// reads the same row). Secrets are stored encrypted and never sent back to
// the browser. When nothing is saved, the old environment variables are used.

export type EmailProvider = 'smtp' | 'microsoft365' | 'mailtrap';
export const EMAIL_PROVIDERS: EmailProvider[] = ['smtp', 'microsoft365', 'mailtrap'];
export type SmtpSecurity = 'tls' | 'starttls' | 'none';

export interface IStoredEmail {
  provider: EmailProvider;
  fromEmail: string;
  fromName: string;
  to: string; // default recipients of the scheduled emails, comma-separated
  cc: string;
  ccLogAbsence: string;
  smtp?: { host: string; port: number; security: SmtpSecurity; username: string; password?: string };
  microsoft365?: { tenantId: string; clientId: string; clientSecret?: string };
  mailtrap?: { apiToken?: string; category: string };
}

const ID = 'email';
const safeDecrypt = (value: string | undefined): string => {
  if (!value) return '';
  try {
    return decrypt(value);
  } catch {
    return '';
  }
};

export const readEmailSettings = async (): Promise<IStoredEmail | null> => {
  const row = await prisma.integrationSettings.findUnique({ where: { id: ID } });
  if (!row) return null;
  try {
    return JSON.parse(row.config) as IStoredEmail;
  } catch {
    return null;
  }
};

const envFallback = (): IStoredEmail | null => {
  if (!process.env.MAIL_FROM) return null;
  if (process.env.MAILTRAP_API_TOKEN) {
    return {
      provider: 'mailtrap',
      fromEmail: process.env.MAIL_FROM,
      fromName: process.env.MAIL_FROM_NAME ?? '',
      to: process.env.MAIL_TO ?? '',
      cc: process.env.MAIL_CC_FIXED ?? '',
      ccLogAbsence: process.env.MAIL_CC_FIXED_LOG_ABSENCE ?? '',
      mailtrap: { apiToken: encrypt(process.env.MAILTRAP_API_TOKEN), category: process.env.MAILTRAP_CATEGORY ?? '' }
    };
  }
  return null;
};

// What the admin page shows: every field except the secrets.
export const emailSettingsView = async () => {
  const stored = await readEmailSettings();
  const env = !stored && !!envFallback();
  const s = stored ?? envFallback();
  return {
    source: stored ? 'settings' : env ? 'environment' : 'none',
    provider: s?.provider ?? 'smtp',
    fromEmail: s?.fromEmail ?? '',
    fromName: s?.fromName ?? '',
    to: s?.to ?? '',
    cc: s?.cc ?? '',
    ccLogAbsence: s?.ccLogAbsence ?? '',
    smtp: {
      host: s?.smtp?.host ?? '',
      port: s?.smtp?.port ?? 587,
      security: s?.smtp?.security ?? 'starttls',
      username: s?.smtp?.username ?? '',
      hasPassword: !!s?.smtp?.password
    },
    microsoft365: {
      tenantId: s?.microsoft365?.tenantId ?? '',
      clientId: s?.microsoft365?.clientId ?? '',
      hasSecret: !!s?.microsoft365?.clientSecret
    },
    mailtrap: { category: s?.mailtrap?.category ?? '', hasToken: !!s?.mailtrap?.apiToken }
  };
};

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const emailList = (raw: string): string[] =>
  raw
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter(Boolean);
export const checkEmails = (raw: string, label: string): string => {
  const list = emailList(raw);
  const bad = list.find((e) => !EMAIL_RE.test(e));
  if (bad) throw new Error(`${label}: "${bad}" is not an email address.`);
  return list.join(', ');
};

// Secrets: undefined keeps the stored one, '' removes it.
export const saveEmailSettings = async (
  input: {
    provider: EmailProvider;
    fromEmail: string;
    fromName: string;
    to: string;
    cc: string;
    ccLogAbsence: string;
    smtp: { host: string; port: number; security: SmtpSecurity; username: string; password?: string };
    microsoft365: { tenantId: string; clientId: string; clientSecret?: string };
    mailtrap: { apiToken?: string; category: string };
  },
  userId: string | null
): Promise<void> => {
  const stored = (await readEmailSettings()) ?? envFallback();
  const keep = (next: string | undefined, previous: string | undefined): string | undefined =>
    next === undefined ? previous : next ? encrypt(next) : undefined;
  const config: IStoredEmail = {
    provider: input.provider,
    fromEmail: input.fromEmail,
    fromName: input.fromName,
    to: input.to,
    cc: input.cc,
    ccLogAbsence: input.ccLogAbsence,
    smtp: {
      host: input.smtp.host,
      port: input.smtp.port,
      security: input.smtp.security,
      username: input.smtp.username,
      // A password stays with the server it was given for.
      password: keep(input.smtp.password, stored?.smtp?.host === input.smtp.host ? stored?.smtp?.password : undefined)
    },
    microsoft365: {
      tenantId: input.microsoft365.tenantId,
      clientId: input.microsoft365.clientId,
      clientSecret: keep(
        input.microsoft365.clientSecret,
        stored?.microsoft365?.clientId === input.microsoft365.clientId ? stored?.microsoft365?.clientSecret : undefined
      )
    },
    mailtrap: { apiToken: keep(input.mailtrap.apiToken, stored?.mailtrap?.apiToken), category: input.mailtrap.category }
  };
  const data = { config: JSON.stringify(config), updatedById: userId };
  await prisma.integrationSettings.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
};

export const removeEmailSettings = async (): Promise<void> => {
  await prisma.integrationSettings.deleteMany({ where: { id: ID } });
};

// ===== Sending =====

export interface IEmailAttachment {
  filename: string;
  path: string;
  contentType?: string;
}
export interface IEmailMessage {
  subject: string;
  html: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  attachments?: IEmailAttachment[];
}

const errorText = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { errors?: string[]; error?: { message?: string } } | undefined;
    return data?.errors?.join(' ') || data?.error?.message || error.message;
  }
  return error instanceof Error ? error.message : String(error);
};

export const sendWith = async (config: IStoredEmail, message: IEmailMessage): Promise<void> => {
  if (!config.fromEmail) throw new Error('Set the sender address (From) first.');
  const cc = message.cc ?? [];
  const bcc = message.bcc ?? [];
  const attachments = message.attachments ?? [];
  if (!message.to.length && !cc.length && !bcc.length) throw new Error('The email has no recipient.');
  try {
    if (config.provider === 'smtp') {
      const smtp = config.smtp;
      if (!smtp?.host) throw new Error('Set the SMTP server first.');
      const password = safeDecrypt(smtp.password);
      const transport = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port || 587,
        secure: smtp.security === 'tls',
        requireTLS: smtp.security === 'starttls',
        ignoreTLS: smtp.security === 'none',
        ...(smtp.username ? { auth: { user: smtp.username, pass: password } } : {}),
        connectionTimeout: 20_000,
        greetingTimeout: 20_000,
        socketTimeout: 60_000
      });
      await transport.sendMail({
        from: config.fromName ? { name: config.fromName, address: config.fromEmail } : config.fromEmail,
        to: message.to,
        cc,
        bcc,
        subject: message.subject,
        html: message.html,
        attachments: attachments.map((a) => ({ filename: a.filename, path: a.path, contentType: a.contentType }))
      });
      return;
    }
    if (config.provider === 'mailtrap') {
      const token = safeDecrypt(config.mailtrap?.apiToken);
      if (!token) throw new Error('Set the Mailtrap API token first.');
      await axios.post(
        'https://send.api.mailtrap.io/api/send',
        {
          from: { email: config.fromEmail, name: config.fromName || undefined },
          to: message.to.map((email) => ({ email })),
          ...(cc.length ? { cc: cc.map((email) => ({ email })) } : {}),
          ...(bcc.length ? { bcc: bcc.map((email) => ({ email })) } : {}),
          subject: message.subject,
          html: message.html,
          ...(config.mailtrap?.category ? { category: config.mailtrap.category } : {}),
          ...(attachments.length
            ? {
                attachments: attachments.map((a) => ({
                  filename: a.filename,
                  content: fs.readFileSync(a.path).toString('base64'),
                  type: a.contentType,
                  disposition: 'attachment'
                }))
              }
            : {})
        },
        { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, timeout: 60_000 }
      );
      return;
    }
    // Microsoft 365: Graph sendMail from the sender's mailbox (app permission Mail.Send).
    const m = config.microsoft365;
    const secret = safeDecrypt(m?.clientSecret);
    if (!m?.tenantId || !m.clientId || !secret) throw new Error('Set the Microsoft 365 tenant ID, client ID and client secret first.');
    const msal = new ConfidentialClientApplication({
      auth: { clientId: m.clientId, clientSecret: secret, authority: `https://login.microsoftonline.com/${m.tenantId}` }
    });
    const token = await msal.acquireTokenByClientCredential({ scopes: ['https://graph.microsoft.com/.default'] });
    if (!token?.accessToken) throw new Error('Microsoft 365 gave no access token.');
    const recipients = (list: string[]) => list.map((address) => ({ emailAddress: { address } }));
    await axios.post(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.fromEmail)}/sendMail`,
      {
        message: {
          subject: message.subject,
          body: { contentType: 'html', content: message.html },
          toRecipients: recipients(message.to),
          ccRecipients: recipients(cc),
          bccRecipients: recipients(bcc),
          attachments: attachments.map((a) => ({
            '@odata.type': '#microsoft.graph.fileAttachment',
            name: a.filename,
            contentType: a.contentType ?? 'application/octet-stream',
            contentBytes: fs.readFileSync(a.path).toString('base64')
          }))
        },
        saveToSentItems: true
      },
      { headers: { Authorization: `Bearer ${token.accessToken}` }, timeout: 60_000 }
    );
  } catch (error) {
    throw new Error(errorText(error));
  }
};

export const getEmailConfig = async (): Promise<IStoredEmail | null> => (await readEmailSettings()) ?? envFallback();

export const sendEmail = async (message: IEmailMessage): Promise<void> => {
  const config = await getEmailConfig();
  if (!config) throw new Error('Email is not set up. Set the sender in Admin > Integrations > Email.');
  await sendWith(config, message);
};
