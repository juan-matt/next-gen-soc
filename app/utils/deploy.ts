import { axiosExpress } from '@/utils/axios/client';

export const triggerRuleDeploy = async (
  id: string,
  userId: string
): Promise<{ isSuccess: boolean; message?: string }> => {
  const params = new URLSearchParams();
  params.append('id', id);
  params.append('userId', userId);
  const { isSuccess, message }: { isSuccess: boolean; message?: string } = (
    await axiosExpress.put(
      `api/detection-engineering/deploy-rule?${params.toString()}`
    )
  ).data;
  return { isSuccess, message };
};
