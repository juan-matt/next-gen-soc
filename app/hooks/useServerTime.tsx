import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IServerTimeAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { convertUTC2JKT } from '@/utils/datetime';
import useSWR from 'swr';

const SWR_KEY = '/api/server-time';

export default function useServerTime() {
  const { onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: serverTime,
    isLoading,
    isValidating
  } = useSWR<Date | undefined>(SWR_KEY, async (): Promise<Date | undefined> => {
    const session = await getSession();
    const { isSuccess, message, data }: IServerTimeAPI = (
      await axiosMain.get(SWR_KEY, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (!isSuccess) {
      onError(message ?? ETemplateError.err400, false);
      return undefined;
    }

    return convertUTC2JKT(data as Date);
  });

  return {
    serverTime,
    isLoading: isLoading || !serverTime,
    isValidating
  };
}
