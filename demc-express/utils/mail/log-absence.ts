import { ILogAbsenceMail } from '%/interfaces/core';
import { convertFullDateTime } from '%/utils/datetime';
import {
  chipStyle,
  generateTemplate,
  noteStyle,
  sendMail,
  subTitleStyle,
  tdStyle,
  thStyle,
  titleStyle
} from '%/utils/mail/index';

export const sendLogAbsence = async (
  params: ILogAbsenceMail
): Promise<void> => {
  const {
    alertId,
    assetId,
    ticketKey,
    customerName,
    hostname,
    ipAddress,
    logType,
    fullQuery,
    threshold,
    status,
    startTime,
    endTime,
    to,
    cc
  } = params;

  const subject = `[AgenticSOC] Log Absence - ${logType ?? 'UNKNOWN'} - ${hostname ?? ipAddress ?? assetId} - ${ticketKey ?? alertId}`;
  const statusChip =
    status === 'open'
      ? `<span style="background-color: #dc2626; ${chipStyle}">ALERT OPEN</span>`
      : `<span style="background-color: #16a34a; ${chipStyle}">ALERT CLOSE</span>`;
  const statusDescription =
    status === 'open'
      ? 'Log absence detected. The following asset requires your attention:'
      : 'Log absence resolved.';

  const body = `
    <table border="0" width="100%" cellspacing="0" cellpadding="0" style="padding-top: 10px;">
      <tbody>
        <tr>
          <td style="${titleStyle}">Log Absence Alert</td>
        </tr>
        <tr>
          <td style="${subTitleStyle}">
            ${statusChip}<br><br>
            ${statusDescription}
          </td>
        </tr>
      </tbody>
    </table>
    <div style="border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden;">
      <table border="0" width="100%" cellspacing="0" cellpadding="0" style="border-collapse: collapse;">
        <thead>
          <tr style="background-color: #e5e7eb;">
            <th style="padding: 8px 14px; ${thStyle}">Name</th>
            <th style="padding: 8px 14px; ${thStyle}">Description</th>
          </tr>
        </thead>
        <tbody>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">Customer</td>
            <td style="padding: 5px 14px; ${tdStyle}">${customerName ?? '-'}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">Hostname</td>
            <td style="padding: 5px 14px; ${tdStyle}">${hostname ?? '-'}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">IP Address</td>
            <td style="padding: 5px 14px; ${tdStyle}">${ipAddress ?? '-'}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">Log Type</td>
            <td style="padding: 5px 14px; ${tdStyle}">${logType ?? '-'}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">Query</td>
            <td style="padding: 5px 14px; ${tdStyle}">${fullQuery ?? '-'}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">Threshold</td>
            <td style="padding: 5px 14px; ${tdStyle}">${threshold ?? '-'} hour${(threshold ?? 0) > 1 ? 's' : ''}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">Start Time</td>
            <td style="padding: 5px 14px; ${tdStyle}">${startTime ? convertFullDateTime(startTime) : '-'}</td>
          </tr>
          <tr>
            <td style="padding: 5px 14px; ${tdStyle}">End Time</td>
            <td style="padding: 5px 14px; ${tdStyle}">${endTime ? convertFullDateTime(endTime) : '-'}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <table border="0" width="100%" cellspacing="0" cellpadding="0" style="padding-top: 12px;">
      <tbody>
        <tr>
          <td style="${noteStyle}">
            Please review the asset and coordinate with the customer to resolve the log absence immediately.
          </td>
        </tr>
      </tbody>
    </table>`;
  const html = generateTemplate(body);

  try {
    await sendMail(subject, html, to, cc);
    console.log(
      `[MAIL] Send Log Absence - Success - Email successfully sent to '${[...to, ...cc].join(', ')}'.`
    );
  } catch (error) {
    console.error(
      `[MAIL] Send Log Absence - Unexpected error - Failed to send email to '${[...to, ...cc].join(', ')}'.`,
      error
    );
  }
};