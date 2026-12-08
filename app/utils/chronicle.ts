import {
  IChronicle,
  IChronicleRuleStatus,
  IKeyValue,
  IRuleTestDetection,
  IRuleTestResult
} from '@/interfaces/core';
import {
  IChronicleConfigurationAPI,
  IChronicleRuleStatusAPI
} from '@/interfaces/core/api';
import { createAxiosChronicle } from '@/utils/axios/server';
import prisma from '@/utils/prisma';
import axios, { AxiosResponse } from 'axios';

export const getChronicleConfiguration = async (
  id: string
): Promise<IChronicleConfigurationAPI> => {
  const rule = await prisma.detailRules.findFirst({
    select: {
      id: true,
      chronicleResourceName: true,
      customer: {
        select: {
          chronicle: {
            select: {
              gCustomerId: true,
              gcpProjectNumber: true,
              region: true,
              serviceAccount: true
            }
          }
        }
      }
    },
    where: { id, deletedAt: null }
  });
  if (!rule) {
    return {
      isSuccess: false,
      message: 'Use case customer rule not found.'
    };
  } else if (!rule.chronicleResourceName) {
    return {
      isSuccess: false,
      message: 'Use case customer rule has not been synced to Google SecOps.'
    };
  } else if (!rule.customer?.chronicle) {
    return {
      isSuccess: false,
      message: 'Chronicle configuration not found for this customer.'
    };
  }

  return {
    isSuccess: true,
    data: {
      id: rule.id,
      chronicleResourceName: rule.chronicleResourceName,
      chronicle: {
        gCustomerId: rule.customer.chronicle.gCustomerId,
        gcpProjectNumber: rule.customer.chronicle.gcpProjectNumber,
        region: rule.customer.chronicle.region,
        serviceAccount: rule.customer.chronicle.serviceAccount
      }
    }
  };
};

export const getChronicleResourceName = async (
  chronicle: IChronicle,
  displayName: string
): Promise<string | null> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    let pageToken: string | undefined = undefined;
    do {
      const {
        data
      }: AxiosResponse<{
        rules?: { name?: string; displayName?: string; archived?: boolean }[];
        nextPageToken?: string;
      }> = await axiosChronicle.get(`${basePath}/rules`, {
        params: pageToken
          ? { pageSize: 1000, pageToken, view: 'CONFIG_ONLY' }
          : { pageSize: 1000, view: 'CONFIG_ONLY' }
      });
      const found = data?.rules?.find(
        (rule): boolean => rule.displayName === displayName && !rule.archived
      );

      if (found?.name) return found.name;
      pageToken = data?.nextPageToken ?? undefined;
    } while (pageToken);

    return null;
  } catch {
    return null;
  }
};

export const getChronicleRule = async (
  chronicle: IChronicle,
  resourceName: string
): Promise<string | null> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    let pageToken: string | undefined = undefined;
    do {
      const {
        data
      }: AxiosResponse<{
        rules?: { name?: string; text?: string }[];
        nextPageToken?: string;
      }> = await axiosChronicle.get(`${basePath}/rules`, {
        params: pageToken
          ? { pageSize: 1000, pageToken, view: 'CONFIG_ONLY' }
          : { pageSize: 1000, view: 'CONFIG_ONLY' }
      });
      const found = data?.rules?.find(
        (rule): boolean => rule.name === resourceName
      );

      if (found?.text) return found.text;
      pageToken = data?.nextPageToken ?? undefined;
    } while (pageToken);

    return null;
  } catch {
    return null;
  }
};

interface IChronicleRuleSummary {
  name?: string;
  displayName?: string;
  text?: string;
}

export const getChronicleRules = async (
  chronicle: IChronicle
): Promise<IChronicleRuleSummary[]> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    let pageToken: string | undefined = undefined;
    const fullRules: IChronicleRuleSummary[] = [];
    do {
      const {
        data
      }: AxiosResponse<{
        rules?: IChronicleRuleSummary[];
        nextPageToken?: string;
      }> = await axiosChronicle.get(`${basePath}/rules`, {
        params: pageToken
          ? { pageSize: 1000, pageToken, view: 'FULL' }
          : { pageSize: 1000, view: 'FULL' }
      });

      if (data?.rules) fullRules.push(...data.rules);
      pageToken = data?.nextPageToken ?? undefined;
    } while (pageToken);

    pageToken = undefined;
    const configRules: IChronicleRuleSummary[] = [];
    do {
      const {
        data
      }: AxiosResponse<{
        rules?: IChronicleRuleSummary[];
        nextPageToken?: string;
      }> = await axiosChronicle.get(`${basePath}/rules`, {
        params: pageToken
          ? { pageSize: 1000, pageToken, view: 'CONFIG_ONLY' }
          : { pageSize: 1000, view: 'CONFIG_ONLY' }
      });

      if (data?.rules) configRules.push(...data.rules);
      pageToken = data?.nextPageToken ?? undefined;
    } while (pageToken);

    return fullRules.filter((fullRule): boolean => {
      const configRule = configRules.find(
        (configRule): boolean => configRule.name === fullRule.name
      );
      return !(configRule as any)?.archived;
    });
  } catch {
    return [];
  }
};

export const getChronicleRuleStatus = async (
  chronicle: IChronicle,
  resourceName: string
): Promise<IChronicleRuleStatusAPI> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const { data } = await axiosChronicle.get(
      `/v1alpha/${resourceName}/deployment`
    );

    return {
      isSuccess: true,
      data: {
        liveStatus: data?.enabled === true,
        alerting: data?.alerting === true,
        archive: data?.archived === true
      }
    };
  } catch {
    return {
      isSuccess: false,
      data: undefined
    };
  }
};

const TEST_RULE_MAX_DETECTIONS = 1000;
const TEST_RULE_TIMEOUT_IN_MS = 600000;

const summarizeTestRuleDetection = (
  detection: Record<string, any>
): IRuleTestDetection => {
  const info: Record<string, any> = detection.detection?.[0] ?? {};
  const outcomes: IKeyValue[] = (
    (info.outcomes ?? []) as Record<string, any>[]
  ).map((outcome: Record<string, any>): IKeyValue => ({
    key: outcome.key,
    value: outcome.value
  }));
  const riskScoreValue = outcomes.find(
    (outcome: IKeyValue): boolean => outcome.key === 'risk_score'
  )?.value;
  const eventCount: number = (
    (detection.collectionElements ?? []) as Record<string, any>[]
  ).reduce(
    (total: number, element: Record<string, any>): number =>
      total + ((element.references as Record<string, any>[]) ?? []).length,
    0
  );

  return {
    id: detection.id ?? null,
    ruleName: info.ruleName ?? null,
    severity: info.severity ?? null,
    riskScore: riskScoreValue ? Number(riskScoreValue) : null,
    eventCount: eventCount,
    startTime: detection.timeWindow?.startTime ?? null,
    endTime: detection.timeWindow?.endTime ?? null,
    detectionFields: (
      (info.detectionFields ?? []) as Record<string, any>[]
    ).map((field: Record<string, any>): IKeyValue => ({
      key: field.key,
      value: field.value
    })),
    outcomes: outcomes
  };
};

const parseAvailableDataLimit = (error: unknown): Date | null => {
  const responseData: unknown = (error as any)?.response?.data;
  if (!responseData) return null;
  const match = JSON.stringify(responseData).match(
    /no data available after hour (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) \+0000 UTC/
  );
  if (!match) return null;
  const limit = new Date(`${match[1]}T${match[2]}Z`);
  return isNaN(limit.getTime()) ? null : limit;
};

const toTestRuleError = (error: unknown): IRuleTestResult => {
  if (axios.isAxiosError(error)) {
    console.error(
      `[CHRONICLE] Test Rule - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
    );
  } else {
    console.error('[CHRONICLE] Test Rule - Unexpected error -', error);
  }
  return { status: 'error', error: (error as Error).message };
};

export const testRule = async (
  chronicle: IChronicle,
  detection: string,
  startTime: Date,
  endTime: Date
): Promise<IRuleTestResult> => {
  try {
    const axiosChronicle = await createAxiosChronicle(chronicle);
    const basePath = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;

    const runTest = (
      testEndTime: Date
    ): Promise<AxiosResponse<Record<string, any>[]>> =>
      axiosChronicle.post(
        `${basePath}/legacy:legacyTestRuleStreaming`,
        {
          ruleText: detection,
          startTime: startTime.toISOString(),
          endTime: testEndTime.toISOString(),
          maxDetections: TEST_RULE_MAX_DETECTIONS
        },
        { timeout: TEST_RULE_TIMEOUT_IN_MS }
      );

    let testedEndTime: Date = endTime;
    let data: Record<string, any>[];
    try {
      ({ data } = await runTest(testedEndTime));
    } catch (error) {
      const availableDataLimit = parseAvailableDataLimit(error);
      if (!availableDataLimit) return toTestRuleError(error);
      if (availableDataLimit <= startTime) {
        return {
          status: 'error',
          error: `No data available within the selected time range. Data is only available up to ${availableDataLimit.toISOString()}.`
        };
      }
      testedEndTime = availableDataLimit;
      ({ data } = await runTest(testedEndTime));
    }

    const entries: Record<string, any>[] = Array.isArray(data) ? data : [];
    const errorEntry = entries.find(
      (entry: Record<string, any>): boolean =>
        !!entry.ruleCompilationError || !!entry.ruleError || !!entry.error
    );
    if (errorEntry) {
      console.error(
        `[CHRONICLE] Test Rule - Validation error - ${JSON.stringify(errorEntry)}`
      );
      return {
        status: 'error',
        error: JSON.stringify(
          errorEntry.ruleCompilationError ??
            errorEntry.ruleError ??
            errorEntry.error
        )
      };
    }

    return {
      status: 'success',
      endTime: testedEndTime.toISOString(),
      detections: entries
        .filter((entry: Record<string, any>): boolean => !!entry.detection)
        .map((entry: Record<string, any>): IRuleTestDetection =>
          summarizeTestRuleDetection(entry.detection as Record<string, any>)
        )
    };
  } catch (error) {
    return toTestRuleError(error);
  }
};

export const updateChronicleRuleStatus = async (
  chronicle: IChronicle,
  resourceName: string,
  ruleStatus: IChronicleRuleStatus
): Promise<IChronicleRuleStatusAPI> => {
  try {
    const fieldMap = [
      { key: 'liveStatus', apiKey: 'enabled' },
      { key: 'alerting', apiKey: 'alerting' },
      { key: 'archive', apiKey: 'archived' }
    ] as const;
    const payload = Object.fromEntries(
      fieldMap
        .filter(({ key }): boolean => ruleStatus[key] !== undefined)
        .map(({ key, apiKey }) => [apiKey, ruleStatus[key]])
    );
    const updateMask = Object.keys(payload).join(',');

    const axiosChronicle = await createAxiosChronicle(chronicle);
    const { data } = await axiosChronicle.patch(
      `/v1alpha/${resourceName}/deployment`,
      payload,
      { params: { updateMask } }
    );

    return {
      isSuccess: true,
      data: {
        liveStatus: data?.enabled === true,
        alerting: data?.alerting === true,
        archive: data?.archived === true
      }
    };
  } catch {
    return {
      isSuccess: false,
      data: undefined
    };
  }
};
