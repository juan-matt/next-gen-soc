import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IIP } from '@/interfaces/core';
import { IIPAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { validateIPs } from '@/utils/ip';
import { useState } from 'react';
import useSWR from 'swr';

const SWR_KEY = '/api/abuseipdb';

export default function useIP() {
  const { isLoading: isAction, onStart, onFinish } = useLoading();
  const { getSession } = useSession();

  const [error, setError] = useState<string | undefined>();
  const removeError = () => setError('');

  const {
    data: ips,
    mutate: setIps,
    isLoading,
    isValidating
  } = useSWR<IIP[] | null | undefined>(SWR_KEY);

  const handleSearch = async (rawIp: string) => {
    onStart('Enriching IP addresses. Please wait...');

    const parsedIps = validateIPs(rawIp);

    const session = await getSession();
    const {
      isSuccess,
      message,
      data,
      error: errorMessage
    }: IIPAPI = (
      await axiosMain.post(
        SWR_KEY,
        { ips: parsedIps },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setIps(data);
    setError(errorMessage);

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    ips,
    error,
    isLoading,
    isValidating,
    isAction,
    handleSearch,
    removeError
  };
}
