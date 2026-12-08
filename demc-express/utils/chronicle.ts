import { IChronicle, IUDMQueryResult } from '%/interfaces/core';
import { createAxiosChronicle } from '%/utils/axios';
import prisma from '%/utils/prisma';
import axios, { AxiosResponse } from 'axios';

export const executeUDMQuery = async (
  chronicle: IChronicle,
  fullQuery: string,
  startTime: Date,
  endTime: Date
): Promise<IUDMQueryResult> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    const { data } = await axiosChronicle.get(`${basePath}:udmSearch`, {
      params: {
        query: fullQuery,
        'timeRange.startTime': startTime,
        'timeRange.endTime': endTime,
        limit: 1000
      }
    });
    return {
      status: 'success',
      events: (data.events ?? []) as Record<string, any>[]
    };
  } catch (error) {
    let detail: string;
    let statusCode: number | undefined;
    if (axios.isAxiosError(error)) {
      statusCode = error.response?.status;
      const status = statusCode ?? 'unknown';
      const body = JSON.stringify(error.response?.data ?? error.message);
      detail = `HTTP ${status} - ${body}`;
      console.error(
        `[CHRONICLE] Execute UDM Query - Axios error - '${status}': ${body}`
      );
    } else {
      detail = String(error);
      console.error(
        '[CHRONICLE] Execute UDM Query - Unexpected error -',
        error
      );
    }
    return { status: 'error', error: detail.slice(0, 2000), statusCode };
  }
};

const getChronicleResourceName = async (
  chronicle: IChronicle,
  displayName: string
): Promise<string | null> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    let pageToken: string | undefined;
    do {
      const {
        data
      }: AxiosResponse<{
        rules?: { name?: string; displayName?: string }[];
        nextPageToken?: string;
      }> = await axiosChronicle.get(`${basePath}/rules`, {
        params: pageToken
          ? { pageSize: 1000, pageToken: pageToken }
          : { pageSize: 1000 }
      });
      const found = data?.rules?.find(
        (rule: { name?: string; displayName?: string }): boolean =>
          rule.displayName === displayName
      );

      if (found?.name) return found.name;
      pageToken = data?.nextPageToken ?? undefined;
    } while (pageToken);

    return null;
  } catch {
    return null;
  }
};

export const deployRule = async (
  chronicle: IChronicle,
  detection: string
): Promise<string | null> => {
  try {
    const displayName =
      detection.match(/^\s*rule\s+([A-Za-z_][A-Za-z0-9_]*)/m)?.[1] ?? null;
    if (!displayName) {
      console.error(
        `[CHRONICLE] Deploy Rule - Validation error - Failed to extract rule name.`
      );
      return null;
    }

    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    const existingResourceName = await getChronicleResourceName(
      chronicle,
      displayName
    );

    if (existingResourceName) {
      const verifyResponse: AxiosResponse<{ success?: boolean }> =
        await axiosChronicle.post(`${basePath}:verifyRuleText`, {
          ruleText: detection
        });

      if (!verifyResponse.data.success) {
        console.error(
          `[CHRONICLE] Deploy Rule - Validation error - Invalid format or syntax.`
        );
        return null;
      }

      try {
        const deployResponse: AxiosResponse<{ name?: string }> =
          await axiosChronicle.patch(
            `/v1alpha/${existingResourceName}`,
            { text: detection },
            { params: { updateMask: 'text' } }
          );
        return deployResponse.data?.name ?? existingResourceName;
      } catch (error) {
        if (
          axios.isAxiosError(error) &&
          error.response?.status === 404 &&
          JSON.stringify(error.response?.data ?? '').includes('RULE_ARCHIVED')
        ) {
          console.error(
            `[CHRONICLE] Deploy Rule - Validation error - Archived.`
          );
        } else {
          console.error('[CHRONICLE] Deploy Rule - Unexpected error -', error);
        }
        return null;
      }
    }

    const response: AxiosResponse<{ name?: string }> =
      await axiosChronicle.post(`${basePath}/rules`, { text: detection });
    return response.data?.name ?? null;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `[CHRONICLE] Deploy Rule - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error('[CHRONICLE] Deploy Rule - Unexpected error -', error);
    }
    return null;
  }
};

export const enableRuleDeployment = async (
  chronicle: IChronicle,
  resourceName: string
): Promise<boolean> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    await axiosChronicle.patch(
      `/v1alpha/${resourceName}/deployment`,
      { enabled: true, alerting: true },
      { params: { updateMask: 'enabled,alerting' } }
    );
    return true;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `[CHRONICLE] Enable Rule Deployment - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error(
        '[CHRONICLE] Enable Rule Deployment - Unexpected error -',
        error
      );
    }
    return false;
  }
};

export const verifyDetection = async (
  chronicle: IChronicle,
  detection: string
): Promise<{
  isValid: boolean;
  diagnostics: Record<string, any>[];
  error?: string; // why the check could not run
}> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    const {
      data
    }: AxiosResponse<{
      success?: boolean;
      compilationDiagnostics?: Record<string, any>[];
    }> = await axiosChronicle.post(`${basePath}:verifyRuleText`, {
      ruleText: detection
    });

    return {
      isValid: data.success === true,
      diagnostics: data.compilationDiagnostics ?? []
    };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `[CHRONICLE] Verify Detection - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error('[CHRONICLE] Verify Detection - Unexpected error -', error);
    }
    const reason = axios.isAxiosError(error)
      ? `Google SecOps answered ${error.response?.status ?? 'with an error'}: ${
          (error.response?.data as { error?: { message?: string } } | undefined)?.error?.message ?? error.message
        }`
      : error instanceof Error
        ? error.message
        : 'The syntax check could not run.';
    return { isValid: false, diagnostics: [], error: reason };
  }
};

export const getUnmonitoredLogTypes = async (
  chronicle: IChronicle,
  customer: { id: string; name: string; isDataRBAC: boolean },
  startTime: Date,
  endTime: Date
): Promise<{
  unmonitoredLogTypes: string[];
  fullQuery: string;
}> => {
  const monitoredAssets = await prisma.assets.findMany({
    select: { logType: true, query: true },
    where: { customerId: customer.id, deletedAt: null }
  });
  const monitoredLogTypes = [
    ...new Set(
      monitoredAssets
        .filter((asset): boolean => !asset.query)
        .map((asset): string | null => asset.logType)
        .filter((logType): logType is string => logType !== null)
    )
  ];
  const unmonitoredLogTypeSet = new Set<string>();

  const maxIterations = 100;
  let initialFullQuery = '';
  for (let index = 0; index < maxIterations; index++) {
    const excludedLogTypes = [
      ...monitoredLogTypes,
      ...Array.from(unmonitoredLogTypeSet),
      'UDM',
      'STIX'
    ];
    const logTypeExclusion = excludedLogTypes
      .map((logType: string): string => `metadata.log_type = "${logType}"`)
      .join(' AND NOT ');

    const monitoredQueries = monitoredAssets
      .filter((asset): boolean => !!asset.query && !!asset.logType)
      .map(
        (asset): string =>
          `metadata.log_type = "${asset.logType}" AND ${asset.query}`
      );
    const queryExclusion = monitoredQueries
      .map((monitoredQuery: string): string => ` AND NOT (${monitoredQuery})`)
      .join('');

    const namespacePrefix = customer.isDataRBAC
      ? `metadata.base_labels.namespaces = "${customer.name}" AND NOT `
      : 'NOT ';

    const fullQuery = namespacePrefix + logTypeExclusion + queryExclusion;
    if (index === 0) initialFullQuery = fullQuery;

    const udmResult = await executeUDMQuery(
      chronicle,
      fullQuery,
      startTime,
      endTime
    );
    const udmEvents: Record<string, any>[] =
      udmResult.status === 'success' ? udmResult.events : [];
    if (udmEvents.length === 0) break;

    let newLogTypeCount = 0;
    for (const udmEvent of udmEvents) {
      const logType = udmEvent?.udm?.metadata?.logType as string;
      if (logType.length > 0 && !unmonitoredLogTypeSet.has(logType)) {
        unmonitoredLogTypeSet.add(logType);
        newLogTypeCount++;
      }
    }
    if (newLogTypeCount === 0) break;

    console.log(
      `[CHRONICLE] Info - (Iteration: ${index + 1}) Found '${newLogTypeCount}' unmonitored log type${newLogTypeCount > 1 ? 's' : ''}, total: '${unmonitoredLogTypeSet.size}'.`
    );
  }

  return {
    fullQuery: initialFullQuery,
    unmonitoredLogTypes: Array.from(unmonitoredLogTypeSet)
  };
};
