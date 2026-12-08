import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ITechniqueDataQuality } from '@/interfaces/core';
import { ITechniqueDataQualityAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { useState } from 'react';

const SWR_KEY = '/api/use-case/data-quality';

export default function useDataQuality() {
  const { getSession } = useSession();
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const [dqTechniques, setDQTechniques] = useState<ITechniqueDataQuality[]>([]);
  const [dqLogTypes, setDQLogTypes] = useState<string[]>([]);

  const handleFetchDataQuality = async (
    customerId: string,
    logType?: string
  ) => {
    onStart('Fetching data quality. Please wait...');

    const session = await getSession();
    const params = new URLSearchParams();
    params.append('customerId', customerId);
    if (logType) params.append('logType', logType);

    const { isSuccess, message, data }: ITechniqueDataQualityAPI = (
      await axiosMain.get(`${SWR_KEY}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (!isSuccess || !data) {
      onError(message ?? ETemplateError.err400, false);
      return;
    }

    setDQTechniques(data.techniques);
    setDQLogTypes(data.logTypes ?? []);
    onFinish(message ?? ETemplateError.err400);
  };

  const handleClearDataQuality = () => {
    onStart('Clearing data quality coverage. Please wait...');
    setDQTechniques([]);
    setDQLogTypes([]);
    onFinish('Data quality coverage has been cleared.');
  };

  return {
    dqTechniques,
    dqLogTypes,
    isAction,
    handleFetchDataQuality,
    handleClearDataQuality
  };
}
