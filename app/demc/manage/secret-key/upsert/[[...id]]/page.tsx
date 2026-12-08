'use client';

import { T } from '@/i18n';
import CustomAutoCompleteSolo from '@/components/custom/CustomAutoCompleteSolo';
import CustomButton from '@/components/custom/CustomButton';
import CustomDatePicker from '@/components/custom/CustomDatePicker';
import CustomTextField from '@/components/custom/CustomTextField';
import useSecretKey from '@/hooks/useSecretKey';
import { ISecretKey } from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import {
  AutocompleteRenderInputParams,
  Box,
  Breadcrumbs,
  TextField
} from '@mui/material';
import dayjs, { Dayjs } from 'dayjs';
import { useParams, useRouter } from 'next/navigation';
import {
  ChangeEvent,
  ReactElement,
  SyntheticEvent,
  useEffect,
  useState
} from 'react';

export default function OtherSecretKeyUpsertPage(): ReactElement {
  const router = useRouter();
  const params = useParams<{ id: string[] }>();

  const {
    secretKeys = [],
    uniqueTags = [],
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate
  } = useSecretKey({
    id: (params?.id && params?.id[0]) ?? '',
    isFetch: !!params?.id
  });

  const [form, setForm] = useState<ISecretKey>({
    id: '',
    toolName: '',
    tag: '',
    startedAt: dayjs().toDate(),
    expiredAt: dayjs().add(1, 'month').toDate(),
    participants: ''
  });

  useEffect((): void => {
    if (secretKeys === null) {
      router.push('/demc/manage/secret-key');
    }
    if (secretKeys && secretKeys.length === 1) {
      const secretKey = secretKeys[0];
      setForm({
        id: secretKey.id,
        toolName: secretKey.toolName,
        tag: secretKey.tag,
        startedAt: secretKey.startedAt,
        expiredAt: secretKey.expiredAt,
        participants: secretKey.participants
      });
    }
  }, [router, params, secretKeys]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };
  const handleChangeTag = (
    _: SyntheticEvent<Element, Event>,
    tag: string | null
  ): void => {
    if (tag) {
      setForm({ ...form, tag: tag });
    }
  };
  const handleDateChange = (
    field: 'startedAt' | 'expiredAt',
    value: string
  ): void => {
    const dateValue = value ? dayjs(value).toDate() : null;
    setForm((prevState: ISecretKey) => ({
      ...prevState,
      [field]: dateValue,
      ...(field === 'startedAt' &&
        prevState.expiredAt &&
        !dayjs(value).isBefore(dayjs(prevState.expiredAt)) && {
          expiredAt: null
        })
    }));
  };

  const handleAddSecretKey = async (): Promise<void> => {
    const secretKey = {
      toolName: form.toolName,
      tag: form.tag,
      startedAt: form.startedAt,
      expiredAt: form.expiredAt,
      participants: form.participants
    };
    const isSuccess = await handleAdd(secretKey);
    if (isSuccess) router.push('/demc/manage/secret-key');
  };
  const handleUpdateSecretKey = async (): Promise<void> => {
    const secretKey = {
      toolName: form.toolName,
      tag: form.tag,
      startedAt: form.startedAt,
      expiredAt: form.expiredAt,
      participants: form.participants
    };
    const isSuccess = await handleUpdate(form.id!, secretKey);
    if (isSuccess) router.push('/demc/manage/secret-key');
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box
          className="cursor-pointer text-sm hover:underline"
          onClick={(): void => router.push('/demc/manage/secret-key')}
        >
          Secret Key
        </Box>
        <Box className="text-sm font-bold">
          {params?.id ? 'Update' : 'Add'} Secret Key
        </Box>
      </Breadcrumbs>
      <Box className="mt-4 flex flex-col space-y-4">
        <Box>
          <CustomTextField
            label="Tool Name"
            name="toolName"
            value={form.toolName!}
            isReadOnly={isLoading || isValidating}
            handleChange={handleChange}
          />
        </Box>
        <Box>
          <CustomAutoCompleteSolo
            options={uniqueTags}
            value={form.tag ?? ''}
            isLoading={isLoading || isValidating}
            handleAction={handleChangeTag}
            renderInput={(
              params: AutocompleteRenderInputParams
            ): ReactElement => <TextField {...params} fullWidth label="Tag" />}
          />
        </Box>
        <Box>
          <CustomDatePicker
            label="Started Date"
            name="startedAt"
            value={form.startedAt}
            maxDate={form.expiredAt}
            onChange={(date: Dayjs | null): void =>
              handleDateChange(
                'startedAt',
                date ? date.format('YYYY-MM-DD') : ''
              )
            }
          />
        </Box>
        <Box>
          <CustomDatePicker
            label="Expiry Date"
            name="expiredAt"
            value={form.expiredAt}
            minDate={form.startedAt}
            onChange={(date: Dayjs | null): void =>
              handleDateChange(
                'expiredAt',
                date ? date.format('YYYY-MM-DD') : ''
              )
            }
          />
        </Box>
        <Box>
          <CustomTextField
            label="Participants"
            name="participants"
            value={form.participants ?? ''}
            isReadOnly={isLoading || isValidating}
            handleChange={handleChange}
          />
        </Box>
        <CustomButton
          label={`${params?.id ? 'Update' : 'Add'} Secret Key`}
          isLoading={isAction}
          isDisable={isLoading || isValidating}
          handleAction={params?.id ? handleUpdateSecretKey : handleAddSecretKey}
        />
      </Box>
    </Box>
  );
}
