import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useLoading from '@/hooks/useLoading';
import { IUser } from '@/interfaces/core';
import { IPermissionAPI, IUserAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import useSWR from 'swr';

const SWR_KEY = '/api/user';
const SWR_KEY_PERMISSION = '/api/permission';

export default function useUser() {
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();
  const { getSession } = useSession();

  const {
    data: users,
    mutate: setUsers,
    isLoading,
    isValidating
  } = useSWR<IUser[] | null | undefined>(
    SWR_KEY,
    async (): Promise<IUser[] | null | undefined> => {
      const session = await getSession();
      const { isSuccess, message, data }: IUserAPI = (
        await axiosMain.get(SWR_KEY, {
          headers: { Authorization: `Bearer ${session?.token}` }
        })
      ).data;

      if (!isSuccess) {
        onError(message ?? ETemplateError.err400, false);
        return null;
      }

      return data as IUser[];
    }
  );

  const handleToggleIsActive = async (id: string, isActive: boolean) => {
    onStart(
      `${isActive ? 'Activating' : 'Deactivating'} user status. Please wait...`
    );

    const session = await getSession();
    const { isSuccess, message }: IUserAPI = (
      await axiosMain.put(
        `${SWR_KEY}/${id}`,
        { isActive: isActive },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setUsers();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleUpdatePermissions = async (
    userId: string,
    permissionIds: string[]
  ) => {
    onStart('Updating user permissions. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IPermissionAPI = (
      await axiosMain.put(
        `${SWR_KEY_PERMISSION}/${userId}`,
        { permissionIds: permissionIds },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setUsers();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleCreateUser = async (payload: {
    name: string;
    email: string;
    username: string;
    password: string;
    isActive: boolean;
  }) => {
    onStart('Creating user. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUserAPI = (
      await axiosMain.post(SWR_KEY, payload, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    await setUsers();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleResetPassword = async (
    id: string,
    password: string,
    username?: string
  ) => {
    onStart('Updating password. Please wait...');

    const session = await getSession();
    const { isSuccess, message }: IUserAPI = (
      await axiosMain.put(
        `${SWR_KEY}/password/${id}`,
        { password: password, ...(username && { username: username }) },
        { headers: { Authorization: `Bearer ${session?.token}` } }
      )
    ).data;

    await setUsers();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  const handleResetMfa = async (id: string, reason: string) => {
    onStart('Resetting 2FA. Please wait...');
    const session = await getSession();
    const { isSuccess, message }: IUserAPI = (
      await axiosMain.post(
        `${SWR_KEY}/2fa-reset/${id}`,
        { reason },
        {
          headers: { Authorization: `Bearer ${session?.token}` },
          validateStatus: () => true
        }
      )
    ).data;
    await setUsers();
    onFinish(message ?? ETemplateError.err400, isSuccess);
    return isSuccess;
  };

  return {
    users,
    handleResetMfa,
    isLoading,
    isValidating,
    isAction,
    handleToggleIsActive,
    handleUpdatePermissions,
    handleCreateUser,
    handleResetPassword
  };
}
