import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IMenu } from '@/interfaces/core';
import { IMenuAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/menu';

interface UseMenuProps {
  isFetch?: boolean;
  fetchAll?: boolean;
  id?: string;
}

export default function useMenu(props?: UseMenuProps) {
  const { onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: menus,
    isLoading,
    isValidating
  } = useSWR<IMenu[] | undefined>(
    props?.isFetch ? (props.id ? `${SWR_KEY}:${props.id}` : SWR_KEY) : null,
    async (): Promise<IMenu[]> => {
      const session = await getSession();
      const params = new URLSearchParams();
      if (props?.fetchAll) params.append('fetchAll', 'true');

      const { isSuccess, message, data }: IMenuAPI = (
        await axiosMain.get(
          `${SWR_KEY}${props?.id ? `/${props.id}` : ''}?${params.toString()}`,
          {
            headers: { Authorization: `Bearer ${session?.token}` }
          }
        )
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return [];
      }

      return data as IMenu[];
    }
  );

  return { menus, isLoading, isValidating };
}
