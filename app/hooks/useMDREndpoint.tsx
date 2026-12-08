import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IEndpoint, IVersion } from '@/interfaces/mdr';
import {
  IEndpointAPI,
  IEndpointPurgeAPI,
  IEndpointSyncAPI,
  IEndpointUploadAPI,
  IVersionAPI
} from '@/interfaces/mdr/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY_VERSION = '/api/mdr/endpoint/version';
const GET_SWR_KEY_ENDPOINT = '/api/mdr/endpoint';
const SYNC_SWR_KEY_ENDPOINT = '/api/mdr/endpoint/sync';
const PURGE_SWR_KEY_ENDPOINT = '/api/mdr/endpoint/purge';
const DOWNLOAD_SWR_KEY_ENDPOINT = '/api/mdr/endpoint/download';
const UPLOAD_SWR_KEY_ENDPOINT = '/api/mdr/endpoint/upload';

interface UseMDREndpointProps {
  mode?: string;
  customerId?: string;
  versionId?: string;
}

export default function useMDREndpoint(props?: UseMDREndpointProps) {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: versions,
    mutate: setVersions,
    isLoading: isLoadingVersion,
    isValidating: isValidatingVersion
  } = useSWR<IVersion[] | null | undefined>(
    props?.customerId ? `${SWR_KEY_VERSION}:${props.customerId}` : null,
    async (): Promise<IVersion[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.customerId) params.append('customerId', props.customerId);

      const session = await getSession();
      const { isSuccess, message, data }: IVersionAPI = (
        await axiosMain.get(`${SWR_KEY_VERSION}?${params.toString()}`, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IVersion[];
    }
  );

  const mode = props?.mode ?? 'all';
  const {
    data: endpoints,
    mutate: setEndpoints,
    isLoading,
    isValidating
  } = useSWR<IEndpoint[] | null | undefined>(
    props?.versionId
      ? `${GET_SWR_KEY_ENDPOINT}:${mode}:${props?.versionId}`
      : props?.customerId
        ? `${GET_SWR_KEY_ENDPOINT}:${mode}:${props?.customerId}`
        : `${GET_SWR_KEY_ENDPOINT}:${mode}`,
    async (): Promise<IEndpoint[] | null | undefined> => {
      const params = new URLSearchParams();
      if (props?.mode) params.append('mode', mode);
      if (props?.versionId) params.append('versionId', props.versionId);
      if (props?.customerId) params.append('customerId', props.customerId);

      const session = await getSession();
      const { isSuccess, message, data }: IEndpointAPI = (
        await axiosMain.get(`${GET_SWR_KEY_ENDPOINT}?${params.toString()}`, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;
      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IEndpoint[];
    }
  );

  const handleSync = async (customerId: string) => {
    onStart('Syncing endpoints. Please wait...');

    const session = await getSession();
    const { isSuccess, message, data }: IEndpointSyncAPI = (
      await axiosMain.post(
        SYNC_SWR_KEY_ENDPOINT,
        { customerId },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setVersions();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return { isSuccess, newVersionId: data?.version ?? '' };
  };

  const handlePurge = async () => {
    onStart('Purging old versions and endpoints (>1Y). Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IEndpointPurgeAPI = (
      await axiosMain.post(PURGE_SWR_KEY_ENDPOINT, null, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (isSuccess) {
      await setEndpoints();
      await setVersions();
    }
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleDownload = async (versionId: string) => {
    onStart('Generating endpoint report file. Please wait...');

    try {
      const session = await getSession();
      const response = await axiosMain.post(
        DOWNLOAD_SWR_KEY_ENDPOINT,
        { versionId },
        {
          headers: { Authorization: `Bearer ${session?.token}` },
          responseType: 'blob'
        }
      );

      const fileName =
        (response.headers['content-disposition'] ?? '').match(
          /filename="(.+)"/
        )?.[1] ?? 'download';
      const link = Object.assign(document.createElement('a'), {
        href: window.URL.createObjectURL(new Blob([response.data])),
        download: fileName
      });
      link.click();
      link.remove();
      window.URL.revokeObjectURL(link.href);

      onFinish('Endpoint report file has been generated.', true);
    } catch {
      onFinish('Failed to generate the endpoint report file.', false);
    }
  };

  const handleUpload = async (file: File) => {
    onStart(
      'Processing endpoint report file and updating endpoint. Please wait...'
    );

    try {
      const formData = new FormData();
      formData.append('file', file);

      const session = await getSession();
      const { isSuccess, message }: IEndpointUploadAPI = (
        await axiosMain.post(UPLOAD_SWR_KEY_ENDPOINT, formData, {
          headers: {
            Authorization: `Bearer ${session?.token}`,
            'Content-Type': 'multipart/form-data'
          }
        })
      ).data;

      if (isSuccess) await setEndpoints();
      onFinish(message ?? ETemplateError.err400, isSuccess);
      return isSuccess;
    } catch {
      onFinish('Failed to upload the endpoint report file.', false);
      return false;
    }
  };

  return {
    endpoints,
    versions,
    isLoading,
    isValidating,
    isLoadingVersion,
    isValidatingVersion,
    isAction,
    handleSync,
    handlePurge,
    handleDownload,
    handleUpload
  };
}
