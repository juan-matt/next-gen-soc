import { ISOARCase, ISOARInstance, ISOARIntegration } from '%/interfaces/core';
import axios from 'axios';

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
    if (axios.isAxiosError(error)) {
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
    const instances: ISOARInstance[] = JSON.parse(
      process.env.SOAR_INSTANCES ?? '[]'
    );

    const pCases = await Promise.allSettled(
      instances.map(async ({ name, url, key }: ISOARInstance) => {
        const { data } = await axios.post(
          `https://${url}.siemplify-soar.com/api/external/v1/search/CaseSearchEverything`,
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
