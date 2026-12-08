import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IUseCaseCategory } from '@/interfaces/core';
import { IUseCaseCategoryAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/use-case/category';

interface UseUseCaseCategoryProps {
  isFetch?: boolean;
  fetchAll?: boolean;
  id?: string;
}

export default function useUseCaseCategory(props?: UseUseCaseCategoryProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: useCaseCategories,
    mutate: setUseCaseCategories,
    isLoading,
    isValidating
  } = useSWR<IUseCaseCategory[] | null | undefined>(
    props?.isFetch ? (props.id ? `${SWR_KEY}:${props.id}` : SWR_KEY) : null,
    async (): Promise<IUseCaseCategory[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.fetchAll) params.append('fetchAll', 'true');

      const session = await getSession();
      const { isSuccess, message, data }: IUseCaseCategoryAPI = (
        await axiosMain.get(
          `${SWR_KEY}${props?.id ? `/${props.id}` : ''}?${params.toString()}`,
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IUseCaseCategory[];
    }
  );

  const handleAdd = async (useCaseCategory: IUseCaseCategory) => {
    onStart('Adding use case category. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseCategoryAPI = (
      await axiosMain.post(SWR_KEY, useCaseCategory, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdate = async (
    id: string,
    useCaseCategory: IUseCaseCategory
  ) => {
    onStart('Updating use case category. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseCategoryAPI = (
      await axiosMain.put(`${SWR_KEY}/${id}`, useCaseCategory, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleArchive = async (id: string) => {
    onStart('Updating use case category status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUseCaseCategoryAPI = (
      await axiosMain.patch(`${SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    await setUseCaseCategories();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    useCaseCategories,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate,
    handleToggleArchive
  };
}
