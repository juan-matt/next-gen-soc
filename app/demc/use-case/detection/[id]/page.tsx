'use client';

import { T } from '@/i18n';
import CustomSeverity from '@/components/custom/CustomSeverity';
import useSession from '@/contexts/ContextSession';
import { UseCaseDetectionDetailCustomerRuleTab } from '@/demc/use-case/detection/[id]/_tabs/CustomerRule';
import { UseCaseDetectionDetailDefaultRuleTab } from '@/demc/use-case/detection/[id]/_tabs/DefaultRule';
import { UseCaseDetectionDetailTab } from '@/demc/use-case/detection/[id]/_tabs/Details';
import { UseCaseDetectionDetailUtilityTab } from '@/demc/use-case/detection/[id]/_tabs/Utility';
import useUseCase from '@/hooks/useUseCase';
import { ITactic, ITechnique, IUseCase } from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import { Box, Breadcrumbs, Skeleton } from '@mui/material';
import { ChangeObject, diffChars } from 'diff';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useEffect, useState } from 'react';

import 'prismjs/components/prism-verilog';
import 'prismjs/themes/prism.css';

function UseCaseDetectionDetailPageContent(): ReactElement {
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('detection.manage');
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();

  const [useCase, setUseCase] = useState<IUseCase>();
  const [uniqueTactics, setUniqueTactics] = useState<ITactic[]>([]);
  const {
    useCases = [],
    isLoading,
    isValidating,
    handleAddRule,
    handleUpdateRule,
    handleToggleArchiveRule,
    handleAddDetailRule,
    handleUpdateDetailRule,
    handleToggleArchiveDetailRule,
    handleRevertDetailRule,
    handleDeployDetailRule,
    handleVerifyDetailRule,
    handleTestDetailRule,
    handleValidateJiraTicket,
    handleJiraBacktestDetailRule,
    handleUpdateDetailRuleChronicle,
    handleRefreshDetailRuleChronicle,
    handleLinkDetailRuleChronicle,
    handleSyncDetailRuleGitHub
  } = useUseCase({
    id: params?.id ?? '',
    fetchAll: true,
    fetchAggregate: true
  });
  useEffect((): void => {
    if (useCases === null && !isLoading && !isValidating) {
      router.push('/demc/use-case/detection');
    }
    if (useCases && useCases.length === 1) {
      setUseCase(useCases[0]);
      const allTactics = (useCases[0].techniques ?? [])
        .flatMap((technique: ITechnique): ITactic[] => technique?.tactics ?? [])
        .filter((tactic): tactic is ITactic => !!tactic && !!tactic.id);
      const uniqueTacticsMap = new Map<string, ITactic>();
      for (const tactic of allTactics) {
        if (!uniqueTacticsMap.has(tactic.id!)) {
          uniqueTacticsMap.set(tactic.id!, tactic);
        }
      }
      setUniqueTactics(
        Array.from(uniqueTacticsMap.values()).sort(
          (a: ITactic, b: ITactic): number =>
            (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
        )
      );
    }
  }, [router, useCases, isLoading, isValidating]);

  const [tabIndex, setTabIndex] = useState<number>((): number => {
    const tab = searchParams?.get('tab');
    const parsed = tab ? parseInt(tab, 10) : 0;
    const maxTab = canManage ? 3 : 2;
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= maxTab
      ? parsed
      : 0;
  });
  useEffect((): void => {
    const newParams = new URLSearchParams(searchParams?.toString() ?? '');
    if (!newParams.has('tab')) {
      newParams.set('tab', String(tabIndex));
      router.replace(
        `/demc/use-case/detection/${params?.id}?${newParams.toString()}`
      );
    }
  }, []);
  const handleChangeTabIndex = (newTabIndex: number): void => {
    setTabIndex(newTabIndex);
    const newParams = new URLSearchParams(searchParams?.toString() ?? '');
    newParams.set('tab', String(newTabIndex));
    router.replace(
      `/demc/use-case/detection/${params?.id}?${newParams.toString()}`
    );
  };

  const renderDiff = (oldText: string, newText: string): ReactElement => {
    const diff = diffChars(oldText ?? '', newText ?? '');
    return (
      <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
        {diff.map((part: ChangeObject<string>, index: number): ReactElement => {
          const style = {
            backgroundColor: part.added
              ? 'lightgreen'
              : part.removed
                ? 'salmon'
                : 'transparent',
            textDecoration: part.removed ? 'line-through' : 'none'
          };
          return (
            <span key={index} style={style}>
              {part.value}
            </span>
          );
        })}
      </pre>
    );
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-3 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Use Case</T></Box>
        <Box
          className="cursor-pointer text-sm hover:underline"
          onClick={(): void => router.push(`/demc/use-case/detection`)}
        >
          Detection
        </Box>
        <Box className="text-sm font-bold"><T>Detection Details</T></Box>
      </Breadcrumbs>
      {isLoading || isValidating || !useCase ? (
        <Skeleton animation="wave" variant="rounded" height={40} />
      ) : (
        useCase && (
          <Box>
            <Box className="flex flex-col-reverse pb-2 sm:flex-row sm:justify-between">
              <Box>
                <Box
                  className="text-xl font-semibold"
                  sx={{ color: 'text.primary' }}
                >
                  {useCase.name}
                </Box>
                <Box className="text-sm" sx={{ color: 'text.primary' }}>
                  Created by {useCase.createdBy?.name ?? '-'}
                </Box>
                <Box className="text-sm" sx={{ color: 'text.primary' }}>
                  Last Updated by {useCase.lastUpdatedBy?.name ?? '-'}
                </Box>
              </Box>
              <Box className="w-fit">
                <CustomSeverity
                  severity={useCase.severity!}
                  riskScore={useCase.riskScore!}
                />
              </Box>
            </Box>
            <Box
              className="flex flex-row border-b"
              sx={{ borderColor: 'divider' }}
            >
              {[
                'Details',
                'Default Rule',
                'Customer Rule',
                ...(canManage ? ['Utility'] : [])
              ].map((tabName: string, index: number): ReactElement => (
                <Box
                  key={tabName}
                  onClick={(): void => handleChangeTabIndex(index)}
                  className="w-1/3 cursor-pointer px-3 py-2 text-center text-sm sm:w-auto"
                  sx={{
                    color: 'text.primary',
                    fontWeight: tabIndex === index ? 600 : 0,
                    borderBottom: tabIndex === index ? 2 : 0,
                    borderColor:
                      tabIndex === index ? 'primary.main' : 'transparent'
                  }}
                >
                  {tabName}
                </Box>
              ))}
            </Box>
            {tabIndex === 0 && (
              <UseCaseDetectionDetailTab
                useCase={useCase}
                uniqueTactics={uniqueTactics}
              />
            )}
            {tabIndex === 1 && (
              <UseCaseDetectionDetailDefaultRuleTab
                useCase={useCase}
                isLoading={isLoading || isValidating}
                renderDiff={renderDiff}
                handleAddRule={handleAddRule}
                handleUpdateRule={handleUpdateRule}
                handleToggleArchiveRule={handleToggleArchiveRule}
              />
            )}
            {tabIndex === 2 && (
              <UseCaseDetectionDetailCustomerRuleTab
                rules={useCase.rules!}
                useCaseId={useCase.id!}
                useCaseName={useCase.name!}
                isLoading={isLoading || isValidating}
                initialRuleId={searchParams?.get('ruleId') ?? undefined}
                initialCustomerId={searchParams?.get('customerId') ?? undefined}
                renderDiff={renderDiff}
                handleAddDetailRule={handleAddDetailRule}
                handleUpdateDetailRule={handleUpdateDetailRule}
                handleToggleArchiveDetailRule={handleToggleArchiveDetailRule}
                handleRevertDetailRule={handleRevertDetailRule}
                handleDeployDetailRule={handleDeployDetailRule}
                handleVerifyDetailRule={handleVerifyDetailRule}
                handleTestDetailRule={handleTestDetailRule}
                handleValidateJiraTicket={handleValidateJiraTicket}
                handleJiraBacktestDetailRule={handleJiraBacktestDetailRule}
                handleUpdateDetailRuleChronicle={
                  handleUpdateDetailRuleChronicle
                }
                handleRefreshDetailRuleChronicle={
                  handleRefreshDetailRuleChronicle
                }
                handleLinkDetailRuleChronicle={handleLinkDetailRuleChronicle}
                handleSyncDetailRuleGitHub={handleSyncDetailRuleGitHub}
              />
            )}
            {canManage && tabIndex === 3 && (
              <UseCaseDetectionDetailUtilityTab
                useCase={useCase}
                uniqueTactics={uniqueTactics}
              />
            )}
          </Box>
        )
      )}
    </Box>
  );
}

export default function UseCaseDetectionDetailPage(): ReactElement {
  return (
    <Suspense fallback={null}>
      <UseCaseDetectionDetailPageContent />
    </Suspense>
  );
}
