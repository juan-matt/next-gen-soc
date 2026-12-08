import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ITactic } from '@/interfaces/core';
import { IMITREATTACKSyncAPI, ITacticAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const GET_SWR_KEY = '/api/mitre-attack/tactics';
const SYNC_SWR_KEY = '/api/mitre-attack/sync';

interface UseTacticProps {
  withTechniques?: boolean;
  withSubTechniques?: boolean;
}

export default function useTactic(props?: UseTacticProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: tactics,
    mutate: setTactics,
    isLoading,
    isValidating
  } = useSWR<ITactic[] | undefined>(
    GET_SWR_KEY,
    async (): Promise<ITactic[] | undefined> => {
      const params = new URLSearchParams();
      if (props?.withTechniques) params.append('wTechniques', 'true');
      if (props?.withSubTechniques) params.append('wSubTechniques', 'true');

      const session = await getSession();
      const { isSuccess, message, data }: ITacticAPI = (
        await axiosMain.get(`${GET_SWR_KEY}?${params.toString()}`, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return [];
      }

      return data as ITactic[];
    }
  );

  const handleSync = async (isFetch: boolean = true) => {
    onStart(
      'Syncing MITRE ATT&CK tactics and techniques to the latest version. Please wait...'
    );

    const params = new URLSearchParams();
    if (isFetch) params.append('fetch', 'true');

    const session = await getSession();
    const { isSuccess, message, data }: IMITREATTACKSyncAPI = (
      await axiosMain.get(`${SYNC_SWR_KEY}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) await setTactics();
    onFinish(message ?? ETemplateError.err400, isSuccess);

    return { isSuccess, logs: data ?? [] };
  };

  return {
    tactics,
    isLoading,
    isValidating,
    isAction,
    handleSync
  };
}
