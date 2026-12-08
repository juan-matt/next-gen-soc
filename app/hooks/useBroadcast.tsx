import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IBroadcast } from '@/interfaces/core';
import { IBroadcastAPI, IBroadcastPreviewAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';

const API_KEY = '/api/broadcast';
const PREVIEW_API_KEY = '/api/broadcast/preview';

interface IBroadcastPreview {
  html: string;
  isEmpty: boolean;
}

export default function useBroadcast() {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const handlePreview = async (
    body: string
  ): Promise<IBroadcastPreview | null> => {
    onStart(null, false);

    try {
      const session = await getSession();
      const { isSuccess, message, data }: IBroadcastPreviewAPI = (
        await axiosMain.post(
          PREVIEW_API_KEY,
          { body: body },
          { headers: { Authorization: `Bearer ${session?.token}` } }
        )
      ).data;

      onFinish('', isSuccess);
      if (!isSuccess) {
        onError(message ?? ETemplateError.err400);
        return null;
      }
      return data ?? null;
    } catch (error) {
      onFinish('', false);
      onError(
        error instanceof Error ? error.message : ETemplateError.err500other
      );
      return null;
    }
  };

  const handleSend = async (
    broadcast: IBroadcast,
    attachments: File[] = []
  ): Promise<boolean> => {
    onStart('Sending broadcast. Please wait...');

    const formData = new FormData();
    formData.append('to', broadcast.to ?? '');
    formData.append('cc', broadcast.cc ?? '');
    formData.append('bcc', broadcast.bcc ?? '');
    formData.append('title', broadcast.title ?? '');
    formData.append('body', broadcast.body ?? '');
    attachments.forEach((file: File): void => {
      formData.append('attachments', file);
    });

    const session = await getSession();
    const { isSuccess, message }: IBroadcastAPI = (
      await axiosMain.post(API_KEY, formData, {
        headers: {
          Authorization: `Bearer ${session?.token}`,
          'Content-Type': undefined
        }
      })
    ).data;

    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return { isAction, handlePreview, handleSend };
}
