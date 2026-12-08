import { ISOARIntegration } from '%/interfaces/core';
import { convertFullDate } from '%/utils/datetime';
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

export const sendSOARIntegrationUpdate = async (
  updates: ISOARIntegration[],
  to: string[],
  cc: string[],
  label: string = 'Integration'
): Promise<void> => {
  const labelLower = label.toLowerCase();
  const subject = `[AgenticSOC] ${convertFullDate(new Date())} - ${updates.length} SOAR ${labelLower}${updates.length > 1 ? 's need updates' : ' needs an update'}`;

  const rows = updates
    .map(
      (integration: ISOARIntegration): string => `
      <tr style="border-bottom: 1px solid #e5e7eb;">
        <td style="padding: 5px 14px; ${tdStyle}">${integration.displayName ?? '-'}</td>
        <td style="padding: 5px 14px; ${tdStyle}">
          <span style="background-color: #dc2626; ${chipStyle}">
            ${integration.installedVersionForDisplay ?? '-'}
          </span>
        </td>
        <td style="padding: 5px 14px; ${tdStyle}">
          <span style="background-color: #16a34a; ${chipStyle}">
            ${integration.versionForDisplay ?? '-'}
          </span>
        </td>
        <td style="padding: 5px 14px; ${tdStyle}">${integration.sourceName ?? '-'}</td>
        <td style="padding: 5px 14px; ${tdStyle}">
          <a href="https://${integration.sourceUrl ?? '-'}.siemplify-soar.com">
            https://${integration.sourceUrl ?? '-'}.siemplify-soar.com
          </a>
        </td>
        <td style="${tdStyle} vertical-align: top; white-space: normal;">
          ${
            integration.releaseNotes && integration.releaseNotes.length > 0
              ? `<ul>
                  ${integration.releaseNotes
                    .map(
                      (releaseNote: string): string => `<li>${releaseNote}</li>`
                    )
                    .join('')}
                </ul>`
              : '-'
          }
        </td>
      </tr>`
    )
    .join('');

  const body = `
    <table border="0" width="100%" cellspacing="0" cellpadding="0" style="padding-top: 10px;">
      <tbody>
        <tr>
          <td style="${titleStyle}">
            SOAR ${label} Update(s) Available
          </td>
        </tr>
        <tr>
          <td style="${subTitleStyle}">
            The following SOAR ${labelLower}(s) requires your attention:
          </td>
        </tr>
      </tbody>
    </table>
    <div style="border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden;">
      <table border="0" width="100%" cellspacing="0" cellpadding="0" style="border-collapse: collapse;">
        <thead>
          <tr style="background-color: #e5e7eb;">
            <th style="padding: 8px 14px; ${thStyle}">${label}</th>
            <th style="padding: 8px 14px; ${thStyle}">Installed</th>
            <th style="padding: 8px 14px; ${thStyle}">Latest</th>
            <th style="padding: 8px 14px; ${thStyle}">Instance</th>
            <th style="padding: 8px 14px; ${thStyle}">Link</th>
            <th style="padding: 8px 14px; ${thStyle}">Changes</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <table border="0" width="100%" cellspacing="0" cellpadding="0" style="padding-top: 12px;">
      <tbody>
        <tr>
          <td style="${noteStyle}">
            Please update this SOAR ${labelLower}(s) as soon as possible to avoid functionality issues.
          </td>
        </tr>
      </tbody>
    </table>`;
  const html = generateTemplate(body);

  try {
    await sendMail(subject, html, to, cc);
    console.log(
      `[MAIL] Send SOAR Integration Update - Success - Email successfully sent to '${[...to, ...cc].join(', ')}'.`
    );
  } catch (error) {
    console.error(
      `[MAIL] Send SOAR Integration Update - Unexpected error - Failed to send email to '${[...to, ...cc].join(', ')}'.`,
      error
    );
  }
};
