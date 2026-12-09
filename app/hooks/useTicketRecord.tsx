import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ITicketRecord } from '@/interfaces/core';
import { ITicketRecordAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { useState } from 'react';
import useSWR from 'swr';

const SWR_KEY = '/api/ticket-checking';
const SYNC_SWR_KEY = '/api/ticket-checking/sync';

export default function useTicketRecord() {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();
  const [jiraUrl, setJiraUrl] = useState<string | null>(null);

  const {
    data: ticketRecords,
    mutate: setTicketRecords,
    isLoading,
    isValidating
  } = useSWR<ITicketRecord[] | null | undefined>(
    SWR_KEY,
    async (): Promise<ITicketRecord[] | null | undefined> => {
      const session = await getSession();
      const { isSuccess, message, data, jiraUrl: site }: ITicketRecordAPI = (
        await axiosMain.get(SWR_KEY, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      setJiraUrl(site ?? null);
      return data as ITicketRecord[];
    }
  );

  const handleForceSync = async (id: string) => {
    onStart('Syncing ticket record. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: ITicketRecordAPI = (
      await axiosMain.post(
        SYNC_SWR_KEY,
        { id: id },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setTicketRecords();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleForceSyncMultiple = async (ids: string[]) => {
    onStart(
      `Syncing ${ids.length} ticket record${ids.length === 1 ? '' : 's'}. Please wait...`
    );

    const session = await getSession();
    const { isSuccess, message }: ITicketRecordAPI = (
      await axiosMain.post(
        SYNC_SWR_KEY,
        { ids: ids },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setTicketRecords();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    jiraUrl,
    ticketRecords,
    isLoading,
    isValidating,
    isAction,
    handleForceSync,
    handleForceSyncMultiple
  };
}
