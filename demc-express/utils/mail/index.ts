import { getEmailConfig, sendGeneric } from '%/utils/mail/email-settings';
import { ConfidentialClientApplication } from '@azure/msal-node';

import { axiosMicrosoftGraph } from '%/utils/axios';

interface GraphMailMessage {
  id: string;
  subject: string;
  sentDateTime: string;
}

export const titleStyle: string =
  'color: #de7c00; padding: 12px 0 15px 0; font-family: Arial, sans-serif; font-size: 16px; font-weight: bold;';
export const subTitleStyle: string =
  'color: #374151; padding: 5px 0 10px 0; font-family: Arial, sans-serif; font-size: 13px;';
export const thStyle: string =
  'font-family: Arial, sans-serif; font-size: 12px; color: #6b7280; text-align: left;';
export const tdStyle: string =
  'color: #374151; font-family: Arial, sans-serif; font-size: 13px;';
export const chipStyle: string =
  'color: #ffffff; padding: 3px 12px; border-radius: 999px; font-size: 11px; font-weight: bold;';
export const noteStyle: string =
  'color: #374151; padding: 8px 0 5px 0; font-family: Arial, sans-serif; font-size: 13px;';

export const generateTemplate = (body: string): string => {
  return `
    <h3 class="row ko-site-footer text-center xsize" style="text-align: center; color: #13a10e; font-size: 12px;">INTERNAL</h3>
    <div style="border-radius: 10px; overflow: hidden; border: 1px solid #424242; background-color: #f5f5f5;">
      <table style="border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt;" border="0" width="100%" cellspacing="0" cellpadding="0">
        <tbody>
          <tr>
            <td style="padding: 10px 20px;">
              <table border="0" width="100%" cellspacing="0" cellpadding="0">
                <tbody>
                  <tr>
                    <td style="padding: 0; border-collapse: collapse; vertical-align: middle; font-family: Arial, sans-serif; color: #424242;" valign="middle">
                      <h2 style="margin: 0; padding: 0 0 5px;">Security Operations Center</h2>
                      <h4 style="margin: 0; padding: 0;">Detection Engineer Management Center</h4>
                    </td>
                  </tr>
                </tbody>
              </table>
              ${body}
              <table border="0" width="100%" cellspacing="0" cellpadding="0">
                <tbody>
                  <tr>
                    <td style="padding-top: 5px; font-family: Arial, sans-serif; font-size: 12px; color: #424242;">
                      Best Regards,<br>${process.env.MAIL_FROM_NAME ?? 'Security Operations Center'}
                    </td>
                  </tr>
                  <tr>
                    <td style="padding-top: 12px; font-family: Arial, sans-serif; font-size: 10px; color: #808080;">
                      <em>This email is sent from a message-only account. <strong>DO NOT REPLY TO THIS EMAIL.</strong> Replies are not monitored.</em>
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="row ko-site-footer text-center xsize" style="text-align: center; font-size: 12px; padding-top: 5px;">&copy;${new Date().getFullYear()} DEMC - Security Operations</div>`;
};

export const sendMail = async (
  subject: string,
  html: string,
  to: string[],
  cc: string[]
): Promise<void> => {
  const config = await getEmailConfig();
  if (!config?.fromEmail) {
    throw new Error('[MAIL] Email is not set up. Set the sender in Admin > Integrations > Email.');
  }
  if (config.provider !== 'microsoft365') {
    await sendGeneric(config, subject, html, to, cc);
    return;
  }
  const m365 = config.microsoft365;
  if (!m365?.tenantId || !m365.clientId || !m365.clientSecret) {
    throw new Error('[MAIL] Microsoft 365 tenant ID, client ID or client secret is not set.');
  }
  const msal = new ConfidentialClientApplication({
    auth: {
      clientId: m365.clientId,
      clientSecret: m365.clientSecret,
      authority: `https://login.microsoftonline.com/${m365.tenantId}`
    }
  });
  const authResponse = await msal.acquireTokenByClientCredential({
    scopes: ['https://graph.microsoft.com/.default']
  });
  if (!authResponse?.accessToken) {
    throw new Error('Failed to obtain access token.');
  }

  const senderEmail = config.fromEmail;

  const escapedSubject = subject.replace(/'/g, "''");
  const filter = `subject eq '${escapedSubject}'`;

  const { data } = await axiosMicrosoftGraph.get(
    `v1.0/users/${senderEmail}/mailFolders/SentItems/messages`,
    {
      params: {
        $filter: filter,
        $top: 10,
        $select: 'id,subject,sentDateTime'
      },
      headers: {
        Authorization: `Bearer ${authResponse.accessToken}`,
        ConsistencyLevel: 'eventual'
      }
    }
  );
  const dataSorted: GraphMailMessage[] = (data.value ?? []).sort(
    (dataA: GraphMailMessage, dataB: GraphMailMessage): number =>
      new Date(dataB.sentDateTime).getTime() -
      new Date(dataA.sentDateTime).getTime()
  );
  const existingMessageId: string | null = dataSorted[0]?.id ?? null;

  console.log(
    `[MAIL] Send Mail - Info - Previous email ID ${existingMessageId ? 'retrieved' : 'unavailable'}.`
  );

  if (existingMessageId) {
    const { data: reply } = await axiosMicrosoftGraph.post(
      `v1.0/users/${senderEmail}/messages/${existingMessageId}/createReply`,
      null,
      { headers: { Authorization: `Bearer ${authResponse.accessToken}` } }
    );
    await axiosMicrosoftGraph.patch(
      `v1.0/users/${senderEmail}/messages/${reply.id}`,
      {
        body: {
          contentType: 'html',
          content: html
        },
        toRecipients: to.map((email: string) => ({
          emailAddress: { address: email }
        })),
        ccRecipients: cc.map((email: string) => ({
          emailAddress: { address: email }
        }))
      },
      { headers: { Authorization: `Bearer ${authResponse.accessToken}` } }
    );
    const response = await axiosMicrosoftGraph.post(
      `v1.0/users/${senderEmail}/messages/${reply.id}/send`,
      null,
      { headers: { Authorization: `Bearer ${authResponse.accessToken}` } }
    );
    console.log(
      `[MAIL] Send Mail - Success - Email replied with response status '${response.status}'.`
    );
  } else {
    const mailPayload = {
      message: {
        subject: subject,
        body: {
          contentType: 'html',
          content: html
        },
        toRecipients: to.map((email: string) => ({
          emailAddress: { address: email }
        })),
        ccRecipients: cc.map((email: string) => ({
          emailAddress: { address: email }
        }))
      },
      saveToSentItems: true
    };
    const response = await axiosMicrosoftGraph.post(
      `v1.0/users/${senderEmail}/sendMail`,
      mailPayload,
      { headers: { Authorization: `Bearer ${authResponse.accessToken}` } }
    );
    console.log(
      `[MAIL] Send Mail - Success - Email sent with response status '${response.status}'.`
    );
  }
};
