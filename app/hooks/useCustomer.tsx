import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { ICustomer } from '@/interfaces/core';
import { ICustomerAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/customer';

interface UseCustomerProps {
  isFetch?: boolean;
  fetchAll?: boolean;
  id?: string;
}

export default function useCustomer(props?: UseCustomerProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: customers,
    mutate: setCustomers,
    isLoading,
    isValidating
  } = useSWR<ICustomer[] | null | undefined>(
    props?.isFetch ? (props.id ? `${SWR_KEY}:${props.id}` : SWR_KEY) : null,
    async (): Promise<ICustomer[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.fetchAll) params.append('fetchAll', 'true');

      const session = await getSession();
      const { isSuccess, message, data }: ICustomerAPI = (
        await axiosMain.get(
          `${SWR_KEY}${props?.id ? `/${props.id}` : ''}?${params.toString()}`,
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as ICustomer[];
    }
  );

  const handleAdd = async (customer: ICustomer) => {
    onStart('Adding customer. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: ICustomerAPI = (
      await axiosMain.post(SWR_KEY, customer, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdate = async (id: string, customer: ICustomer) => {
    onStart('Updating customer. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: ICustomerAPI = (
      await axiosMain.put(`${SWR_KEY}/${id}`, customer, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggle = async (id: string, field?: string) => {
    onStart('Updating customer status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: ICustomerAPI = (
      await axiosMain.patch(`${SWR_KEY}/${id}?field=${field}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    await setCustomers();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    customers,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate,
    handleToggle
  };
}
