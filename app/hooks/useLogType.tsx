import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IDataSource } from '@/interfaces/core';
import {
  IDataQualitySyncAPI,
  ILogTypeAPI,
  ILogTypeMappingAPI,
  ILogTypeTechniqueAPI,
  ILogTypeUnmappedAPI
} from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/log-type';
const UNMAPPED_SWR_KEY = '/api/log-type/unmapped';
const TECHNIQUE_SWR_KEY = '/api/log-type/technique';
const SYNC_DQ_SWR_KEY = '/api/log-type/sync/data-quality';

export default function useLogType() {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: dataSources,
    mutate: setDataSources,
    isLoading,
    isValidating
  } = useSWR<IDataSource[] | undefined>(
    SWR_KEY,
    async (): Promise<IDataSource[] | undefined> => {
      try {
        const session = await getSession();
        const { isSuccess, message, data }: ILogTypeAPI = (
          await axiosMain.get(SWR_KEY, {
            headers: { Authorization: `Bearer ${session?.token}` }
          })
        ).data;

        if (!isSuccess) {
          onError(message ?? ETemplateError.err400, false);
          return [];
        }
        return data?.dataSources as IDataSource[];
      } catch {
        onError(ETemplateError.err500other, false);
        return [];
      }
    },
    { revalidateOnMount: true, revalidateOnFocus: true }
  );

  const {
    data: unmappedLogTypes,
    mutate: setUnmappedLogTypes,
    isLoading: isLoadingUnmapped,
    isValidating: isValidatingUnmapped
  } = useSWR<string[] | undefined>(
    UNMAPPED_SWR_KEY,
    async (): Promise<string[] | undefined> => {
      try {
        const session = await getSession();
        const { isSuccess, message, data }: ILogTypeUnmappedAPI = (
          await axiosMain.get(UNMAPPED_SWR_KEY, {
            headers: { Authorization: `Bearer ${session?.token}` }
          })
        ).data;

        if (!isSuccess) {
          onError(message ?? ETemplateError.err400, false);
          return [];
        }
        return data?.unmappedLogTypes as string[];
      } catch {
        onError(ETemplateError.err500other, false);
        return [];
      }
    },
    { revalidateOnMount: true, revalidateOnFocus: true }
  );

  const handleAddMapping = async (dataSourceIds: string[], logType: string) => {
    onStart(
      `Adding log type mapping${dataSourceIds.length === 1 ? '' : 's'}. Please wait...`
    );
    try {
      const session = await getSession();
      const { isSuccess, message }: ILogTypeMappingAPI = (
        await axiosMain.post(
          SWR_KEY,
          { dataSourceIds, logType },
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      if (isSuccess) {
        await setDataSources();
        await setUnmappedLogTypes();
      }
      onFinish(message ?? ETemplateError.err400, isSuccess);
      return isSuccess;
    } catch {
      onFinish(ETemplateError.err500other, false);
      return false;
    }
  };

  const handleUpdateMapping = async (
    logType: string,
    dataSourceIds: string[]
  ) => {
    onStart(
      `Updating log type mapping${dataSourceIds.length === 1 ? '' : 's'}. Please wait...`
    );
    try {
      const session = await getSession();
      const { isSuccess, message }: ILogTypeMappingAPI = (
        await axiosMain.put(
          SWR_KEY,
          { logType, dataSourceIds },
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      if (isSuccess) {
        await setDataSources();
        await setUnmappedLogTypes();
      }
      onFinish(message ?? ETemplateError.err400, isSuccess);
      return isSuccess;
    } catch {
      onFinish(ETemplateError.err500other, false);
      return false;
    }
  };

  const handleToggleArchive = async (id: string) => {
    onStart('Updating log type mapping. Please wait...');
    const session = await getSession();
    const { isSuccess, message }: ILogTypeMappingAPI = (
      await axiosMain.patch(
        `${SWR_KEY}/${id}`,
        {},
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    if (isSuccess) {
      await setDataSources();
      await setUnmappedLogTypes();
    }
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdateTechnique = async (
    dataSourceId: string,
    techniqueIds: string[]
  ) => {
    onStart('Updating technique mapping. Please wait...');
    const session = await getSession();
    const { isSuccess, message }: ILogTypeTechniqueAPI = (
      await axiosMain.put(
        TECHNIQUE_SWR_KEY,
        { dataSourceId, techniqueIds },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    if (isSuccess) await setDataSources();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleSyncDataQuality = async () => {
    onStart(
      'Syncing data quality sources from the latest MITRE ATT&CK. Please wait...'
    );
    const session = await getSession();
    const { isSuccess, message, data }: IDataQualitySyncAPI = (
      await axiosMain.get(SYNC_DQ_SWR_KEY, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) {
      await setDataSources();
      await setUnmappedLogTypes();
    }
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return { isSuccess, message: message ?? '', data: data ?? undefined };
  };

  return {
    dataSources,
    unmappedLogTypes,
    isLoading,
    isValidating,
    isLoadingUnmapped,
    isValidatingUnmapped,
    isAction,
    setDataSources,
    setUnmappedLogTypes,
    handleAddMapping,
    handleUpdateMapping,
    handleToggleArchive,
    handleUpdateTechnique,
    handleSyncDataQuality
  };
}
