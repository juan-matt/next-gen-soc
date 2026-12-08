import { ILogAbsenceUnmonitoredMail } from '%/interfaces/core';
import { convertFullDateTime } from '%/utils/datetime';
import {
  generateTemplate,
  noteStyle,
  sendMail,
  subTitleStyle,
  tdStyle,
  thStyle,
  titleStyle
} from '%/utils/mail/index';

export const sendLogAbsenceUnmonitored = async (
  params: ILogAbsenceUnmonitoredMail
): Promise<void> => {
  const {
    customerName,
    logType: logTypes,
    fullQuery,
    startTime,
    endTime,
    to,
    cc
  } = params;
  const logTypeCount = (logTypes ?? '')
    .split(',')
    .map((logType: string): string => logType.trim())
    .filter((logType: string): boolean => logType.length > 0).length;

  const subject = `[AgenticSOC] Log Absence - ${logTypeCount} Log Type${logTypeCount > 1 ? 's' : ''} Unmonitored - ${customerName}`;
  const statusDescription = `Unmonitored log type detected. The following log type${logTypeCount > 1 ? 's' : ''} requires your attention:`;

  const body = `
    <table border="0" width="100%" cellspacing="0" cellpadding="0" style="padding-top: 10px;">
      <tbody>
        <tr>
          <td style="${titleStyle}">Log Absence Alert - Unmonitored</td>
        </tr>
        <tr>
          <td style="${subTitleStyle}">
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
            <td style="padding: 5px 14px; ${tdStyle}">Unmonitored Log Type${logTypeCount > 1 ? 's' : ''}</td>
            <td style="padding: 5px 14px; ${tdStyle}">${logTypes ?? '-'}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 5px 14px; ${tdStyle}">Query</td>
            <td style="padding: 5px 14px; ${tdStyle}">${fullQuery ?? '-'}</td>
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
            Please register this log type as an asset in AgenticSOC immediately.
          </td>
        </tr>
      </tbody>
    </table>`;
  const html = generateTemplate(body);

  try {
    await sendMail(subject, html, to, cc);
    console.log(
      `[MAIL] Send Log Absence Unmonitored - Success - Email successfully sent to '${[...to, ...cc].join(', ')}'.`
    );
  } catch (error) {
    console.error(
      `[MAIL] Send Log Absence Unmonitored - Unexpected error - Failed to send email to '${[...to, ...cc].join(', ')}'.`,
      error
    );
  }
};