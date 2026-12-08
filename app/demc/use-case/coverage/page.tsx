'use client';

import { T } from '@/i18n';
import CustomChartRadar from '@/components/custom/CustomChartRadar';
import HeatmapView, {
  HeatMapLegend
} from '@/demc/use-case/coverage/_components/HeatMap';
import useCoverage from '@/hooks/useCoverage';
import useLoading from '@/hooks/useLoading';
import { ITactic, ITechnique, IUseCaseCategory } from '@/interfaces/core';
import { exportElementAsImage } from '@/utils/coverage';
import {
  Download as DownloadIcon,
  NavigateNext as NavigateNextIcon
} from '@mui/icons-material';
import { Box, Breadcrumbs, Skeleton } from '@mui/material';
import IconButton from '@mui/material/IconButton';
import { useRouter } from 'next/navigation';
import { ReactElement } from 'react';
import CoverageSelect from './_components/CoverageSelect';
import { ThreatOverlaySelect, ThreatOverlaySummary, useThreatOverlay } from './_components/ThreatOverlay';

export default function UseCaseCoveragePage(): ReactElement {
  const router = useRouter();
  const { isLoading: isAction, onStart, onFinish, onError } = useLoading();

  const {
    coverage,
    tools,
    customers,
    selectedTool,
    selectedCustomer,
    isLoading,
    isLoadingFilterTools,
    isLoadingFilterCustomers,
    isValidating,
    isOpenDetail,
    handleChangeTool,
    handleChangeCustomer,
    toggleOpenDetail
  } = useCoverage();
  const overlay = useThreatOverlay();

  const handleExportImage = async (radar: string): Promise<void> => {
    const label = radar.replace('-', ' ');
    onStart(`Exporting ${label} radar. Please wait...`);
    try {
      await exportElementAsImage({
        elementId: radar,
        fileName: `${radar.replace('-', '_')}_radar`
      });
      onFinish(`${label} radar has been exported.`);
    } catch (error) {
      onError(`${label} could not be exported.`);
      console.error(error);
    }
  };

  const totalTechniques = !coverage
    ? 0
    : coverage.tactics.reduce(
        (sum: number, tactic: ITactic): number =>
          sum + (tactic.techniques?.length ?? 0),
        0
      );
  const totalCovered = !coverage
    ? 0
    : coverage.tactics.reduce(
        (sum: number, tactic: ITactic): number =>
          sum +
          (tactic.techniques?.filter(
            (technique: ITechnique): boolean =>
              (technique.useCases?.length ?? 0) > 0
          ).length ?? 0),
        0
      );
  const totalPercentage =
    totalTechniques > 0
      ? ((totalCovered / totalTechniques) * 100).toFixed(1)
      : '0.0';
  const totalDQCovered = !coverage
    ? 0
    : coverage.tactics.reduce(
        (sum: number, tactic: ITactic): number =>
          sum +
          (tactic.techniques?.filter(
            (technique: ITechnique): boolean => technique.hasLogTypes === true
          ).length ?? 0),
        0
      );
  const totalRulesAmongDQ = !coverage
    ? 0
    : coverage.tactics.reduce(
        (sum: number, tactic: ITactic): number =>
          sum +
          (tactic.techniques?.filter(
            (technique: ITechnique): boolean =>
              (technique.useCases?.length ?? 0) > 0 &&
              technique.hasLogTypes === true
          ).length ?? 0),
        0
      );
  const totalWithDQPercentage =
    totalDQCovered > 0
      ? ((totalRulesAmongDQ / totalDQCovered) * 100).toFixed(1)
      : '0.0';
  const showTotalWithDQ = totalDQCovered > 0;

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Use Case</T></Box>
        <Box className="text-sm font-bold"><T>Coverage</T></Box>
      </Breadcrumbs>
      <Box className="flex flex-col items-end">
        <Box
          onClick={(): void => router.push('/demc/use-case/coverage/export')}
          className="cursor-pointer hover:underline"
          sx={{ color: 'text.primary' }}
        >
          Export View
        </Box>
      </Box>
      <CoverageSelect
        tools={tools!}
        customers={customers!}
        selectedTool={selectedTool}
        selectedCustomer={selectedCustomer}
        isLoadingFilterTools={isLoadingFilterTools}
        isLoadingFilterCustomers={isLoadingFilterCustomers}
        handleChangeTool={handleChangeTool}
        handleChangeCustomer={handleChangeCustomer}
      />
      <Box className="flex flex-wrap items-center gap-2">
        <ThreatOverlaySelect models={overlay.models} modelId={overlay.modelId} onChange={overlay.setModelId} />
      </Box>
      {coverage && !isLoading && !isValidating ? (
        <ThreatOverlaySummary tactics={coverage.tactics} codes={overlay.codes} model={overlay.model} />
      ) : null}
      <Box className="mb-4 flex flex-col lg:flex-row">
        <Box
          className="mb-4 w-full border-0 lg:mb-0 lg:w-1/2 lg:border-r"
          sx={{ borderColor: 'divider' }}
        >
          <Box
            className="text-center text-lg font-semibold"
            sx={{ color: 'text.primary' }}
          >
            MITRE ATT&CK Radar
            <IconButton
              color="inherit"
              size="small"
              disabled={isAction}
              onClick={(): Promise<void> => handleExportImage('MITRE-ATT&CK')}
            >
              <DownloadIcon>Download</DownloadIcon>
            </IconButton>
          </Box>
          {isLoading || isValidating ? (
            <Box className="flex w-full items-center justify-center">
              <Skeleton
                animation="wave"
                variant="rounded"
                width={400}
                height={400}
              />
            </Box>
          ) : (
            <CustomChartRadar
              id="MITRE-ATT&CK"
              seriesData={coverage!.tactics.map(
                (tactic: ITactic): number => tactic.coverage!.count!
              )}
              radarMetrics={coverage!.tactics.map(
                (tactic: ITactic): string => tactic.code!
              )}
            />
          )}
        </Box>
        <Box className="w-full lg:w-1/2">
          <Box
            className="text-center text-lg font-semibold"
            sx={{ color: 'text.primary' }}
          >
            Cyber Kill Chain Radar
            <IconButton
              color="inherit"
              size="small"
              disabled={isAction}
              onClick={(): Promise<void> =>
                handleExportImage('Cyber-Kill-Chain')
              }
            >
              <DownloadIcon>Download</DownloadIcon>
            </IconButton>
          </Box>
          {isLoading || isValidating ? (
            <Box className="flex w-full items-center justify-center">
              <Skeleton
                animation="wave"
                variant="rounded"
                width={400}
                height={400}
              />
            </Box>
          ) : (
            <CustomChartRadar
              id="Cyber-Kill-Chain"
              seriesData={coverage!.useCaseCategories.map(
                (useCaseCategory: IUseCaseCategory): number =>
                  useCaseCategory.useCases!.length
              )}
              radarMetrics={coverage!.useCaseCategories.map(
                (useCaseCategory: IUseCaseCategory): string =>
                  useCaseCategory.identifier!
              )}
            />
          )}
        </Box>
      </Box>
      <Box>
        <Box
          className="mb-1 text-center text-lg font-semibold"
          sx={{ color: 'text.primary' }}
        >
          MITRE ATT&CK Heatmap
        </Box>
        <Box
          className="mb-3 text-center text-sm italic"
          sx={{ color: 'text.secondary' }}
        >
          {totalCovered}/{totalTechniques} techniques covered ({totalPercentage}
          %)
          {showTotalWithDQ && (
            <span className="ml-1">
              (w/dq {totalRulesAmongDQ}/{totalDQCovered} ·{' '}
              {totalWithDQPercentage}%)
            </span>
          )}
        </Box>
        {!isLoading && !isValidating && (
          <HeatMapLegend tactics={coverage!.tactics} />
        )}
        {isLoading || isValidating ? (
          <Box className="overflow-x-auto">
            <Box className="flex min-w-max flex-row space-x-3">
              {[600, 500, 750, 450].map(
                (height: number, index: number): ReactElement => (
                  <Skeleton
                    key={index}
                    animation="wave"
                    variant="rounded"
                    width={448}
                    height={height}
                  />
                )
              )}
            </Box>
          </Box>
        ) : (
          <Box className="overflow-x-auto">
            <Box className="flex flex-row space-x-3">
              <HeatmapView
                tactics={coverage!.tactics}
                isOpenDetail={isOpenDetail}
                toggleOpenDetail={toggleOpenDetail}
                variant="coverage"
                highlight={overlay.codes}
              />
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  );
}
