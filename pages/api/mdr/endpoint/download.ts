import { ETemplateError } from '@/enums/template-error-enum';
import { IEndpoint } from '@/interfaces/mdr';
import prismaMdr from '@/utils/prisma/mdr';
import { schemaEndpointDownload } from '@/utils/validator/mdr';
import ExcelJS from 'exceljs';
import type { NextApiRequest, NextApiResponse } from 'next';

type IExcelColumn = { header: string; key: string; width?: number };

const getSheetConfigs = (customerCode: string, hasMultipleSites: boolean) => {
  const startColumns: IExcelColumn[] = [
    {
      header: 'ID',
      key: 'id',
      width: 30
    },
    {
      header: 'Report Date',
      key: 'createdAt',
      width: 30
    },
    {
      header: 'Endpoint Name',
      key: 'computerName',
      width: 30
    },
    {
      header: 'Username',
      key: 'lastLoggedInUserName',
      width: 30
    }
  ];
  const endColumns: IExcelColumn[] = [
    {
      header: `Action To Do by ${customerCode}`,
      key: 'actionToDo',
      width: 60
    },
    {
      header: `Progress Update by ${customerCode}`,
      key: 'progressUpdate',
      width: 25
    },
    {
      header: 'Further Checking by MDR',
      key: 'furtherChecking',
      width: 30
    },
    {
      header: 'Status',
      key: 'status',
      width: 15
    },
    {
      header: 'Resolved Date',
      key: 'resolvedDate',
      width: 25
    }
  ];

  const addSiteColumn = (
    columns: IExcelColumn[],
    afterKey: string
  ): IExcelColumn[] => {
    if (!hasMultipleSites) return columns;
    const index: number = columns.findIndex(
      (column: IExcelColumn): boolean => column.key === afterKey
    );
    if (index === -1) return columns;
    return [
      ...columns.slice(0, index + 1),
      {
        header: 'Site',
        key: 'siteName',
        width: 30
      },
      ...columns.slice(index + 1)
    ];
  };

  const makeSheet = (
    name: string,
    flagConditions: string,
    middleColumns: IExcelColumn[],
    addSiteKey: string
  ) => ({
    name,
    flagConditions,
    columns: addSiteColumn(
      [...startColumns, ...middleColumns, ...endColumns],
      addSiteKey
    )
  });

  return [
    makeSheet(
      'Endpoint Agent Outdated',
      'Endpoint Agent Outdated',
      [
        {
          header: 'Agent Version',
          key: 'agentVersion',
          width: 15
        },
        {
          header: 'Device Type',
          key: 'machineType',
          width: 15
        },
        {
          header: 'Last Active',
          key: 'lastActiveDate',
          width: 25
        },
        {
          header: 'OS',
          key: 'osType',
          width: 15
        }
      ],
      'lastLoggedInUserName'
    ),
    makeSheet(
      'Endpoint Pending Action',
      'Endpoint Pending Action',
      [
        {
          header: 'Device Type',
          key: 'machineType',
          width: 15
        },
        {
          header: 'OS',
          key: 'osType',
          width: 15
        },
        {
          header: 'Pending Action Status',
          key: 'userActionsNeeded',
          width: 50
        }
      ],
      'accountName'
    ),
    makeSheet(
      'Endpoint Inactive >30D',
      'Endpoint Inactive >30D',
      [
        {
          header: 'Device Type',
          key: 'machineType',
          width: 15
        },
        {
          header: 'OS',
          key: 'osType',
          width: 15
        },
        {
          header: 'Last Active',
          key: 'lastActiveDate',
          width: 25
        }
      ],
      'lastLoggedInUserName'
    ),
    makeSheet(
      'Endpoint Duplicated',
      'Endpoint Duplicated',
      [
        {
          header: 'Serial Number',
          key: 'serialNumber',
          width: 50
        },
        {
          header: 'Agent UUID',
          key: 'uuid',
          width: 40
        },
        {
          header: 'Device Type',
          key: 'machineType',
          width: 15
        },
        {
          header: 'OS',
          key: 'osType',
          width: 15
        },
        {
          header: 'Last Active',
          key: 'lastActiveDate',
          width: 25
        }
      ],
      'lastLoggedInUserName'
    ),
    makeSheet(
      'Endpoint Status Agent',
      'Endpoint Status Agent',
      [
        {
          header: 'Agent Version',
          key: 'agentVersion',
          width: 15
        },
        {
          header: 'Device Type',
          key: 'machineType',
          width: 15
        },
        {
          header: 'OS',
          key: 'osType',
          width: 15
        },
        {
          header: 'Last Active',
          key: 'lastActiveDate',
          width: 25
        },
        {
          header: 'Operational State',
          key: 'operationalState',
          width: 50
        }
      ],
      'lastLoggedInUserName'
    ),
    makeSheet(
      'Completed',
      '',
      [
        {
          header: 'Agent Version',
          key: 'agentVersion',
          width: 15
        },
        {
          header: 'Serial Number',
          key: 'serialNumber',
          width: 50
        },
        {
          header: 'Agent UUID',
          key: 'uuid',
          width: 40
        },
        {
          header: 'Device Type',
          key: 'machineType',
          width: 15
        },
        {
          header: 'OS',
          key: 'osType',
          width: 15
        },
        {
          header: 'Last Active',
          key: 'lastActiveDate',
          width: 25
        },
        {
          header: 'Pending Action Status',
          key: 'userActionsNeeded',
          width: 50
        },
        {
          header: 'Operational State',
          key: 'operationalState',
          width: 50
        }
      ],
      'lastLoggedInUserName'
    )
  ];
};

const getFlagCondition = (value: string, flagConditions: string): string => {
  const flagConditionMap: Record<string, string> = {
    'Endpoint Pending Action': '[Pending Action]',
    'Endpoint Agent Outdated': '[Agent Outdated]',
    'Endpoint Inactive >30D': '[Inactive >30D]',
    'Endpoint Duplicated': '[Duplicated]',
    'Endpoint Status Agent': '[Status Agent]'
  };
  const flagConditionPrefix: string = flagConditionMap[flagConditions] ?? '';
  if (!flagConditionPrefix) return value;
  return value
    .split('\n\n')
    .filter((flagCondition: string): boolean =>
      flagCondition.startsWith(flagConditionPrefix)
    )
    .join('\n\n');
};

function getMapRow(
  row: Record<string, unknown>,
  columns: IExcelColumn[],
  flagConditions: string
): Record<string, unknown> {
  const mapRow: Record<string, unknown> = {};
  for (const column of columns) {
    const value: unknown = row[column.key];
    if (column.key === 'actionToDo' || column.key === 'furtherChecking') {
      mapRow[column.header] = value
        ? getFlagCondition(String(value), flagConditions)
        : '';
    } else if (
      column.key === 'resolvedDate' ||
      column.key === 'lastActiveDate'
    ) {
      mapRow[column.header] = value
        ? new Date(value as string).toLocaleDateString('en-US', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
          })
        : '';
    } else if (column.key === 'status') {
      mapRow[column.header] = (value as string)
        .replace('_', ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase());
    } else if (column.key === 'userActionsNeeded') {
      const actions = [
        ...(Array.isArray(row['userActionsNeeded'])
          ? (row['userActionsNeeded'] as string[])
          : row['userActionsNeeded']
            ? [String(row['userActionsNeeded'])]
            : []),
        ...(Array.isArray(row['missingPermissions'])
          ? (row['missingPermissions'] as string[])
          : row['missingPermissions']
            ? [String(row['missingPermissions'])]
            : [])
      ];
      mapRow[column.header] = actions.join('; ');
    } else if (Array.isArray(value)) {
      mapRow[column.header] = value.join('; ');
    } else {
      mapRow[column.header] = value ?? '';
    }
  }
  return mapRow;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const { versionId } = req.body as { versionId: string };

      try {
        await schemaEndpointDownload.validateAsync(
          { versionId: versionId },
          { context: { versionId: versionId } }
        );
      } catch (validationError) {
        return res.status(400).json({
          isSuccess: false,
          message:
            validationError instanceof Error
              ? validationError.message.replace(/ \(value\)$/, '')
              : 'Validation error.'
        });
      }

      const version = await prismaMdr.versions.findUnique({
        where: { id: versionId },
        include: { customer: { include: { customerSites: true } } }
      });
      if (!version) {
        return res
          .status(404)
          .json({ isSuccess: false, message: 'Version not found.' });
      }

      const customerCode: string = version.customer.code;
      const hasMultipleSites: boolean =
        version.customer.customerSites.length > 1;
      const sheetConfigs = getSheetConfigs(customerCode, hasMultipleSites);

      const flaggedEndpoints: IEndpoint[] =
        (await prismaMdr.flaggedEndpoints.findMany({
          where: { versionId: versionId },
          orderBy: { createdAt: 'desc' }
        })) as IEndpoint[];

      const workbook = new ExcelJS.Workbook();
      for (const sheetConfig of sheetConfigs) {
        let filteredEndpoints: IEndpoint[] = [];
        if (sheetConfig.flagConditions !== '') {
          filteredEndpoints = flaggedEndpoints.filter(
            (endpoint: IEndpoint): boolean => {
              const flagConditions = endpoint.flagConditions as string[];
              return (
                Array.isArray(flagConditions) &&
                flagConditions.includes(sheetConfig.flagConditions)
              );
            }
          );
        } else {
          filteredEndpoints = flaggedEndpoints.filter(
            (endpoint: IEndpoint): boolean => {
              return (
                endpoint.status ===
                sheetConfig.name.toLowerCase().replace(' ', '_')
              );
            }
          );
        }

        const rows: Record<string, unknown>[] = filteredEndpoints.map(
          (row: IEndpoint): Record<string, unknown> =>
            getMapRow(
              row as unknown as Record<string, unknown>,
              sheetConfig.columns,
              sheetConfig.flagConditions
            )
        );

        const worksheet = workbook.addWorksheet(sheetConfig.name);
        worksheet.columns = sheetConfig.columns.map((column: IExcelColumn) => ({
          header: column.header,
          key: column.header,
          width: column.width ?? 20
        }));
        for (const row of rows) {
          worksheet.addRow(row);
        }
        worksheet.eachRow({ includeEmpty: true }, (row): void => {
          row.height = 20;
        });
      }
      const buffer =
        await (workbook.xlsx.writeBuffer() as unknown as Promise<Buffer>);

      const fileNameVersion: string = version.versionName.replace(
        'ersion ',
        ''
      );
      const fileNamePeriodDateTime: string = new Date(version.periodDate)
        .toLocaleDateString('en-US', {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit'
        })
        .replace(/\D/g, '');
      const fileNameCurrentDateTime: string = new Date(version.periodDate)
        .toLocaleDateString('en-US', {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        })
        .replace(/\D/g, '');
      const fileName = `${customerCode}_${fileNameVersion}_${fileNamePeriodDateTime}_${fileNameCurrentDateTime}.xlsx`;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName}"`
      );
      res.send(buffer);
    }
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
