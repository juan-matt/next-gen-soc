import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ISecretKey } from '@/interfaces/core';
import { ISecretKeyAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { useState } from 'react';
import useSWR from 'swr';

const SWR_KEY = '/api/secret-key';

interface UseSecretKeyProps {
  isFetch?: boolean;
  fetchAll?: boolean;
  id?: string;
}

export default function useSecretKey(props?: UseSecretKeyProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const [uniqueTags, setUniqueTags] = useState<string[]>();

  const {
    data: secretKeys,
    mutate: setSecretKeys,
    isLoading,
    isValidating
  } = useSWR<ISecretKey[] | null | undefined>(
    props?.isFetch
      ? props.id
        ? `${SWR_KEY}:${props.id}`
        : SWR_KEY
      : `${SWR_KEY}:AGGREGATE`,
    async (): Promise<ISecretKey[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.fetchAll) params.append('fetchAll', 'true');

      const session = await getSession();
      const { isSuccess, message, data, tags }: ISecretKeyAPI = (
        await axiosMain.get(
          `${SWR_KEY}${props?.id ? `/${props.id}` : ''}?${params.toString()}`,
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      setUniqueTags(tags);
      return data as ISecretKey[];
    }
  );

  const handleAdd = async (secretKey: ISecretKey) => {
    onStart('Adding secret key. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: ISecretKeyAPI = (
      await axiosMain.post(SWR_KEY, secretKey, {
        headers: {
          Authorization: `Bearer ${session?.token}`
        }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdate = async (id: string, secretKey: ISecretKey) => {
    onStart('Updating secret key. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: ISecretKeyAPI = (
      await axiosMain.put(`${SWR_KEY}/${id}`, secretKey, {
        headers: {
          Authorization: `Bearer ${session?.token}`
        }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleArchive = async (id: string) => {
    onStart('Updating secret key status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: ISecretKeyAPI = (
      await axiosMain.patch(`${SWR_KEY}/${id}`, null, {
        headers: {
          Authorization: `Bearer ${session?.token}`
        }
      })
    ).data;

    await setSecretKeys();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    secretKeys,
    uniqueTags,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate,
    handleToggleArchive
  };
}
