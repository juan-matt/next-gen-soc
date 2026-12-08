'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomTextField from '@/components/custom/CustomTextField';
import useTool from '@/hooks/useTool';
import { ITool } from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Box, Breadcrumbs } from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ChangeEvent, ReactElement, useEffect, useState } from 'react';

export default function ManageToolUpsertPage(): ReactElement {
  const router = useRouter();
  const params = useParams<{ id: string[] }>();

  const {
    tools = [],
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate
  } = useTool({
    id: (params?.id && params?.id[0]) ?? '',
    isFetch: !!params?.id
  });

  const [form, setForm] = useState<ITool>({
    id: '',
    code: '',
    name: ''
  });

  useEffect((): void => {
    if (tools === null) {
      router.push('/demc/manage/tool');
    }
    if (tools && tools.length === 1) {
      const tool = tools[0];
      setForm({
        id: tool.id,
        code: tool.code,
        name: tool.name
      });
    }
  }, [router, params, tools]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };

  const handleAddTool = async (): Promise<void> => {
    const tool = {
      code: form.code!.toUpperCase(),
      name: form.name
    };
    const isSuccess = await handleAdd(tool);
    if (isSuccess) router.push('/demc/manage/tool');
  };

  const handleUpdateTool = async (): Promise<void> => {
    const tool = {
      code: form.code!.toUpperCase(),
      name: form.name
    };
    const isSuccess = await handleUpdate(form.id!, tool);
    if (isSuccess) router.push('/demc/manage/tool');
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
          onClick={(): void => router.push('/demc/manage/tool')}
        >
          Tool
        </Box>
        <Box className="text-sm font-bold">
          {params?.id ? 'Update' : 'Add'} Tool
        </Box>
      </Breadcrumbs>
      <Box className="mt-4 flex flex-col space-y-4">
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-1/4">
            <CustomTextField
              label="Tool Code"
              name="code"
              value={form.code!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-3/4">
            <CustomTextField
              label="Tool Name"
              name="name"
              value={form.name!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
        </Box>
        <CustomButton
          label={`${params?.id ? 'Update' : 'Add'} Tool`}
          isLoading={isAction}
          isDisable={isLoading || isValidating}
          handleAction={params?.id ? handleUpdateTool : handleAddTool}
        />
      </Box>
    </Box>
  );
}
