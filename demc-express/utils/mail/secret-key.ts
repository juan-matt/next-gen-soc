import { convertFullDate } from '%/utils/datetime';
import {
  chipStyle,
  generateTemplate,
  noteStyle,
  sendMail,
  subTitleStyle,
  tdStyle,
  titleStyle
} from '%/utils/mail/index';

export const sendSecretKeyExpiryReminder = async (
  toolName: string,
  tag: string | null,
  expiredAt: Date,
  daysLeft: number,
  to: string[],
  cc: string[]
): Promise<void> => {
  const subject =
    daysLeft === 0
      ? `[AgenticSOC] Secret/Key '${toolName}' has expired`
      : `[AgenticSOC] Secret/Key '${toolName}' is about to expire in ${daysLeft} day${
          daysLeft > 1 ? 's' : ''
        }`;

  const expiredDateStr = convertFullDate(expiredAt);
  const urgencyColor =
    daysLeft === 0 ? '#dc2626' : daysLeft <= 3 ? '#ea580c' : '#d97706';
  const urgencyText =
    daysLeft === 0
      ? 'EXPIRED'
      : `${daysLeft} DAY${daysLeft > 1 ? 'S' : ''} LEFT`;

  const body = `
    <table border="0" width="100%" cellspacing="0" cellpadding="0" style="padding-top: 10px;">
      <tbody>
        <tr>
          <td style="${titleStyle}">
            Secret or Key Expiry Reminder
          </td>
        </tr>
        <tr>
          <td style="${subTitleStyle}">
            The following secret or key requires your attention:
          </td>
        </tr>
        <tr>
          <td style="padding: 5px 0; ${tdStyle}">
            <span style="font-weight: 600">Tool</span>: ${toolName}
          </td>
        </tr>
        <tr>
          <td style="padding: 5px 0; ${tdStyle}">
            <span style="font-weight: 600">Expiry Date</span>: ${expiredDateStr}
          </td>
        </tr>
        <tr>
          <td style="padding: 5px 0; ${tdStyle}">
            <span style="font-weight: 600">Tag</span>: ${tag ?? '-'}
          </td>
        </tr>
        <tr>
          <td style="padding: 5px 0 15px 0; ${tdStyle}">
            <span style="font-weight: 600">Status</span>:
            <span style="background-color: ${urgencyColor}; ${chipStyle}">
              ${urgencyText}
            </span>
          </td>
        </tr>
        <tr>
          <td style="${noteStyle}">
            Please re-generate this secret or key as soon as possible to avoid service disruptions.
          </td>
        </tr>
      </tbody>
    </table>`;
  const html = generateTemplate(body);

  try {
    await sendMail(subject, html, to, cc);
    console.log(
      `[MAIL] Send Secret or Key Expiry Reminder - Success - Email successfully sent to '${[...to, ...cc].join(', ')}'.`
    );
  } catch (error) {
    console.error(
      `[MAIL] Send Secret or Key Expiry Reminder - Unexpected error - Failed to send email to '${[...to, ...cc].join(', ')}'.`,
      error
    );
  }
};
