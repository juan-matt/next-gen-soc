import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomSelect from '@/components/custom/CustomSelect';
import CoverageSelect from '@/demc/use-case/coverage/_components/CoverageSelect';
import HeatmapView, {
  HeatMapLegend
} from '@/demc/use-case/coverage/_components/HeatMap';
import useCoverage from '@/hooks/useCoverage';
import useCuratedCoverage from '@/hooks/useCuratedCoverage';
import useDataQuality from '@/hooks/useDataQuality';
import useLoading from '@/hooks/useLoading';
import { exportElementAsImage, mergeCuratedCoverage } from '@/utils/coverage';
import {
  FileDownload as ExportIcon,
  NavigateNext as NavigateNextIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  FormControlLabel,
  FormGroup,
  MenuItem,
  SelectChangeEvent,
  Skeleton,
  Switch,
  Typography
} from '@mui/material';
import { useRouter } from 'next/navigation';
import { ReactElement, useState } from 'react';

function SkeletonHeatmap(): ReactElement {
  return (
    <Box className="overflow-x-auto">
      <Box className="flex min-w-max flex-row space-x-1">
        {[600, 500, 750, 450, 650, 600, 500, 750, 450, 650, 400, 230].map(
          (height: number, index: number): ReactElement => (
            <Skeleton
              key={index}
              animation="wave"
              variant="rounded"
              width={200}
              height={height}
            />
          )
        )}
      </Box>
    </Box>
  );
}

export default function CoverageExportView(): ReactElement {
  const router = useRouter();
  const {
    isLoading: isExportAction,
    onStart,
    onFinish,
    onError
  } = useLoading();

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
    handleChangeCustomer: handleChangeCoverageCustomer,
    toggleOpenDetail
  } = useCoverage();
  const {
    dqTechniques,
    dqLogTypes,
    isAction: isDQAction,
    handleFetchDataQuality,
    handleClearDataQuality
  } = useDataQuality();
  const {
    curatedBuckets,
    isAction: isCuratedAction,
    handleFetchCurated,
    handleClearCurated
  } = useCuratedCoverage();

  const [showDetection, setShowDetection] = useState<boolean>(true);
  const [showDataQuality, setShowDataQuality] = useState<boolean>(false);
  const [showCurated, setShowCurated] = useState<boolean>(false);
  const [filterAlerting, setFilterAlerting] = useState<boolean>(true);
  const [filterLive, setFilterLive] = useState<boolean>(true);
  const [selectedLogType, setSelectedLogType] = useState<string>('');

  const isCoverageReady = !isLoading && !isValidating && !!coverage?.tactics;
  const isAction = isExportAction || isDQAction || isCuratedAction;

  const filterAll = filterAlerting && filterLive;
  const hasAlertingBucket = Object.keys(curatedBuckets.alerting).length > 0;
  const hasLiveBucket = Object.keys(curatedBuckets.live).length > 0;
  const hasAllBucket = Object.keys(curatedBuckets.all).length > 0;

  const curatedCounts: Record<string, number> = {};
  if (showCurated) {
    const addBucket = (bucket: Record<string, number>): void => {
      for (const code in bucket) {
        curatedCounts[code] = (curatedCounts[code] ?? 0) + bucket[code];
      }
    };
    if (filterAlerting) addBucket(curatedBuckets.alerting);
    if (filterLive) addBucket(curatedBuckets.live);
    if (filterAll) addBucket(curatedBuckets.all);
  }

  const displayTactics =
    showCurated && coverage?.tactics
      ? mergeCuratedCoverage(coverage.tactics, curatedCounts)
      : coverage?.tactics;

  const variant: 'detection' | 'data-quality' = showDetection
    ? 'detection'
    : 'data-quality';
  const activeDQTechniques = showDataQuality ? dqTechniques : [];
  const isCombined = showDetection && showDataQuality;

  const exportFileName = isCombined
    ? 'detection_data_quality_coverage'
    : showDetection
      ? 'detection_coverage'
      : 'data_quality_coverage';
  const exportLabel = isCombined
    ? 'Detection with Data Quality'
    : showDetection
      ? 'Detection'
      : 'Data Quality';

  const isExportDisabled =
    !isCoverageReady ||
    isAction ||
    (showDataQuality && (!selectedCustomer || dqTechniques.length === 0));

  const handleExportImage = async (): Promise<void> => {
    onStart(`Exporting ${exportLabel} coverage. Please wait...`);
    try {
      await exportElementAsImage({
        elementId: 'export',
        fileName: exportFileName,
        containerId: 'export-container'
      });
      onFinish(`${exportLabel} coverage has been exported.`);
    } catch (error) {
      onError(`${exportLabel} coverage could not be exported.`);
      console.error(error);
    }
  };

  const handleChangeCustomer = async (
    event: SelectChangeEvent
  ): Promise<void> => {
    handleChangeCoverageCustomer(event);
    const customerId = event.target.value;
    setSelectedLogType('');

    if (!customerId) {
      setShowCurated(false);
      setFilterAlerting(true);
      setFilterLive(true);
      handleClearCurated();
      setShowDataQuality(false);
      handleClearDataQuality();
      return;
    }

    if (showCurated) {
      setFilterAlerting(true);
      setFilterLive(true);
      await handleFetchCurated(customerId);
    }
    if (showDataQuality) await handleFetchDataQuality(customerId);
  };

  const handleChangeLogType = async (
    event: SelectChangeEvent
  ): Promise<void> => {
    const logType = event.target.value;
    setSelectedLogType(logType);
    if (selectedCustomer)
      await handleFetchDataQuality(selectedCustomer, logType || undefined);
  };

  const handleToggleDetection = (): void => {
    if (showDetection && !showDataQuality) return;
    setShowDetection((previous: boolean): boolean => !previous);
  };

  const handleToggleDataQuality = async (): Promise<void> => {
    const next = !showDataQuality;
    if (!next && !showDetection) return;
    setShowDataQuality(next);
    if (next) {
      if (selectedCustomer)
        await handleFetchDataQuality(
          selectedCustomer,
          selectedLogType || undefined
        );
    } else {
      setSelectedLogType('');
      handleClearDataQuality();
    }
  };

  const handleToggleCurated = async (): Promise<void> => {
    const next = !showCurated;
    setShowCurated(next);
    setFilterAlerting(true);
    setFilterLive(true);
    if (next) {
      if (selectedCustomer) await handleFetchCurated(selectedCustomer);
    } else {
      handleClearCurated();
    }
  };

  const handleToggleCuratedAll = (): void => {
    const next = !filterAll;
    setFilterAlerting(next);
    setFilterLive(next);
  };

  const renderContent = (): ReactElement => {
    if (!isCoverageReady || isDQAction) return <SkeletonHeatmap />;

    if (variant === 'data-quality' && !selectedCustomer) {
      return (
        <Typography color="text.secondary" className="py-8 text-center">
          Select a customer to view data quality coverage.
        </Typography>
      );
    }

    const showBothLegends = isCombined && dqTechniques.length > 0;

    return (
      <Box className="relative mt-6 overflow-x-auto" id="export-container">
        <Box id="export">
          {showBothLegends ? (
            <Box className="space-y-1">
              <HeatMapLegend
                tactics={displayTactics!}
                isDataQuality
                dqTechniques={activeDQTechniques}
              />
              <HeatMapLegend tactics={displayTactics!} />
            </Box>
          ) : (
            <HeatMapLegend
              tactics={displayTactics!}
              isDataQuality={variant === 'data-quality'}
              dqTechniques={activeDQTechniques}
            />
          )}
          <HeatmapView
            tactics={displayTactics!}
            isOpenDetail={isOpenDetail}
            toggleOpenDetail={toggleOpenDetail}
            variant={variant}
            dqTechniques={activeDQTechniques}
          />
        </Box>
      </Box>
    );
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
          onClick={(): void => router.push('/demc/use-case/coverage')}
        >
          Coverage
        </Box>
        <Box className="text-sm font-bold"><T>Export View</T></Box>
      </Breadcrumbs>
      <Box className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
        <FormGroup row>
          <FormControlLabel
            control={
              <Switch
                checked={showDetection}
                onChange={handleToggleDetection}
              />
            }
            label="Detection"
          />
          <FormControlLabel
            control={
              <Switch
                checked={showDataQuality}
                onChange={handleToggleDataQuality}
                disabled={!selectedCustomer}
              />
            }
            label="Data Quality"
          />
          <FormControlLabel
            control={
              <Switch
                checked={showCurated}
                onChange={handleToggleCurated}
                disabled={!selectedCustomer}
              />
            }
            label="Include Curated Detection"
          />
        </FormGroup>
        <CustomButton
          label="Export"
          fullWidth={false}
          startIcon={<ExportIcon />}
          isLoading={isAction}
          isDisable={isExportDisabled}
          handleAction={handleExportImage}
        />
      </Box>
      {showCurated && (
        <FormGroup row>
          <FormControlLabel
            control={
              <Switch
                checked={filterAll}
                onChange={handleToggleCuratedAll}
                disabled={isCuratedAction || !hasAllBucket}
              />
            }
            label="All"
          />
          <FormControlLabel
            control={
              <Switch
                checked={filterAlerting}
                onChange={(): void =>
                  setFilterAlerting((previous: boolean): boolean => !previous)
                }
                disabled={isCuratedAction || !hasAlertingBucket}
              />
            }
            label="Alerting"
          />
          <FormControlLabel
            control={
              <Switch
                checked={filterLive}
                onChange={(): void =>
                  setFilterLive((previous: boolean): boolean => !previous)
                }
                disabled={isCuratedAction || !hasLiveBucket}
              />
            }
            label="Live Mode"
          />
        </FormGroup>
      )}
      <CoverageSelect
        tools={tools!}
        customers={customers!}
        selectedTool={selectedTool}
        selectedCustomer={selectedCustomer}
        isLoadingFilterTools={isLoadingFilterTools}
        isLoadingFilterCustomers={isLoadingFilterCustomers}
        handleChangeTool={handleChangeTool}
        handleChangeCustomer={handleChangeCustomer}
        alwaysShowCustomer
      />
      {showDataQuality && (
        <CustomSelect
          label="Log Type"
          name="logType"
          value={selectedLogType}
          isLoading={!selectedCustomer || isDQAction}
          handleAction={handleChangeLogType}
          items={[
            <MenuItem key="all" value="">
              All
            </MenuItem>,
            ...dqLogTypes.map((logType: string): ReactElement => (
              <MenuItem key={logType} value={logType}>
                {logType}
              </MenuItem>
            ))
          ]}
        />
      )}
      {renderContent()}
    </Box>
  );
}
