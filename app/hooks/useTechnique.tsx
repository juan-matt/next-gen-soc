import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ITechnique } from '@/interfaces/core';
import { ITechniqueAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/mitre-attack/techniques';

export default function useTechnique() {
  const { onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: techniques,
    isLoading,
    isValidating
  } = useSWR<ITechnique[] | undefined>(
    SWR_KEY,
    async (): Promise<ITechnique[] | undefined> => {
      const session = await getSession();
      const { isSuccess, message, data }: ITechniqueAPI = (
        await axiosMain.get(SWR_KEY, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return undefined;
      }

      return data as ITechnique[];
    }
  );

  return { techniques, isLoading, isValidating };
}
