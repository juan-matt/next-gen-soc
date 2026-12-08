'use client';

import { T } from '@/i18n';
import { UseCaseDetectionDetailDefaultRuleTab } from '@/demc/use-case/detection/[id]/_tabs/DefaultRule';
import CustomerRuleForm from '@/demc/use-case/detection/_components/CustomerRuleForm';
import UseCaseDetectionForm from '@/demc/use-case/detection/_components/UseCaseDetectionForm';
import useUseCase from '@/hooks/useUseCase';
import { IDetailRule, IRule, IUseCase } from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Alert, Box, Breadcrumbs } from '@mui/material';
import { useRouter, useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useEffect, useMemo, useState } from 'react';

function UseCaseDetectionProvisionContent(): ReactElement {
  const router = useRouter();
  const searchParams = useSearchParams();

  const paramName = searchParams?.get('name') ?? '';
  const paramChronicleResourceName =
    searchParams?.get('chronicleResourceName') ?? '';
  const paramCustomerId = searchParams?.get('customerId') ?? '';
  const paramRuleText = searchParams?.get('ruleText') ?? '';

  const [savedUseCaseId, setSavedUseCaseId] = useState('');
  const [savedUseCase, setSavedUseCase] = useState<IUseCase>();
  const [savedDefaultRuleDetection, setSavedDefaultRuleDetection] =
    useState('');

  const {
    useCases = [],
    isAction,
    handleAddRule,
    handleUpdateRule,
    handleToggleArchiveRule,
    handleAddDetailRule,
    handleVerifyDetailRule,
    handleTestDetailRule,
    handleValidateJiraTicket,
    handleJiraBacktestDetailRule
  } = useUseCase({ fetchAll: true });

  useEffect((): void => {
    if (!paramName || savedUseCaseId) return;

    const normalize = (value: string): string =>
      value.toLowerCase().replace(/[^a-z0-9]/g, '');
    const existing = useCases!.find(
      (useCase: IUseCase): boolean =>
        !useCase.deletedAt &&
        normalize(useCase.name ?? '') === normalize(paramName)
    );

    if (existing?.id) {
      setSavedUseCase(existing);
      setSavedUseCaseId(existing.id);
    }
  }, [paramName, useCases, savedUseCaseId]);

  const currentUseCase = useMemo((): IUseCase | undefined => {
    if (!savedUseCaseId) return savedUseCase;
    return (
      useCases!.find(
        (useCase: IUseCase): boolean => useCase.id === savedUseCaseId
      ) ?? savedUseCase
    );
  }, [useCases, savedUseCaseId, savedUseCase]);

  const hasDefaultRuleStep = !!paramRuleText;
  const showDefaultRuleStep =
    !!savedUseCaseId && hasDefaultRuleStep && !savedDefaultRuleDetection;
  const showCustomerRuleStep =
    !!savedUseCaseId && (!hasDefaultRuleStep || !!savedDefaultRuleDetection);

  const handleAddRuleAndCapture = async (rule: IRule): Promise<boolean> => {
    const success = await handleAddRule(rule);
    if (success && rule.detection) {
      setSavedDefaultRuleDetection(rule.detection);
    }
    return success;
  };

  const handleAddDetailRuleAndRedirect = async (
    detailRule: IDetailRule
  ): Promise<boolean> => {
    const success = await handleAddDetailRule(detailRule);
    if (success) {
      router.push(`/demc/use-case/detection/${savedUseCaseId}?tab=2`);
    }
    return success;
  };

  const parseMultipleParam = (key: string): string[] =>
    (searchParams?.get(key) ?? '')
      .split(',')
      .filter((value: string): boolean => value.length > 0);

  return (
    <Box className="space-y-4">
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
        <Box
          className="cursor-pointer text-sm hover:underline"
          onClick={(): void => router.push('/demc/use-case/detection/sync-gso')}
        >
          Google SecOps Sync
        </Box>
        <Box className="text-sm font-bold"><T>Provision Detection</T></Box>
      </Breadcrumbs>

      {paramChronicleResourceName && (
        <Alert severity="info" className="text-sm">
          This detection is being provisioned from the Google SecOps instance.
          The resource name will be linked automatically.
          <br />
          <b>{paramChronicleResourceName}</b>
        </Alert>
      )}

      {!savedUseCaseId ? (
        <UseCaseDetectionForm
          initialName={paramName}
          initialDescription={searchParams?.get('description') ?? ''}
          initialSeverity={searchParams?.get('severity') ?? ''}
          initialRiskScore={((): number | undefined => {
            const riskScoreParam = searchParams?.get('riskScore');
            return riskScoreParam ? parseInt(riskScoreParam, 10) : undefined;
          })()}
          initialClassification={searchParams?.get('classification') ?? ''}
          initialCategoryIdentifiers={parseMultipleParam('categoryIdentifiers')}
          initialTechniqueCodes={parseMultipleParam('techniqueCodes')}
          submitLabel="Save Use Case"
          handleSuccess={(id: string | undefined): void => {
            if (id) setSavedUseCaseId(id);
          }}
        />
      ) : (
        <>
          <Alert
            severity={savedUseCase ? 'info' : 'success'}
            className="text-sm"
          >
            {savedUseCase ? (
              <>
                Use case <strong>{savedUseCase.name}</strong> already exists.
                {showDefaultRuleStep && ' Add the default rule below.'}
                {showCustomerRuleStep && ' Add the customer rule below.'}
              </>
            ) : showDefaultRuleStep ? (
              'Use case saved. Now add the default rule below.'
            ) : (
              'Use case saved. Now add the customer rule below.'
            )}
          </Alert>

          {showDefaultRuleStep && currentUseCase && (
            <UseCaseDetectionDetailDefaultRuleTab
              useCase={currentUseCase}
              isLoading={isAction}
              initialRule={paramRuleText}
              handleAddRule={handleAddRuleAndCapture}
              handleUpdateRule={handleUpdateRule}
              handleToggleArchiveRule={handleToggleArchiveRule}
            />
          )}

          {showCustomerRuleStep && (
            <CustomerRuleForm
              rules={currentUseCase?.rules || undefined}
              useCaseId={savedUseCaseId}
              chronicleResourceName={paramChronicleResourceName || undefined}
              initialCustomerId={paramCustomerId || undefined}
              initialDetection={savedDefaultRuleDetection || undefined}
              isLoading={isAction}
              handleVerifyDetailRule={handleVerifyDetailRule}
              handleTestDetailRule={handleTestDetailRule}
              handleValidateJiraTicket={handleValidateJiraTicket}
              handleJiraBacktestDetailRule={handleJiraBacktestDetailRule}
              handleAddDetailRule={handleAddDetailRuleAndRedirect}
            />
          )}
        </>
      )}
    </Box>
  );
}

export default function UseCaseDetectionProvisionPage(): ReactElement {
  return (
    <Suspense fallback={null}>
      <UseCaseDetectionProvisionContent />
    </Suspense>
  );
}
