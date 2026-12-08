import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

export interface IAiProvider {
  id: string;
  name: string;
  provider: string;
  baseUrl: string | null;
  model: string;
  apiKeyHint: string | null;
  isDefault: boolean;
  isActive: boolean;
  lastTestedAt: string | null;
  lastTestSuccess: boolean | null;
  lastTestMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IMcpConnector {
  id: string;
  name: string;
  description: string | null;
  url: string;
  transport: string;
  authType: string;
  authHeaderName: string | null;
  authTokenHint: string | null;
  isActive: boolean;
  lastTestedAt: string | null;
  lastTestSuccess: boolean | null;
  lastTestMessage: string | null;
  toolCount: number | null;
  tools: string[];
  createdAt: string;
  updatedAt: string;
}

interface IApiResponse<T> {
  isSuccess: boolean;
  message: string;
  data?: T;
}

// Shared list + create/update/delete/test logic for one admin resource.
function useAiResource<T>(key: string) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const authHeader = async () => {
    const session = await getSession();
    return { Authorization: `Bearer ${session?.token}` };
  };

  const { data, mutate, isLoading, isValidating } = useSWR<T[] | null>(
    key,
    async (): Promise<T[] | null> => {
      const response: IApiResponse<T[]> = (
        await axiosMain.get(key, { headers: await authHeader() })
      ).data;
      if (!response.isSuccess) {
        onError(response.message ?? ETemplateError.err400, false);
        return null;
      }
      return response.data ?? [];
    }
  );

  const run = async <R,>(
    startMessage: string,
    request: () => Promise<{ data: IApiResponse<R> }>
  ): Promise<IApiResponse<R>> => {
    onStart(startMessage);
    try {
      const response = (await request()).data;
      await mutate();
      onFinish(response.message ?? ETemplateError.err400, response.isSuccess);
      return response;
    } catch {
      onFinish(ETemplateError.err500other, false);
      return { isSuccess: false, message: ETemplateError.err500other };
    }
  };

  const handleCreate = async (payload: Record<string, unknown>) =>
    (
      await run('Saving. Please wait...', async () =>
        axiosMain.post(key, payload, { headers: await authHeader() })
      )
    ).isSuccess;

  const handleUpdate = async (id: string, payload: Record<string, unknown>) =>
    (
      await run('Saving. Please wait...', async () =>
        axiosMain.put(`${key}/${id}`, payload, { headers: await authHeader() })
      )
    ).isSuccess;

  const handleDelete = async (id: string) =>
    (
      await run('Deleting. Please wait...', async () =>
        axiosMain.delete(`${key}/${id}`, { headers: await authHeader() })
      )
    ).isSuccess;

  const handleTest = async (id: string) =>
    run<{ models?: string[]; tools?: string[] }>(
      'Testing connection. Please wait...',
      async () =>
        axiosMain.post(`${key}/test/${id}`, {}, { headers: await authHeader() })
    );

  return {
    items: data ?? [],
    isLoading,
    isValidating,
    isAction,
    handleCreate,
    handleUpdate,
    handleDelete,
    handleTest
  };
}

export const useAiProvider = () => useAiResource<IAiProvider>('/api/ai-provider');
export const useMcpConnector = () =>
  useAiResource<IMcpConnector>('/api/mcp-connector');
