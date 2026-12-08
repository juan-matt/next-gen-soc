'use client';

import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IAuditLog } from '@/interfaces/core';
import { IAuditLogAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/audit-log';

interface UseAuditLogProps {
  params: { userEmail: string; method: string; path: string };
  isFetch: boolean;
}

export default function useAuditLog(props: UseAuditLogProps) {
  const { onError } = useLoading();
  const { getSession } = useSession();

  const params = new URLSearchParams(
    Object.entries({
      userEmail: props.params.userEmail ?? '',
      method: props.params.method ?? '',
      path: props.params.path ?? ''
    }).filter(([, value]) => value !== '')
  ).toString();

  const {
    data: auditLogs,
    isLoading,
    isValidating
  } = useSWR<IAuditLog[] | undefined>(
    props.isFetch ? `${SWR_KEY}:${params}` : null,
    async (): Promise<IAuditLog[]> => {
      const session = await getSession();

      const { isSuccess, message, data }: IAuditLogAPI = (
        await axiosMain.get(`${SWR_KEY}?${params}`, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return [];
      }
      return data as IAuditLog[];
    }
  );

  return { auditLogs, isLoading, isValidating };
}
