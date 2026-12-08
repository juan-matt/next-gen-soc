import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IAgentVersion } from '@/interfaces/mdr';
import { IAgentVersionAPI } from '@/interfaces/mdr/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/mdr/agent-version';

export default function useMDRAgentVersion() {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: agentVersions,
    mutate: setAgentVersions,
    isLoading,
    isValidating
  } = useSWR<IAgentVersion[] | null | undefined>(
    SWR_KEY,
    async (): Promise<IAgentVersion[] | null | undefined> => {
      const session = await getSession();
      const { isSuccess, message, data }: IAgentVersionAPI = (
        await axiosMain.get(SWR_KEY, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IAgentVersion[];
    }
  );

  const handleSave = async (newAgentVersions: IAgentVersion[]) => {
    onStart('Saving agent version. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IAgentVersionAPI = (
      await axiosMain.post(
        SWR_KEY,
        { newAgentVersions: newAgentVersions },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setAgentVersions();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    agentVersions,
    isLoading,
    isValidating,
    isAction,
    handleSave
  };
}
