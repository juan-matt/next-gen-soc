import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import {
  IChronicleRuleStatus,
  IDetailRule,
  IRule,
  IRuleBacktest,
  IUseCase
} from '@/interfaces/core';
import {
  IDetailRuleAPI,
  IDetailRuleJiraBacktestAPI,
  IDetailRuleJiraValidateAPI,
  IDetailRuleTestAPI,
  ISyncGitHubAPI,
  IUseCaseAPI
} from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { useState } from 'react';
import useSWR from 'swr';

const SWR_KEY = '/api/use-case';
const RULE_SWR_KEY = '/api/rule';
const DETAIL_RULE_SWR_KEY = '/api/detail-rule';
const DETAIL_RULE_REVERT_SWR_KEY = '/api/detail-rule/revert';
const DETAIL_RULE_DEPLOY_RULE_SWR_KEY = '/api/detail-rule/deploy-rule';
const DETAIL_RULE_VERIFY_RULE_SWR_KEY = '/api/detail-rule/verify-rule';
const DETAIL_RULE_TEST_RULE_SWR_KEY = '/api/detail-rule/test-rule';
const DETAIL_RULE_JIRA_BACKTEST_SWR_KEY = '/api/detail-rule/jira-backtest';
const DETAIL_RULE_JIRA_VALIDATE_SWR_KEY =
  '/api/detail-rule/jira-backtest/validate';
const DETAIL_RULE_CHRONICLE_SWR_KEY = '/api/detail-rule/chronicle';
const DETAIL_RULE_CHRONICLE_REFRESH_SWR_KEY =
  '/api/detail-rule/chronicle/refresh';
const DETAIL_RULE_CHRONICLE_LINK_SWR_KEY = '/api/detail-rule/chronicle/link';
const DETAIL_RULE_CHRONICLE_FETCH_TEXT_SWR_KEY =
  '/api/detail-rule/chronicle/fetch-text';
const SYNC_GITHUB_SWR_KEY = '/api/use-case/sync/github';
const SYNC_CHRONICLE_SWR_KEY = '/api/use-case/sync/chronicle';

interface UseUseCaseProps {
  fetchAll?: boolean;
  fetchAggregate?: boolean;
  id?: string;
}

export default function useUseCase(props?: UseUseCaseProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();
  const [classifications, setClassifications] = useState<string[]>([]);

  const {
    data: useCases,
    mutate: setUseCases,
    isLoading,
    isValidating
  } = useSWR<IUseCase[] | null | undefined>(
    props?.fetchAggregate
      ? props?.id
        ? `${SWR_KEY}:${props.id}`
        : SWR_KEY
      : `${SWR_KEY}:AGGREGATE`,
    async (): Promise<IUseCase[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.fetchAll) params.append('fetchAll', 'true');

      const session = await getSession();
      const { isSuccess, message, data, classifications }: IUseCaseAPI = (
        await axiosMain.get(
          `${SWR_KEY}${props?.id ? `/${props.id}` : ''}?${params.toString()}`,
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      setClassifications(classifications ?? []);

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IUseCase[];
    }
  );

  const handleAdd = async (useCase: IUseCase) => {
    onStart('Adding use case. Please wait...');

    const session = await getSession();
    const { isSuccess, message, data }: IUseCaseAPI = (
      await axiosMain.post(SWR_KEY, useCase, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);

    if (!isSuccess || !data) return null;
    const addedUseCase = data[0];
    return addedUseCase?.id ? addedUseCase : null;
  };

  const handleUpdate = async (id: string, useCase: IUseCase) => {
    onStart('Updating use case. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseAPI = (
      await axiosMain.put(`${SWR_KEY}/${id}`, useCase, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleArchive = async (id: string) => {
    onStart('Updating use case status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseAPI = (
      await axiosMain.patch(`${SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleAddRule = async (rule: IRule) => {
    onStart('Adding use case default rule. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseAPI = (
      await axiosMain.post(RULE_SWR_KEY, rule, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdateRule = async (id: string, rule: IRule) => {
    onStart('Updating use case default rule. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseAPI = (
      await axiosMain.put(`${RULE_SWR_KEY}/${id}`, rule, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleArchiveRule = async (id: string) => {
    onStart('Updating use case default rule status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseAPI = (
      await axiosMain.patch(`${RULE_SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleAddDetailRule = async (detailRule: IDetailRule) => {
    onStart('Adding the use case customer rule to the library. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IDetailRuleAPI = (
      await axiosMain.post(DETAIL_RULE_SWR_KEY, detailRule, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdateDetailRule = async (
    id: string,
    detailRule: IDetailRule
  ) => {
    onStart('Updating use case customer rule. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseAPI = (
      await axiosMain.put(`${DETAIL_RULE_SWR_KEY}/${id}`, detailRule, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleArchiveDetailRule = async (id: string) => {
    onStart('Updating use case customer rule status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseAPI = (
      await axiosMain.patch(`${DETAIL_RULE_SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleRevertDetailRule = async (id: string) => {
    onStart('Reverting use case customer rule. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IDetailRuleAPI = (
      await axiosMain.put(`${DETAIL_RULE_REVERT_SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleDeployDetailRule = async (id: string) => {
    onStart('Deploying use case customer rule. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IDetailRuleAPI = (
      await axiosMain.put(`${DETAIL_RULE_DEPLOY_RULE_SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleVerifyDetailRule = async (detailRule: IDetailRule) => {
    const session = await getSession();
    const { isSuccess, message, isValid, diagnostics }: IDetailRuleAPI = (
      await axiosMain.post(
        DETAIL_RULE_VERIFY_RULE_SWR_KEY,
        {
          customerId: detailRule.customerId,
          detection: detailRule.detection
        },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    if (!isSuccess) {
      onError(message ?? ETemplateError.err400, false);
      return { isValid: false, diagnostics: [], message: message ?? '' };
    }

    return {
      isValid: isValid ?? false,
      message: message ?? '',
      diagnostics: diagnostics ?? []
    };
  };

  const handleTestDetailRule = async (
    customerId: string,
    detection: string,
    startTime: Date,
    endTime: Date
  ) => {
    const session = await getSession();
    const {
      isSuccess,
      message,
      detections,
      endTime: testedEndTime
    }: IDetailRuleTestAPI = (
      await axiosMain.post(
        DETAIL_RULE_TEST_RULE_SWR_KEY,
        {
          customerId: customerId,
          detection: detection,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString()
        },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    if (!isSuccess) {
      onError(message ?? ETemplateError.err400, false);
      return { isSuccess: false, message: message ?? '', detections: [] };
    }

    return {
      isSuccess: true,
      message: message ?? '',
      detections: detections ?? [],
      endTime: testedEndTime
    };
  };

  const handleValidateJiraTicket = async (
    jiraTicketKey: string,
    customerCode: string
  ): Promise<'match' | 'mismatch' | 'not_found' | 'bypass'> => {
    try {
      const session = await getSession();
      const { data }: { data: IDetailRuleJiraValidateAPI } =
        await axiosMain.post(
          DETAIL_RULE_JIRA_VALIDATE_SWR_KEY,
          { jiraTicketKey, customerCode },
          { headers: { Authorization: `Bearer ${session?.token}` } }
        );
      return data.data?.status ?? 'match';
    } catch {
      return 'match';
    }
  };

  const handleJiraBacktestDetailRule = async (
    jiraTicketKey: string,
    customerCode: string,
    backtest: IRuleBacktest
  ) => {
    onStart(`Updating Jira ticket '${jiraTicketKey}'. Please wait...`);

    const session = await getSession();
    const { isSuccess, message }: IDetailRuleJiraBacktestAPI = (
      await axiosMain.post(
        DETAIL_RULE_JIRA_BACKTEST_SWR_KEY,
        {
          jiraTicketKey: jiraTicketKey,
          customerCode: customerCode,
          detection: backtest.detection,
          timeRange: backtest.timeRange,
          proposed: backtest.proposed,
          existing: backtest.existing ?? null
        },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdateDetailRuleChronicle = async (
    id: string,
    ruleStatus: IChronicleRuleStatus
  ) => {
    onStart(
      'Updating use case customer rule status to Google SecOps. Please wait...'
    );

    const session = await getSession();
    const { isSuccess, message }: IDetailRuleAPI = (
      await axiosMain.put(
        `${DETAIL_RULE_CHRONICLE_SWR_KEY}/${id}`,
        ruleStatus,
        {
          headers: { Authorization: `Bearer ${session?.token}` }
        }
      )
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleRefreshDetailRuleChronicle = async (id: string) => {
    onStart(
      'Refreshing use case customer rule status from Google SecOps. Please wait...'
    );

    const session = await getSession();
    const { isSuccess, message }: IDetailRuleAPI = (
      await axiosMain.put(
        `${DETAIL_RULE_CHRONICLE_REFRESH_SWR_KEY}/${id}`,
        null,
        {
          headers: { Authorization: `Bearer ${session?.token}` }
        }
      )
    ).data;

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleLinkDetailRuleChronicle = async (id: string) => {
    onStart('Linking use case customer rule to Google SecOps. Please wait...');

    const session = await getSession();
    const linkResponse: IDetailRuleAPI = (
      await axiosMain.put(`${DETAIL_RULE_CHRONICLE_LINK_SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;
    let { isSuccess, message } = linkResponse;
    const { chronicleResourceName } = linkResponse;

    if (chronicleResourceName) {
      const {
        isSuccess: isSuccessRefresh,
        message: messageRefresh
      }: IDetailRuleAPI = (
        await axiosMain.put(
          `${DETAIL_RULE_CHRONICLE_REFRESH_SWR_KEY}/${id}`,
          null,
          {
            headers: { Authorization: `Bearer ${session?.token}` }
          }
        )
      ).data;
      isSuccess = isSuccess && isSuccessRefresh;
      message = [message, messageRefresh].join(' ');
    }

    if (isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleFetchTextDetailRuleChronicle = async (
    id: string,
    resourceName: string
  ) => {
    onStart(
      'Fetching use case customer rule text in Google SecOps. Please wait...'
    );

    const session = await getSession();
    const { isSuccess, message, ruleText }: IDetailRuleAPI = (
      await axiosMain.put(
        `${DETAIL_RULE_CHRONICLE_FETCH_TEXT_SWR_KEY}/${id}`,
        {
          resourceName: resourceName
        },
        {
          headers: { Authorization: `Bearer ${session?.token}` }
        }
      )
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return ruleText ?? '';
  };

  const handleSyncDetailRuleChronicle = async (
    customerId?: string,
    overrideIds?: string[]
  ) => {
    const isDryRun = !overrideIds;
    onStart(
      isDryRun
        ? 'Fetching rules from Google SecOps. Please wait...'
        : 'Syncing rules from Google SecOps. Please wait...'
    );

    const session = await getSession();
    const { isSuccess, message, chronicleSyncItems }: IUseCaseAPI = (
      await axiosMain.post(
        SYNC_CHRONICLE_SWR_KEY,
        {
          customerId: customerId || undefined,
          dryRun: isDryRun,
          overrideIds: overrideIds
        },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    if (!isDryRun && isSuccess) await setUseCases();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return { isSuccess, items: chronicleSyncItems ?? [] };
  };

  const handleSyncDetailRuleGitHub = async (
    useCaseIds: string[],
    overrides?: string[],
    resolveAll?: boolean,
    filePaths?: string[]
  ) => {
    onStart('Syncing use case to GitHub. Please wait...');

    const session = await getSession();
    const { isSuccess, message, data }: ISyncGitHubAPI = (
      await axiosMain.post(
        SYNC_GITHUB_SWR_KEY,
        {
          useCaseIds: useCaseIds,
          overrides: overrides,
          resolveAll: resolveAll,
          filePaths: filePaths
        },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return { isSuccess, conflicts: data?.conflicts ?? [] };
  };

  return {
    useCases,
    classifications,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate,
    handleToggleArchive,
    handleAddRule,
    handleUpdateRule,
    handleToggleArchiveRule,
    handleAddDetailRule,
    handleUpdateDetailRule,
    handleToggleArchiveDetailRule,
    handleRevertDetailRule,
    handleDeployDetailRule,
    handleVerifyDetailRule,
    handleTestDetailRule,
    handleValidateJiraTicket,
    handleJiraBacktestDetailRule,
    handleUpdateDetailRuleChronicle,
    handleRefreshDetailRuleChronicle,
    handleLinkDetailRuleChronicle,
    handleFetchTextDetailRuleChronicle,
    handleSyncDetailRuleChronicle,
    handleSyncDetailRuleGitHub
  };
}
