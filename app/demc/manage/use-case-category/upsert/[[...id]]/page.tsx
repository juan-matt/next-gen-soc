'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomTextField from '@/components/custom/CustomTextField';
import useUseCaseCategory from '@/hooks/useUseCaseCategory';
import { IUseCaseCategory } from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Box, Breadcrumbs } from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ChangeEvent, ReactElement, useEffect, useState } from 'react';

export default function ManageUseCaseCategoryUpsertPage(): ReactElement {
  const router = useRouter();
  const params = useParams<{ id: string[] }>();

  const {
    useCaseCategories = [],
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate
  } = useUseCaseCategory({
    id: (params?.id && params?.id[0]) ?? '',
    isFetch: !!params?.id
  });

  const [form, setForm] = useState<IUseCaseCategory>({
    id: '',
    identifier: '',
    name: '',
    description: ''
  });

  useEffect((): void => {
    if (useCaseCategories === null) {
      router.push('/demc/manage/use-case-category');
    }
    if (useCaseCategories && useCaseCategories.length === 1) {
      const useCaseCategory = useCaseCategories[0];
      setForm({
        id: useCaseCategory.id,
        identifier: useCaseCategory.identifier,
        name: useCaseCategory.name,
        description: useCaseCategory.description
      });
    }
  }, [router, params, useCaseCategories]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };

  const handleAddUseCaseCategory = async (): Promise<void> => {
    const useCaseCategory = {
      identifier: form.identifier!.toUpperCase(),
      name: form.name,
      description: form.description
    };
    const isSuccess = await handleAdd(useCaseCategory);
    if (isSuccess) router.push('/demc/manage/use-case-category');
  };

  const handleUpdateUseCaseCategory = async (): Promise<void> => {
    const useCaseCategory = {
      identifier: form.identifier!.toUpperCase(),
      name: form.name,
      description: form.description
    };
    const isSuccess = await handleUpdate(form.id!, useCaseCategory);
    if (isSuccess) router.push('/demc/manage/use-case-category');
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
          onClick={(): void => router.push('/demc/manage/use-case-category')}
        >
          Use Case Category
        </Box>
        <Box className="text-sm font-bold">
          {params?.id ? 'Update' : 'Add'} Use Case Category
        </Box>
      </Breadcrumbs>
      <Box className="mt-4 flex flex-col space-y-4">
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-1/4">
            <CustomTextField
              label="Use Case Category Identifier"
              name="identifier"
              value={form.identifier!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-3/4">
            <CustomTextField
              label="Use Case Category Name"
              name="name"
              value={form.name!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
        </Box>
        <Box>
          <CustomTextField
            multiline
            label="Use Case Description"
            name="description"
            value={form.description!}
            isReadOnly={isLoading || isValidating}
            handleChange={handleChange}
          />
        </Box>
        <CustomButton
          label={`${params?.id ? 'Update' : 'Add'} Use Case Category`}
          isLoading={isAction}
          isDisable={isLoading || isValidating}
          handleAction={
            params?.id ? handleUpdateUseCaseCategory : handleAddUseCaseCategory
          }
        />
      </Box>
    </Box>
  );
}
