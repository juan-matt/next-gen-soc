import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IPermission } from '@/interfaces/core';
import { IPermissionAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/permission';

export default function usePermission() {
  const { onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: permissions,
    isLoading,
    isValidating
  } = useSWR<IPermission[] | null | undefined>(
    SWR_KEY,
    async (): Promise<IPermission[] | null | undefined> => {
      const session = await getSession();
      const { isSuccess, message, data }: IPermissionAPI = (
        await axiosMain.get(SWR_KEY, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IPermission[];
    }
  );

  return {
    permissions,
    isLoading,
    isValidating
  };
}
