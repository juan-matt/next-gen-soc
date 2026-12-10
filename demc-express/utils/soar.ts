import { ISOARCase, ISOARInstance, ISOARIntegration } from '%/interfaces/core';
import { decrypt } from '%/utils/encryption';
import prisma from '%/utils/prisma';

// SOAR instances for Ticket Checking: the active ones in Manage > SOAR
// Connections (AppKey stored encrypted), plus SOAR_INSTANCES from the env.
// Returns the https origin of each instance.
const soarOrigin = (value: string): string | null => {
  const raw = value.trim().replace(/\/+$/, '');
  if (/^https:\/\//i.test(raw)) {
    try {
      return new URL(raw).origin;
    } catch {
      return null;
    }
  }
  return /^[a-z0-9][a-z0-9-]{0,62}$/i.test(raw) ? `https://${raw.toLowerCase()}.siemplify-soar.com` : null;
};

export const getTicketSoarInstances = async (): Promise<{ name: string; origin: string; key: string }[]> => {
  const out: { name: string; origin: string; key: string }[] = [];
  try {
    const rows = await prisma.soarInstances.findMany({ where: { isActive: true } });
    for (const row of rows) {
      const origin = soarOrigin(row.url);
      let key = '';
      try {
        key = decrypt(row.appKey);
      } catch {
        key = '';
      }
      if (origin && key) out.push({ name: row.name, origin, key });
      else console.error(`[SOAR] Skipped SOAR connection '${row.name}' - URL or AppKey could not be read.`);
    }
  } catch (error) {
    console.error('[SOAR] Could not read SOAR connections -', error);
  }
  let fromEnv: ISOARInstance[] = [];
  try {
    fromEnv = JSON.parse(process.env.SOAR_INSTANCES ?? '[]');
  } catch {
    fromEnv = [];
  }
  for (const { name, url, key } of fromEnv) {
    const origin = soarOrigin(url);
    if (origin && key && !out.some((i) => i.origin === origin)) out.push({ name, origin, key });
  }
  return out;
};
import axiosBase from 'axios';

// Google SecOps SOAR is read-only for AgenticSOC: only GET and the case search
// (POST .../search/CaseSearchEverything, which changes nothing) are allowed.
export const soarAxios = axiosBase.create();
const axios = soarAxios;
axios.interceptors.request.use((config) => {
  const method = (config.method ?? 'get').toLowerCase();
  const url = config.url ?? '';
  if (method === 'get' || /\/api\/external\/v1\/search\/CaseSearchEverything$/.test(url.split('?')[0])) return config;
  throw new Error(`Google SecOps SOAR is read-only for AgenticSOC: blocked ${method.toUpperCase()} ${url.split('?')[0]}.`);
});

interface ReleaseNote {
  version: string;
  changelogItems: string[];
}

const getVersionRange = (
  installedVersion: string,
  latestVersion: string
): string[] => {
  const installedVersionInt = parseInt(installedVersion);
  const latestVersionInt = parseInt(latestVersion);
  const newVersion: string[] = [];
  for (
    let version = installedVersionInt + 1;
    version <= latestVersionInt;
    version++
  ) {
    newVersion.push(`${version}.0`);
  }
  return newVersion;
};

const getReleaseNotes = async (
  url: string,
  key: string,
  identifier: string,
  versions: string[]
): Promise<string[]> => {
  try {
    const { data } = await axios.get(
      `https://${url}.siemplify-soar.com/v1alpha/projects/unknown/locations/unknown/instances/unknown/marketplaceIntegrations/${identifier}?format=camel`,
      { headers: { AppKey: key } }
    );
    const releaseNotes: ReleaseNote[] =
      data.integrationItemInfo?.releaseNotes ?? [];
    return versions.flatMap((version: string): string[] => {
      const releaseVersion = releaseNotes.find(
        (releaseNote: ReleaseNote): boolean => releaseNote.version === version
      );
      return releaseVersion?.changelogItems ?? [];
    });
  } catch (error) {
    if (axiosBase.isAxiosError(error)) {
      console.error(
        `[SOAR] Get Release Notes - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error('[SOAR] Get Release Notes - Unexpected error -', error);
    }
    return [];
  }
};

export const getSOARIntegrationUpdate = async (): Promise<
  ISOARIntegration[]
> => {
  try {
    const instances: ISOARInstance[] = JSON.parse(
      process.env.SOAR_INSTANCES ?? '[]'
    );

    const pIntegrations = await Promise.allSettled(
      instances.map(async ({ name, url, key }: ISOARInstance) => {
        const { data } = await axios.get(
          `https://${url}.siemplify-soar.com/api/external/v1/store/GetIntegrationsStoreData`,
          { headers: { AppKey: key } }
        );
        const integrations: ISOARIntegration[] = data.integrations ?? [];
        const integrationsOutdated = integrations.filter(
          (integration: ISOARIntegration): boolean =>
            (integration.installedVersion ?? 0) > 0 &&
            (integration.version ?? 0) > (integration.installedVersion ?? 0)
        );

        return Promise.all(
          integrationsOutdated.map(async (integration: ISOARIntegration) => ({
            displayName: integration.displayName,
            identifier: integration.identifier,
            versionForDisplay: integration.versionForDisplay,
            installedVersionForDisplay: integration.installedVersionForDisplay,
            version: integration.version,
            installedVersion: integration.installedVersion,
            sourceUrl: url,
            sourceName: name,
            releaseNotes: await getReleaseNotes(
              url,
              key,
              integration.identifier ?? '',
              getVersionRange(
                integration.installedVersionForDisplay ?? '0.0',
                integration.versionForDisplay ?? '0.0'
              )
            )
          }))
        );
      })
    );

    return pIntegrations.flatMap((pIntegration): ISOARIntegration[] => {
      if (pIntegration.status === 'rejected') {
        console.error(
          '[SOAR] Get Integration Update - Axios error -',
          pIntegration.reason
        );
        return [];
      }
      return pIntegration.value;
    });
  } catch (error) {
    console.error('[SOAR] Get Integration Update - Unexpected error -', error);
    return [];
  }
};

export const getSOARPowerUpUpdate = async (): Promise<ISOARIntegration[]> => {
  try {
    const instances: ISOARInstance[] = JSON.parse(
      process.env.SOAR_INSTANCES ?? '[]'
    );

    const pPowerUps = await Promise.allSettled(
      instances.map(async ({ name, url, key }: ISOARInstance) => {
        const { data } = await axios.get(
          `https://${url}.siemplify-soar.com/api/external/v1/store/GetPowerUpsStoreData`,
          { headers: { AppKey: key } }
        );
        const powerUps: ISOARIntegration[] = data.integrations ?? [];
        const powerUpsOutdated = powerUps.filter(
          (powerUp: ISOARIntegration): boolean => {
            const installed = parseFloat(
              powerUp.installedVersionForDisplay ?? '0'
            );
            const latest = parseFloat(powerUp.versionForDisplay ?? '0');
            return installed > 0 && latest > installed;
          }
        );

        return Promise.all(
          powerUpsOutdated.map(async (powerUp: ISOARIntegration) => ({
            displayName: powerUp.displayName,
            identifier: powerUp.identifier,
            versionForDisplay: powerUp.versionForDisplay,
            installedVersionForDisplay: powerUp.installedVersionForDisplay,
            version: powerUp.version,
            installedVersion: powerUp.installedVersion,
            sourceUrl: url,
            sourceName: name,
            releaseNotes: await getReleaseNotes(
              url,
              key,
              powerUp.identifier ?? '',
              getVersionRange(
                powerUp.installedVersionForDisplay ?? '0.0',
                powerUp.versionForDisplay ?? '0.0'
              )
            )
          }))
        );
      })
    );

    return pPowerUps.flatMap((pPowerUp): ISOARIntegration[] => {
      if (pPowerUp.status === 'rejected') {
        console.error(
          '[SOAR] Get Power Up Update - Axios error -',
          pPowerUp.reason
        );
        return [];
      }
      return pPowerUp.value;
    });
  } catch (error) {
    console.error('[SOAR] Get Power Up Update - Unexpected error -', error);
    return [];
  }
};

export const getSOARCasesWithTags = async (
  startTime: Date,
  endTime: Date,
  soarCaseId?: string,
  soarEnvironment?: string
): Promise<ISOARCase[]> => {
  try {
    const instances = await getTicketSoarInstances();

    const pCases = await Promise.allSettled(
      instances.map(async ({ name, origin, key }) => {
        // Case search: a read, nothing is changed in SOAR.
        const { data } = await axios.post(
          `${origin}/api/external/v1/search/CaseSearchEverything`,
          {
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
            pageSize: 999,
            requestedPage: 0,
            timeRangeFilter: 0,
            ...(soarCaseId &&
              soarEnvironment && {
                title: `Caseids: ${soarCaseId}`,
                environment: [soarEnvironment]
              })
          },
          { headers: { AppKey: key } }
        );

        const cases: any[] = data.results ?? [];
        return cases
          .filter((soarCase: any): boolean => {
            const tags: string[] = soarCase.tags ?? [];
            return !tags.some(
              (tag: string): boolean =>
                name === 'KAI' || tag.startsWith('MSEKA-')
            );
          })
          .filter((soarCase: any): boolean => {
            const environment: string = soarCase.environment ?? '';
            return environment !== 'Indonesia Steel Tube Works';
          })
          .map((soarCase: any): ISOARCase => ({
            soarCaseId: String(soarCase.id ?? ''),
            soarCaseName: soarCase.title,
            soarTags: (soarCase.tags ?? []).filter((tag: string): boolean =>
              tag.startsWith('MSE')
            ),
            soarEnvironment: soarCase.environment ?? '',
            soarAssignee: soarCase.userAssigned ?? '',
            soarCreatedAt: new Date(soarCase.time)
          }));
      })
    );

    return pCases.flatMap((pCase): ISOARCase[] => {
      if (pCase.status === 'rejected') {
        console.error('[SOAR] Get Cases - Axios error -', pCase.reason);
        return [];
      }
      return pCase.value;
    });
  } catch (error) {
    console.error('[SOAR] Get Cases - Unexpected error -', error);
    return [];
  }
};
