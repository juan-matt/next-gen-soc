import { ETemplateError } from '@/enums/template-error-enum';
import { IEndpointUploadAPI } from '@/interfaces/mdr/api';
import prismaMdr from '@/utils/prisma/mdr';
import ExcelJS from 'exceljs';
import formidable from 'formidable';
import fs from 'fs';
import type { NextApiRequest, NextApiResponse } from 'next';

export const config = { api: { bodyParser: false } };

interface ISheetRow {
  endpointId: string;
  flag: string;
  fields: Record<string, unknown>;
}

function getField(customerCode: string): Record<string, string> {
  return {
    Status: 'status',
    [`Action To Do by ${customerCode}`]: 'actionToDo',
    [`Progress Update by ${customerCode}`]: 'progressUpdate',
    'Further Checking by MDR': 'furtherChecking',
    'Resolved Date': 'resolvedDate'
  };
}

function getExcelDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const excelEpochUtc = Date.UTC(1899, 11, 30);
    const serialDate = new Date(excelEpochUtc + value * 24 * 60 * 60 * 1000);
    if (isNaN(serialDate.getTime())) return null;
    return new Date(
      serialDate.getUTCFullYear(),
      serialDate.getUTCMonth(),
      serialDate.getUTCDate()
    );
  }
  const date = new Date(value as string);
  return isNaN(date.getTime()) ? null : date;
}

function getCellValue(cell: ExcelJS.Cell): unknown {
  const value = cell.value;
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  return cell.text;
}

function sheetToJson(worksheet: ExcelJS.Worksheet): Record<string, unknown>[] {
  const headers: Record<number, string> = {};
  worksheet.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const header = cell.text?.trim();
    if (header) headers[colNumber] = header;
  });

  const rows: Record<string, unknown>[] = [];
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber++) {
    const worksheetRow = worksheet.getRow(rowNumber);
    const record: Record<string, unknown> = {};
    let hasValue = false;
    for (const [colNumber, header] of Object.entries(headers)) {
      const value = getCellValue(worksheetRow.getCell(Number(colNumber)));
      if (value !== null && value !== undefined && value !== '') {
        record[header] = value;
        hasValue = true;
      }
    }
    if (hasValue) rows.push(record);
  }
  return rows;
}

function appendText(
  existing: string | undefined | null,
  incoming: string
): string {
  const existingText = existing?.trim() ?? '';
  const incomingText = incoming.trim();
  if (!existingText) return incomingText;
  if (!incomingText) return existingText;
  return `${existingText}\n\n${incomingText}`;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IEndpointUploadAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  let filepath: string | null = null;
  try {
    if (req.method === 'POST') {
      const form = formidable({ maxFileSize: 10 * 1024 * 1024 });
      const [, files] = await form.parse(req);
      const file = files.file?.[0];
      if (!file) {
        return res.status(400).json({
          isSuccess: false,
          message: 'File not found.'
        });
      }

      filepath = file.filepath;
      const buffer = fs.readFileSync(file.filepath);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(
        buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]
      );

      const fileName: string = file.originalFilename ?? '';
      const fileNameWithoutExt: string = fileName
        ? fileName.slice(0, -5)
        : fileName;
      const fileNameParts: string[] = fileNameWithoutExt.split('_');

      const customerCode: string = fileNameParts[0] ?? '';
      const versionName: string =
        fileNameParts[1]?.replace('V', 'Version ') ?? '';
      if (!customerCode || !versionName) {
        return res.status(400).json({
          isSuccess: false,
          message: 'File name is invalid.'
        });
      }

      const version = await prismaMdr.versions.findFirst({
        where: {
          versionName: { contains: versionName },
          customer: { code: customerCode }
        },
        include: { customer: true }
      });
      if (!version) {
        return res.status(404).json({
          isSuccess: false,
          message: `Customer ${customerCode} with version ${versionName} not found.`
        });
      }

      const sheetRows: ISheetRow[] = [];
      for (const worksheet of workbook.worksheets) {
        const sheetMap: Record<string, string> = {
          'Endpoint Agent Outdated': 'Endpoint Agent Outdated',
          'Endpoint Pending Action': 'Endpoint Pending Action',
          'Endpoint Inactive >30D': 'Endpoint Inactive >30D',
          'Endpoint Duplicated': 'Endpoint Duplicated',
          'Endpoint Status Agent': 'Endpoint Status Agent'
        };
        const flagConditions: string = sheetMap[worksheet.name];
        if (!flagConditions) continue;

        const rows = sheetToJson(worksheet);
        for (const row of rows) {
          const endpointId: string = String(row['ID'] ?? '').trim();
          if (endpointId) {
            sheetRows.push({
              endpointId: endpointId,
              flag: flagConditions,
              fields: row
            });
          }
        }
      }
      if (sheetRows.length === 0) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Valid row not found.'
        });
      }

      const sheetRecords = new Map<string, ISheetRow[]>();
      for (const row of sheetRows) {
        const existingSheetRecords: ISheetRow[] =
          sheetRecords.get(row.endpointId) ?? [];
        existingSheetRecords.push(row);
        sheetRecords.set(row.endpointId, existingSheetRecords);
      }

      let updatedCount: number = 0;
      let completedCount: number = 0;
      const completedUUIDs: string[] = [];
      for (const [recordId, rows] of sheetRecords) {
        const flaggedEndpoint = await prismaMdr.flaggedEndpoints.findUnique({
          where: { id: recordId }
        });
        if (!flaggedEndpoint) continue;

        const currentEndpoint = await prismaMdr.endpoints.findFirst({
          where: { uuid: flaggedEndpoint.uuid, versionId: version.id }
        });
        if (!currentEndpoint) continue;

        const currentFlags: string[] = Array.isArray(
          currentEndpoint.flagConditions
        )
          ? [...(currentEndpoint.flagConditions as string[])]
          : [];

        const updatedRecord: Record<string, unknown> = {};
        const completedFlagConditions: string[] = [];
        const fields: Record<string, string> = getField(version.customer.code!);
        for (const row of rows) {
          for (const [header, field] of Object.entries(fields)) {
            if (field === 'status') continue;
            const cellValue: unknown =
              row.fields[header] ??
              (field === 'furtherChecking'
                ? Object.entries(row.fields).find(([name]) => name.startsWith(`${header} `))?.[1]
                : undefined);
            if (cellValue === undefined || cellValue === '') continue;

            if (field === 'resolvedDate') {
              const parsedDate: Date | null = getExcelDate(cellValue);
              if (parsedDate) updatedRecord[field] = parsedDate;
            } else if (
              new Set(['progressUpdate', 'furtherChecking']).has(field)
            ) {
              const cellValueTrim: string = String(cellValue).trim();
              const base: string =
                (updatedRecord[field] as string | undefined) ??
                ((currentEndpoint as Record<string, unknown>)[field] as
                  string | undefined) ??
                '';
              const baseParts: string[] = base
                .split('\n\n---\n\n')
                .map((basePart: string): string => basePart.trim());
              if (!baseParts.includes(cellValueTrim)) {
                updatedRecord[field] = appendText(base, cellValueTrim);
              }
            } else {
              updatedRecord[field] = String(cellValue).trim();
            }
          }
          const status: unknown = row.fields['Status'];
          if (status && String(status).trim().toLowerCase() === 'completed') {
            completedFlagConditions.push(row.flag);
          }
        }

        const remainingFlagConditions: string[] = currentFlags.filter(
          (flagCondition: string): boolean =>
            !completedFlagConditions.includes(flagCondition)
        );
        if (completedFlagConditions.length > 0) {
          updatedRecord.flagConditions = remainingFlagConditions;
          if (remainingFlagConditions.length === 0) {
            updatedRecord.status = 'completed';
            completedCount++;
            completedUUIDs.push(currentEndpoint.uuid);
          } else {
            updatedRecord.status = 'on_progress';
          }
        }

        if (Object.keys(updatedRecord).length === 0) continue;
        const updatedEndpoints = await prismaMdr.$transaction(
          async (transaction) => {
            const updatedEndpointsResult =
              await transaction.endpoints.updateMany({
                where: { id: currentEndpoint.id },
                data: updatedRecord as never
              });
            await transaction.flaggedEndpoints.updateMany({
              where: { id: recordId },
              data: updatedRecord as never
            });
            return updatedEndpointsResult;
          }
        );
        if (updatedEndpoints.count > 0) updatedCount++;
      }

      if (completedUUIDs.length > 0) {
        const uuids: string[] = [...new Set(completedUUIDs)];
        const futureVersions: { id: string }[] =
          await prismaMdr.versions.findMany({
            select: {
              id: true
            },
            where: {
              customerId: version.customerId,
              createdAt: { gt: version.createdAt }
            }
          });
        if (futureVersions.length > 0) {
          const futureIds: string[] = futureVersions.map(
            (version: { id: string }): string => version.id
          );
          const propagateWhere = {
            uuid: { in: uuids },
            versionId: { in: futureIds }
          };

          await prismaMdr.$transaction(async (transaction): Promise<void> => {
            await transaction.endpoints.updateMany({
              where: propagateWhere,
              data: { status: 'completed' }
            });
            await transaction.flaggedEndpoints.updateMany({
              where: propagateWhere,
              data: { status: 'completed' }
            });
          });
        }
      }

      return res.status(200).json({
        isSuccess: true,
        message: `${updatedCount} row(s) updated across ${workbook.worksheets.length} sheet(s). ${completedCount} marked as completed.`,
        data: { updatedCount, completedCount }
      });
    }
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  } finally {
    if (filepath && fs.existsSync(filepath)) {
      fs.unlinkSync(filepath);
    }
  }
}
