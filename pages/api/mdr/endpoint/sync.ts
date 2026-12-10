import { ETemplateError } from '@/enums/template-error-enum';
import {
  IAgentVersion,
  IAgentVersionOsType,
  ICustomer,
  ICustomerSite,
  IEndpoint,
  IVersion
} from '@/interfaces/mdr';
import { IEndpointSyncAPI } from '@/interfaces/mdr/api';
import { getS1Consoles } from '@/utils/integrations';
import { s1Client } from '@/utils/mdr-sources';
import prismaMdr from '@/utils/prisma/mdr';
import { schemaEndpointSync } from '@/utils/validator/mdr';
import type { NextApiRequest, NextApiResponse } from 'next';

const BATCH_SIZE = 1000;

const compareAgentVersion = (
  agentVersionA: string,
  agentVersionB: string
): number => {
  const arrAgentVersionA: number[] = agentVersionA.split('.').map(Number);
  const arrAgentVersionB: number[] = agentVersionB.split('.').map(Number);
  const arrLength: number = Math.max(
    arrAgentVersionA.length,
    arrAgentVersionB.length
  );
  for (let arrIndex = 0; arrIndex < arrLength; arrIndex++) {
    const agentVersionDiff: number =
      (arrAgentVersionA[arrIndex] ?? 0) - (arrAgentVersionB[arrIndex] ?? 0);
    if (agentVersionDiff !== 0) return agentVersionDiff > 0 ? 1 : -1;
  }
  return 0;
};

const checkConditions = (
  endpoint: any,
  agentVersionOsType: IAgentVersionOsType,
  duplicateEndpoints: Set<string>
): string[] => {
  const flagConditions: string[] = [];

  const osType: keyof IAgentVersionOsType = (
    endpoint.osType ?? ''
  ).toLowerCase();
  const agentVersion: string = agentVersionOsType[osType]!;
  if (
    agentVersion &&
    endpoint.agentVersion &&
    compareAgentVersion(endpoint.agentVersion, agentVersion) < 0
  ) {
    flagConditions.push('Endpoint Agent Outdated');
  }

  if (
    (endpoint.userActionsNeeded && endpoint.userActionsNeeded.length > 0) ||
    (endpoint.missingPermissions && endpoint.missingPermissions.length > 0)
  ) {
    flagConditions.push('Endpoint Pending Action');
  }

  if (endpoint.lastActiveDate) {
    const elapsedMilliseconds = Date.now() - new Date(endpoint.lastActiveDate).getTime();
    if (elapsedMilliseconds / (1000 * 60 * 60 * 24) > 30) {
      flagConditions.push('Endpoint Inactive >30D');
    }
  }

  if (duplicateEndpoints.has((endpoint.computerName ?? '').toLowerCase())) {
    flagConditions.push('Endpoint Duplicated');
  }

  const operationalState: string = (
    endpoint.operationalState ?? ''
  ).toLowerCase();
  if (operationalState !== '' && operationalState !== 'na') {
    flagConditions.push('Endpoint Status Agent');
    if (operationalState === 'db_corruption') {
      endpoint.operationalState =
        'Agent security capabilities are limited due to database corruption.';
    } else if (operationalState === 'auto_fully_disabled') {
      endpoint.operationalState =
        'Agent security capabilities are disabled due to a persistent database error. This endpoint is unprotected.';
    }
  }

  return flagConditions;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<IEndpointSyncAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const { customerId } = req.body;

      try {
        await schemaEndpointSync.validateAsync(
          { customerId: customerId },
          { context: { customerId: customerId } }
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

      const defaultAgentVersionOsType: IAgentVersionOsType = {
        windows: '',
        linux: '',
        macos: ''
      };
      const agentVersions = await Promise.all(
        (
          Object.keys(defaultAgentVersionOsType) as Array<
            keyof IAgentVersionOsType
          >
        ).map((osType: keyof IAgentVersionOsType) =>
          prismaMdr.agentVersion.findFirst({
            where: { osType: osType },
            orderBy: { createdAt: 'desc' }
          })
        )
      );
      const agentVersionOsType: IAgentVersionOsType = agentVersions.reduce(
        (
          reducedAgentVersion: IAgentVersionOsType,
          agentVersion: IAgentVersion | null
        ): IAgentVersionOsType => ({
          ...reducedAgentVersion,
          ...(agentVersion && {
            [agentVersion.osType!]: agentVersion.minVersion
          })
        }),
        defaultAgentVersionOsType
      );
      if (
        Object.values(agentVersionOsType).some(
          (agentVersion: any): boolean => !agentVersion
        )
      ) {
        return res.status(422).json({
          isSuccess: false,
          message: 'Agent version is required for all OS types.'
        });
      }

      const customer: ICustomer = (await prismaMdr.customers.findUnique({
        select: {
          id: true,
          code: true,
          region: true,
          customerSites: {
            select: {
              id: true,
              siteId: true
            }
          }
        },
        where: { id: customerId }
      })) as ICustomer;
      if (!customer) {
        return res
          .status(404)
          .json({ isSuccess: false, message: 'Customer not found.' });
      }
      const customerSiteIds: string[] = customer.customerSites!.map(
        (customerSite: ICustomerSite): string => customerSite.siteId!
      );

      // SentinelOne console of the customer's region: Admin > Integrations >
      // EDR / MDR, else the server env (MDR_APNE_* / MDR_APSE_*). GET only.
      const s1Console = (await getS1Consoles()).find(
        (c) => c.region.toUpperCase() === String(customer.region).toUpperCase()
      );
      if (!s1Console) {
        throw new Error(
          `No SentinelOne console for region ${customer.region}. Add it in Admin > Integrations > EDR / MDR.`
        );
      }
      const axiosSentinelOne = s1Client(s1Console);
      let endpoints: any[] = [];
      for (const customerSiteId of customerSiteIds) {
        let nextCursor: string | null = null;
        do {
          const { data, pagination }: { data: any; pagination: any } = (
            await axiosSentinelOne.get('agents', {
              params: {
                limit: 1000,
                siteIds: customerSiteId,
                ...(nextCursor ? { cursor: nextCursor } : {})
              }
            })
          ).data;
          endpoints.push(...(data ?? []));
          nextCursor = pagination?.nextCursor ?? null;
        } while (nextCursor);
      }

      if (endpoints.length === 0) {
        return res.status(200).json({
          isSuccess: true,
          message: `Endpoint for customer ${customer.code} is still up to date.`,
          data: { totalFlagged: 0, totalFetched: endpoints.length, version: '' }
        });
      }

      const previousVersion = (await prismaMdr.versions.findFirst({
        select: {
          id: true,
          versionName: true
        },
        where: { customerId: customerId },
        orderBy: { createdAt: 'desc' }
      })) as IVersion;
      const newVersion = (await prismaMdr.versions.create({
        data: {
          versionName: `Version ${parseInt(previousVersion?.versionName?.replace('Version ', '') ?? '0') + 1}`,
          periodDate: new Date(),
          totalFetched: endpoints.length,
          totalFlagged: 0,
          customerId: customerId
        },
        select: {
          id: true,
          versionName: true
        }
      })) as IVersion;

      const completedEndpoints = (await prismaMdr.endpoints.findMany({
        select: {
          uuid: true
        },
        where: { status: 'completed', version: { customerId: customerId } },
        distinct: ['uuid']
      })) as IEndpoint[];
      const completedUUIDs = new Set(
        completedEndpoints.map(
          (completedEndpoint: IEndpoint): string => completedEndpoint.uuid!
        )
      );

      const previousEndpointsMap = new Map<string, IEndpoint>();
      if (previousVersion) {
        const previousEndpoints = (await prismaMdr.endpoints.findMany({
          where: { versionId: previousVersion.id! }
        })) as IEndpoint[];
        for (const previousEndpoint of previousEndpoints) {
          previousEndpointsMap.set(previousEndpoint.uuid!, previousEndpoint);
        }
      }

      const frequencyEndpoints = new Map<string, number>();
      for (const item of endpoints) {
        const computerNameLower = (item.computerName ?? '').toLowerCase();
        frequencyEndpoints.set(
          computerNameLower,
          (frequencyEndpoints.get(computerNameLower) ?? 0) + 1
        );
      }
      const duplicateEndpoints = new Set(
        [...frequencyEndpoints.entries()]
          .filter(([, count]: [string, number]): boolean => count > 1)
          .map(([name]: [string, number]): string => name)
      );

      let totalFlagged: number = 0;

      for (
        let indexBatch: number = 0;
        indexBatch < endpoints.length;
        indexBatch += BATCH_SIZE
      ) {
        const batchEndpoints: any[] = endpoints.slice(
          indexBatch,
          indexBatch + BATCH_SIZE
        );
        const insertEndpoint: IEndpoint[] = [];
        const insertFlaggedEndpoint: IEndpoint[] = [];

        for (const batchEndpoint of batchEndpoints) {
          const uuid: string = batchEndpoint.uuid ?? '';
          const previousEndpoint: IEndpoint | undefined =
            previousEndpointsMap.get(uuid);
          const flagConditions: string[] = checkConditions(
            batchEndpoint,
            agentVersionOsType,
            duplicateEndpoints
          );

          let status: string = 'new_data';
          if (
            previousEndpoint?.status === 'completed' ||
            completedUUIDs.has(uuid)
          ) {
            status = 'completed';
          } else if (flagConditions.length > 0) {
            status = 'on_progress';
            totalFlagged++;
          }

          const actionToDoParts: string[] = [];
          const furtherCheckingParts: string[] = [];
          if (flagConditions.includes('Endpoint Pending Action')) {
            actionToDoParts.push(
              '[Pending Action] Terdapat beberapa kapabilitas dynamic monitoring yang hanya akan aktif setelah endpoint dilakukan restart.'
            );
            batchEndpoint.pendingActionStatus = [
              ...(Array.isArray(batchEndpoint.userActionsNeeded)
                ? batchEndpoint.userActionsNeeded
                : batchEndpoint.userActionsNeeded
                  ? [String(batchEndpoint.userActionsNeeded)]
                  : []),
              ...(Array.isArray(batchEndpoint.missingPermissions)
                ? batchEndpoint.missingPermissions
                : batchEndpoint.missingPermissions
                  ? [String(batchEndpoint.missingPermissions)]
                  : [])
            ].join('; ');
          }
          if (flagConditions.includes('Endpoint Agent Outdated')) {
            const osType: keyof IAgentVersionOsType = (
              batchEndpoint.osType ?? ''
            ).toLowerCase();
            const minimumVersion: string =
              agentVersionOsType[osType] ?? 'terbaru';
            actionToDoParts.push(
              '[Agent Outdated] Periksa dan validasi apakah endpoint masih aktif digunakan. ' +
                `Jika endpoint masih aktif digunakan, lakukan upgrade agent secara manual ke versi ${minimumVersion}. ` +
                'Jika endpoint sudah tidak digunakan, disarankan untuk melakukan decommission endpoint melalui console.'
            );
          }
          if (flagConditions.includes('Endpoint Inactive >30D')) {
            const osType: keyof IAgentVersionOsType = (
              batchEndpoint.osType ?? ''
            ).toLowerCase();
            const minimumVersion: string =
              agentVersionOsType[osType] ?? 'terbaru';
            actionToDoParts.push(
              '[Inactive >30D] Periksa dan validasi apakah endpoint masih aktif digunakan. ' +
                `Jika endpoint masih aktif digunakan, lakukan upgrade agent secara manual ke versi ${minimumVersion}. ` +
                'Jika endpoint sudah tidak digunakan, disarankan untuk melakukan decommission endpoint melalui console.'
            );
          }
          if (flagConditions.includes('Endpoint Duplicated')) {
            actionToDoParts.push(
              '[Duplicated] Periksa dan validasi apakah endpoint masih aktif digunakan. ' +
                'Jika endpoint masih aktif digunakan, lakukan penyesuaian nama endpoint. ' +
                'Jika endpoint sudah tidak digunakan, disarankan untuk melakukan decommission endpoint melalui console. ' +
                'Note: Gunakan kolom "Last Active" sebagai acuan untuk membantu memastikan endpoint mana yang masih aktif digunakan.'
            );
            if (batchEndpoint.isDecommissioned === true) {
              furtherCheckingParts.push(
                '[Pending Action] Endpoint telah dilakukan decommission, lakukan pengecekan lebih lanjut.'
              );
            }
          }
          if (flagConditions.includes('Endpoint Status Agent')) {
            const operationalState: string =
              batchEndpoint.operationalState ?? '';
            if (
              operationalState ===
              'Agent security capabilities are limited due to database corruption.'
            ) {
              actionToDoParts.push(
                '[Status Agent] Periksa dan validasi apakah endpoint masih aktif digunakan. ' +
                  'Jika endpoint masih aktif digunakan, lakukan pengecekan kondisi resource (disk space, memory, atau status VM clone). ' +
                  'Apabila resource penuh, lakukan clean up, kemudian reboot endpoint, dan aktifkan kembali agent (melalui console atau secara manual). ' +
                  'Jika endpoint sudah tidak digunakan, disarankan untuk melakukan decommission endpoint melalui console. '
              );
            } else if (
              operationalState ===
              'Agent security capabilities are disabled due to a persistent database error. This endpoint is unprotected.'
            ) {
              actionToDoParts.push(
                '[Status Agent] Agent mengalami error database yang bersifat persisten. ' +
                  'Kondisi ini umumnya terjadi ketika resource endpoint penuh (misalnya: kehabisan disk space, kekurangan memory, atau merupakan VM yang baru saja di-clone). ' +
                  'Lakukan clean up, kemudian reboot endpoint, dan aktifkan kembali agent (melalui console atau secara manual).'
              );
            } else {
              actionToDoParts.push(
                `[Status Agent] Operational State: ${operationalState}. ` +
                  'Lakukan pengecekan kondisi agent pada endpoint.'
              );
            }
          }

          const actionToDo: string | null =
            actionToDoParts.length > 0 ? actionToDoParts.join('\n\n') : null;
          const furtherChecking: string | null =
            furtherCheckingParts.length > 0
              ? furtherCheckingParts.join('\n\n')
              : null;

          const endpoint = {
            uuid: uuid,
            agentVersion: batchEndpoint.agentVersion ?? '',
            computerName: batchEndpoint.computerName ?? '',
            machineType: batchEndpoint.machineType ?? '',
            osType: batchEndpoint.osType ?? '',
            serialNumber: batchEndpoint.serialNumber ?? '',
            lastLoggedInUserName: batchEndpoint.lastLoggedInUserName ?? '',
            lastActiveDate: new Date(batchEndpoint.lastActiveDate),
            operationalState: batchEndpoint.operationalState ?? '',
            isDecommissioned: batchEndpoint.isDecommissioned ?? false,
            isUninstalled: batchEndpoint.isUninstalled ?? false,
            accountName: batchEndpoint.accountName ?? '',
            siteName: batchEndpoint.siteName ?? '',
            userActionsNeeded: batchEndpoint.userActionsNeeded ?? [],
            missingPermissions: batchEndpoint.missingPermissions ?? [],
            pendingActionStatus: batchEndpoint.pendingActionStatus ?? '',

            status: status,
            flagConditions: flagConditions,
            actionToDo: actionToDo ?? previousEndpoint?.actionToDo ?? '',
            progressUpdate: previousEndpoint?.progressUpdate ?? '',
            furtherChecking:
              furtherChecking ?? previousEndpoint?.furtherChecking ?? '',
            resolvedDate: previousEndpoint?.resolvedDate ?? null,

            versionId: newVersion.id
          };

          insertEndpoint.push(endpoint);
          if (flagConditions.length > 0) insertFlaggedEndpoint.push(endpoint);
        }

        await prismaMdr.endpoints.createMany({ data: insertEndpoint as never });
        if (insertFlaggedEndpoint.length > 0) {
          await prismaMdr.flaggedEndpoints.createMany({
            data: insertFlaggedEndpoint as never
          });
        }
      }

      await prismaMdr.versions.update({
        data: {
          totalFlagged: totalFlagged
        },
        where: { id: newVersion.id! }
      });

      return res.status(200).json({
        isSuccess: true,
        message: `Endpoint for customer ${customer.code} (${newVersion.versionName}) has been successfully synced. Total endpoint(s): ${endpoints.length}. Total flagged endpoint(s): ${totalFlagged}.`,
        data: {
          totalFlagged: totalFlagged,
          totalFetched: endpoints.length,
          version: newVersion.id!
        }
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
  }
}
