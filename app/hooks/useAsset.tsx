import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IAsset } from '@/interfaces/core';
import { IAssetAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { useState } from 'react';
import useSWR from 'swr';

const SWR_KEY = '/api/asset';

interface UseAssetProps {
  fetchAll?: boolean;
  fetchAggregate?: boolean;
  id?: string;
}

export default function useAsset(props?: UseAssetProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const [dataSources, setDataSources] = useState<string[]>([]);
  const [vendors, setVendors] = useState<string[]>([]);
  const [products, setProducts] = useState<string[]>([]);
  const [logTypes, setLogTypes] = useState<string[]>([]);
  const [ingestionMethods, setIngestionMethods] = useState<string[]>([]);

  const {
    data: assets,
    mutate: setAssets,
    isLoading,
    isValidating
  } = useSWR<IAsset[] | null | undefined>(
    props?.fetchAggregate
      ? props?.id
        ? `${SWR_KEY}:${props.id}`
        : SWR_KEY
      : `${SWR_KEY}:AGGREGATE`,
    async (): Promise<IAsset[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.fetchAll) params.append('fetchAll', 'true');

      const session = await getSession();
      const {
        isSuccess,
        message,
        data,
        dataSources,
        vendors,
        products,
        logTypes,
        ingestionMethods
      }: IAssetAPI = (
        await axiosMain.get(
          `${SWR_KEY}${props?.id ? `/${props.id}` : ''}?${params.toString()}`,
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      setDataSources(dataSources ?? []);
      setVendors(vendors ?? []);
      setProducts(products ?? []);
      setLogTypes(logTypes ?? []);
      setIngestionMethods(ingestionMethods ?? []);

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IAsset[];
    }
  );

  const handleAdd = async (asset: IAsset) => {
    onStart('Adding asset. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IAssetAPI = (
      await axiosMain.post(SWR_KEY, asset, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdate = async (id: string, asset: IAsset) => {
    onStart('Updating asset. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IAssetAPI = (
      await axiosMain.put(`${SWR_KEY}/${id}`, asset, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleMonitored = async (id: string) => {
    onStart('Updating monitored asset status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IAssetAPI = (
      await axiosMain.put(
        `${SWR_KEY}/${id}`,
        { isMonitored: true },
        {
          headers: { Authorization: `Bearer ${session?.token}` }
        }
      )
    ).data;

    await setAssets();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleSnooze = async (id: string, isSnoozed: boolean) => {
    onStart(
      isSnoozed
        ? 'Snoozing asset alert. Please wait...'
        : 'Unsnoozing asset alert. Please wait...'
    );

    const session = await getSession();
    const { isSuccess, message }: IAssetAPI = (
      await axiosMain.put(
        `${SWR_KEY}/${id}`,
        { isSnoozed: isSnoozed },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setAssets();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleDuplicate = async (id: string) => {
    onStart('Duplicating asset. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IAssetAPI = (
      await axiosMain.post(`${SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    await setAssets();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleToggleArchive = async (id: string) => {
    onStart('Updating asset status. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IAssetAPI = (
      await axiosMain.patch(`${SWR_KEY}/${id}`, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    await setAssets();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleTestQuery = async (
    customerId: string,
    fullQuery: string,
    threshold: number
  ) => {
    onStart('Testing asset log absence. Please wait...');

    const session = await getSession();
    const { isSuccess, message, udmEventCount }: IAssetAPI = (
      await axiosMain.post(
        `${SWR_KEY}/test-query`,
        {
          customerId: customerId,
          fullQuery: fullQuery,
          threshold: threshold
        },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return udmEventCount ?? null;
  };

  return {
    assets,
    dataSources,
    vendors,
    products,
    logTypes,
    ingestionMethods,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate,
    handleToggleMonitored,
    handleToggleSnooze,
    handleDuplicate,
    handleToggleArchive,
    handleTestQuery
  };
}
