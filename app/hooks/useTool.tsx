import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ITool } from '@/interfaces/core';
import { IToolAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/tool';

interface UseToolProps {
  isFetch?: boolean;
  fetchAll?: boolean;
  id?: string;
}

export default function useTool(props?: UseToolProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: tools,
    mutate: setTools,
    isLoading,
    isValidating
  } = useSWR<ITool[] | null | undefined>(
    props?.isFetch ? (props.id ? `${SWR_KEY}:${props.id}` : SWR_KEY) : null,
    async (): Promise<ITool[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.fetchAll) params.append('fetchAll', 'true');

      const session = await getSession();
      const { isSuccess, message, data }: IToolAPI = (
        await axiosMain.get(
          `${SWR_KEY}${props?.id ? `/${props.id}` : ''}?${params.toString()}`,
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as ITool[];
    }
  );

  const handleAdd = async (tool: ITool) => {
    onStart('Adding tool. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IToolAPI = (
      await axiosMain.post(SWR_KEY, tool, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdate = async (id: string, tool: ITool) => {
    onStart('Updating tool. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IToolAPI = (
      await axiosMain.put(`${SWR_KEY}/${id}`, tool, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleArchive = async (id: string) => {
    onStart('Updating tool status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IToolAPI = (
      await axiosMain.patch(`${SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    await setTools();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    tools,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate,
    handleToggleArchive
  };
}
