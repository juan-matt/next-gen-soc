import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { axiosMain } from '@/utils/axios/client';
import { useState } from 'react';
import useSWR from 'swr';

const SWR_KEY = '/api/news';

export interface INewsItem {
  id: string;
  sourceId: string;
  source: string;
  title: string;
  link: string;
  summary: string;
  author: string | null;
  image: string | null;
  categories: string[];
  publishedAt: string | null;
}

export interface INewsSourceStatus {
  id: string;
  name: string;
  isSuccess: boolean;
  count: number;
  error?: string;
}

interface INewsResult {
  items: INewsItem[];
  sources: INewsSourceStatus[];
  fetchedAt: string | null;
}

export default function useNews() {
  const { onError } = useLoading();
  const { getSession } = useSession();
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const fetchNews = async (refresh: boolean): Promise<INewsResult | null> => {
    const session = await getSession();
    const { isSuccess, message, data, sources, fetchedAt } = (
      await axiosMain.get(SWR_KEY, {
        params: refresh ? { refresh: '1' } : undefined,
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (!isSuccess) {
      onError(message ?? ETemplateError.err400, false);
      return null;
    }
    return {
      items: data ?? [],
      sources: sources ?? [],
      fetchedAt: fetchedAt ?? null
    };
  };

  const { data, mutate, isLoading, isValidating } = useSWR<INewsResult | null>(
    SWR_KEY,
    () => fetchNews(false),
    { revalidateOnFocus: false, refreshInterval: 15 * 60 * 1000 }
  );

  const handleRefresh = async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await mutate(await fetchNews(true), { revalidate: false });
    } finally {
      setIsRefreshing(false);
    }
  };

  return {
    news: data?.items ?? [],
    sources: data?.sources ?? [],
    fetchedAt: data?.fetchedAt ?? null,
    isLoading,
    isValidating: isValidating || isRefreshing,
    handleRefresh
  };
}
