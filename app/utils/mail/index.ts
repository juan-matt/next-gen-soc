import { sendEmail } from '@/utils/mail/email-settings';
import 'server-only';

export interface IBroadcastAttachment {
  filename: string;
  path: string;
  contentType?: string;
}

interface SendBroadcastMailProps {
  subject: string;
  html: string;
  to: string[];
  cc: string[];
  bcc: string[];
  attachments?: IBroadcastAttachment[];
}

// Sent through the email sender set in Admin > Integrations > Email (SMTP,
// Microsoft 365 or Mailtrap), or the old MAIL_FROM / MAILTRAP_* variables.
export const sendBroadcastMail = async ({
  subject,
  html,
  to,
  cc,
  bcc,
  attachments = []
}: SendBroadcastMailProps): Promise<void> => {
  await sendEmail({ subject, html, to, cc, bcc, attachments });
};
