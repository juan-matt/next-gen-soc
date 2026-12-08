import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ICuratedCoverageAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { useState } from 'react';

const SWR_KEY = '/api/use-case/coverage/curated';

export type CuratedFilter = 'all' | 'alerting' | 'live';

export interface ICuratedBuckets {
  all: Record<string, number>;
  alerting: Record<string, number>;
  live: Record<string, number>;
}

const EMPTY_BUCKETS: ICuratedBuckets = { all: {}, alerting: {}, live: {} };

export default function useCuratedCoverage() {
  const { getSession } = useSession();
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const [curatedBuckets, setCuratedBuckets] =
    useState<ICuratedBuckets>(EMPTY_BUCKETS);

  const handleFetchCurated = async (customerId: string): Promise<void> => {
    onStart('Fetching curated detection. Please wait...');

    try {
      const session = await getSession();
      const params = new URLSearchParams();
      params.append('customerId', customerId);

      const { isSuccess, message, data }: ICuratedCoverageAPI = (
        await axiosMain.get(`${SWR_KEY}?${params.toString()}`, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess || !data) {
        setCuratedBuckets(EMPTY_BUCKETS);
        onError(message ?? ETemplateError.err400, false);
        return;
      }

      setCuratedBuckets({
        all: data.all,
        alerting: data.alerting,
        live: data.live
      });
      onFinish(message ?? ETemplateError.err400);
    } catch (error) {
      setCuratedBuckets(EMPTY_BUCKETS);
      onError(
        error instanceof Error ? error.message : ETemplateError.err400,
        false
      );
    }
  };

  const handleClearCurated = (): void => {
    setCuratedBuckets(EMPTY_BUCKETS);
  };

  return {
    curatedBuckets,
    isAction,
    handleFetchCurated,
    handleClearCurated
  };
}
