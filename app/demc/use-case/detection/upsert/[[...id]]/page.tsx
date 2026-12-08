'use client';

import { T } from '@/i18n';
import UseCaseDetectionForm from '@/demc/use-case/detection/_components/UseCaseDetectionForm';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Box, Breadcrumbs } from '@mui/material';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ReactElement, Suspense } from 'react';

const UseCaseDetectionUpsertPageContent = (): ReactElement => {
  const router = useRouter();

  const params = useParams<{ id: string[] }>();
  const id = params?.id?.[0];

  const searchParams = useSearchParams();
  const isFromDetail = !!searchParams?.get('detail');

  const handleAction = (savedId?: string): void => {
    const targetId = id ?? savedId;
    const redirectPath = targetId
      ? `/demc/use-case/detection/${targetId}`
      : '/demc/use-case/detection';
    router.push(redirectPath);
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Use Case</T></Box>
        <Box
          className="cursor-pointer text-sm hover:underline"
          onClick={(): void => router.push('/demc/use-case/detection')}
        >
          Detection
        </Box>
        {isFromDetail && id && (
          <Box
            className="cursor-pointer text-sm hover:underline"
            onClick={(): void => router.push(`/demc/use-case/detection/${id}`)}
          >
            Detection Details
          </Box>
        )}
        <Box className="text-sm font-bold">
          {id ? 'Update' : 'Add'} Detection
        </Box>
      </Breadcrumbs>
      <UseCaseDetectionForm
        id={id}
        submitLabel={`${id ? 'Update' : 'Add'} Use Case`}
        handleSuccess={handleAction}
      />
    </Box>
  );
};

export default function UseCaseDetectionUpsertPage(): ReactElement {
  return (
    <Suspense fallback={null}>
      <UseCaseDetectionUpsertPageContent />
    </Suspense>
  );
}
