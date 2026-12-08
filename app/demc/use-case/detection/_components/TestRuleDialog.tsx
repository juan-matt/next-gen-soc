'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomDatePicker from '@/components/custom/CustomDatePicker';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTextField from '@/components/custom/CustomTextField';
import {
  IKeyValue,
  IRuleBacktest,
  IRuleBacktestStats,
  IRuleTestDetection
} from '@/interfaces/core';
import {
  Close as CloseIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  PlayArrow as RunTestIcon,
  Save as SaveIcon
} from '@mui/icons-material';
import {
  Box,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  MenuItem,
  SelectChangeEvent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableSortLabel
} from '@mui/material';
import { BarChart } from '@mui/x-charts/BarChart';
import { Dayjs } from 'dayjs';
import {
  ChangeEvent,
  Fragment,
  ReactElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

interface ITimeRangeOption {
  label: string;
  value: string;
}

interface IBucketSizeOption {
  label: string;
  ms: number;
}

const TIME_RANGE_OPTIONS: ITimeRangeOption[] = [
  { label: 'Last 1 Hour', value: '1' },
  { label: 'Last 6 Hours', value: '6' },
  { label: 'Last 12 Hours', value: '12' },
  { label: 'Last 24 Hours', value: '24' },
  { label: 'Last 3 Days', value: '72' },
  { label: 'Last 7 Days', value: '168' },
  { label: 'Last 14 Days', value: '336' },
  { label: 'Custom Range', value: 'custom' }
];
const DEFAULT_TIME_RANGE_VALUE: string = '336';
const CHART_COLOR: string = '#a03a6b';
const MINUTE_MS: number = 60 * 1000;
const HOUR_MS: number = 60 * 60 * 1000;
const DAY_MS: number = 24 * HOUR_MS;
const BUCKET_SIZE_OPTIONS: IBucketSizeOption[] = [
  { label: '15 Minutes', ms: 15 * 60 * 1000 },
  { label: '30 Minutes', ms: 30 * 60 * 1000 },
  { label: '1 Hour', ms: HOUR_MS },
  { label: '2 Hours', ms: 2 * HOUR_MS },
  { label: '3 Hours', ms: 3 * HOUR_MS },
  { label: '6 Hours', ms: 6 * HOUR_MS },
  { label: '12 Hours', ms: 12 * HOUR_MS },
  { label: '1 Day', ms: DAY_MS }
];
const MIN_CHART_BUCKET_COUNT: number = 4;
const MAX_CHART_BUCKET_COUNT: number = 96;
const TARGET_CHART_BUCKET_COUNT: number = 24;

const getBucketSizeOptions = (durationMs: number): IBucketSizeOption[] =>
  BUCKET_SIZE_OPTIONS.filter((option: IBucketSizeOption): boolean => {
    const bucketCount = durationMs / option.ms;
    return (
      bucketCount >= MIN_CHART_BUCKET_COUNT &&
      bucketCount <= MAX_CHART_BUCKET_COUNT
    );
  });

const getDefaultBucketSizeMs = (durationMs: number): number => {
  const options = getBucketSizeOptions(durationMs);
  if (options.length === 0) return HOUR_MS;
  return options.reduce(
    (best: IBucketSizeOption, option: IBucketSizeOption): IBucketSizeOption =>
      Math.abs(durationMs / option.ms - TARGET_CHART_BUCKET_COUNT) <
      Math.abs(durationMs / best.ms - TARGET_CHART_BUCKET_COUNT)
        ? option
        : best
  ).ms;
};

const roundToNearestHour = (date: Date): Date => {
  const rounded = new Date(date);
  rounded.setMinutes(0, 0, 0);
  if (date.getMinutes() >= 30) {
    rounded.setTime(rounded.getTime() + HOUR_MS);
  }
  return rounded.getTime() > date.getTime()
    ? new Date(rounded.getTime() - HOUR_MS)
    : rounded;
};

const formatBucketLabel = (date: Date, isDayBucket: boolean): string => {
  const day = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit'
  });
  if (isDayBucket) return day;
  const time = date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit'
  });
  return `${day}\n${time}`;
};

const formatKeyValues = (keyValues?: IKeyValue[] | null): string =>
  (keyValues ?? [])
    .map(
      (keyValue: IKeyValue): string =>
        `${keyValue.key ?? ''}: ${keyValue.value ?? ''}`
    )
    .join(', ');

interface ITestedRange {
  startTime: Date;
  endTime: Date;
}

type TRuleVariant = 'proposed' | 'existing';

const computeBacktestStats = (
  detections: IRuleTestDetection[],
  testedRange: ITestedRange
): Omit<IRuleBacktestStats, 'chartImage'> => {
  const days = Math.max(
    1,
    (testedRange.endTime.getTime() - testedRange.startTime.getTime()) / DAY_MS
  );
  const countsPerDay = detections.reduce(
    (
      accumulator: Record<string, number>,
      detection: IRuleTestDetection
    ): Record<string, number> => {
      if (!detection.startTime) return accumulator;
      const detectionDate = new Date(detection.startTime);
      if (isNaN(detectionDate.getTime())) return accumulator;
      const key = detectionDate.toLocaleDateString('en-GB');
      return { ...accumulator, [key]: (accumulator[key] ?? 0) + 1 };
    },
    {}
  );
  return {
    totalDetection: detections.length,
    averagePerDay: Math.round((detections.length / days) * 100) / 100,
    peakPerDay: Object.values(countsPerDay).reduce(
      (max: number, count: number): number => Math.max(max, count),
      0
    )
  };
};

const CHART_EXPORT_SCALE = 2;
const CHART_EXPORT_DELAY_MS = 300;
const CHART_STYLE_PROPERTIES: string[] = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'opacity',
  'font-size',
  'font-family',
  'font-weight',
  'text-anchor',
  'dominant-baseline'
];

const inlineComputedStyles = (
  source: SVGSVGElement,
  target: SVGSVGElement
): void => {
  const sourceElements = [source, ...Array.from(source.querySelectorAll('*'))];
  const targetElements = [target, ...Array.from(target.querySelectorAll('*'))];
  sourceElements.forEach((element: Element, index: number): void => {
    const targetElement = targetElements[index];
    if (
      !(targetElement instanceof SVGElement) &&
      !(targetElement instanceof HTMLElement)
    ) {
      return;
    }
    const computed = window.getComputedStyle(element);
    CHART_STYLE_PROPERTIES.forEach((property: string): void => {
      const value = computed.getPropertyValue(property);
      if (value) targetElement.style.setProperty(property, value);
    });
  });
};

const chartToPngDataUrl = async (
  container: HTMLElement | null
): Promise<string | null> => {
  const svg = container?.querySelector('svg');
  if (!svg) return null;
  try {
    const width = svg.clientWidth || svg.viewBox.baseVal.width || 800;
    const height = svg.clientHeight || svg.viewBox.baseVal.height || 300;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    inlineComputedStyles(svg, clone);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    const svgData = new XMLSerializer().serializeToString(clone);
    const image = new Image();
    await new Promise<void>((resolve, reject): void => {
      image.onload = (): void => resolve();
      image.onerror = (): void =>
        reject(new Error('Failed to render chart image.'));
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgData)}`;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width * CHART_EXPORT_SCALE;
    canvas.height = height * CHART_EXPORT_SCALE;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(CHART_EXPORT_SCALE, CHART_EXPORT_SCALE);
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
};

interface RuleTestResultPanelProps {
  title?: string;
  name: string;
  detections: IRuleTestDetection[];
  testedRange: ITestedRange;
  bucketSizeMs: number;
  onChartImage?: (dataUrl: string | null) => void;
}

function RuleTestResultPanel(props: RuleTestResultPanelProps): ReactElement {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(
    new Set()
  );
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  const handleToggleRow = (key: string): void => {
    setExpandedRowKeys((prevState: Set<string>): Set<string> => {
      const next = new Set(prevState);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const { bucketLabels, bucketCounts } = useMemo((): {
    bucketLabels: string[];
    bucketCounts: number[];
  } => {
    const rangeStartMs = props.testedRange.startTime.getTime();
    const rangeEndMs = props.testedRange.endTime.getTime();

    const localMidnight = new Date(rangeStartMs);
    localMidnight.setHours(0, 0, 0, 0);
    const alignedStartMs =
      localMidnight.getTime() +
      Math.floor(
        (rangeStartMs - localMidnight.getTime()) / props.bucketSizeMs
      ) *
        props.bucketSizeMs;
    const bucketCount = Math.max(
      1,
      Math.ceil((rangeEndMs - alignedStartMs) / props.bucketSizeMs)
    );
    const isDayBucket = props.bucketSizeMs >= DAY_MS;

    const labels = Array.from(
      { length: bucketCount },
      (_: unknown, index: number): string =>
        formatBucketLabel(
          new Date(alignedStartMs + index * props.bucketSizeMs),
          isDayBucket
        )
    );
    const counts = props.detections.reduce(
      (accumulator: number[], detection: IRuleTestDetection): number[] => {
        if (!detection.startTime) return accumulator;
        const detectionMs = new Date(detection.startTime).getTime();
        if (isNaN(detectionMs)) return accumulator;

        const index = Math.min(
          bucketCount - 1,
          Math.max(
            0,
            Math.floor((detectionMs - alignedStartMs) / props.bucketSizeMs)
          )
        );
        return accumulator.map((count: number, countIndex: number): number =>
          countIndex === index ? count + 1 : count
        );
      },
      Array.from({ length: bucketCount }, (): number => 0)
    );

    return { bucketLabels: labels, bucketCounts: counts };
  }, [props.detections, props.testedRange, props.bucketSizeMs]);

  const { onChartImage } = props;
  useEffect((): (() => void) | void => {
    if (!onChartImage) return;
    if (props.detections.length === 0) {
      onChartImage(null);
      return;
    }
    let isCancelled = false;
    const timer = setTimeout((): void => {
      void chartToPngDataUrl(chartContainerRef.current).then(
        (dataUrl: string | null): void => {
          if (!isCancelled) onChartImage(dataUrl);
        }
      );
    }, CHART_EXPORT_DELAY_MS);
    return (): void => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [onChartImage, props.detections, bucketLabels, bucketCounts]);

  const visibleDetections: IRuleTestDetection[] =
    useMemo((): IRuleTestDetection[] => {
      const query = searchQuery.trim().toLowerCase();
      const filtered = props.detections.filter(
        (detection: IRuleTestDetection): boolean => {
          if (!query) return true;
          const haystack = [
            detection.ruleName ?? '',
            detection.severity ?? '',
            detection.startTime ?? '',
            formatKeyValues(detection.detectionFields),
            formatKeyValues(detection.outcomes)
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(query);
        }
      );

      return [...filtered].sort(
        (left: IRuleTestDetection, right: IRuleTestDetection): number => {
          const leftMs = left.startTime
            ? new Date(left.startTime).getTime()
            : 0;
          const rightMs = right.startTime
            ? new Date(right.startTime).getTime()
            : 0;
          return sortDirection === 'asc' ? leftMs - rightMs : rightMs - leftMs;
        }
      );
    }, [props.detections, searchQuery, sortDirection]);

  const totalEvents: number = props.detections.reduce(
    (total: number, detection: IRuleTestDetection): number =>
      total + (detection.eventCount ?? 0),
    0
  );

  return (
    <Box
      className={
        props.title
          ? 'min-w-0 space-y-4 rounded-md border p-3'
          : 'min-w-0 space-y-4'
      }
      sx={props.title ? { borderColor: 'divider' } : undefined}
    >
      {props.title && (
        <Box className="font-semibold" sx={{ color: 'text.primary' }}>
          {props.title}
        </Box>
      )}
      <Box className="flex flex-wrap gap-2">
        <Chip
          label={`${props.detections.length} Detection${props.detections.length === 1 ? '' : 's'}`}
          size="small"
          color={props.detections.length > 0 ? 'warning' : 'success'}
          variant="outlined"
        />
        <Chip
          label={`${totalEvents} Event${totalEvents === 1 ? '' : 's'}`}
          size="small"
          variant="outlined"
        />
      </Box>
      {props.detections.length === 0 ? (
        <Box
          className="rounded-md border border-dashed p-4 text-center text-sm"
          sx={{ borderColor: 'divider', color: 'text.secondary' }}
        >
          No detections found within the selected time range.
        </Box>
      ) : (
        <>
          <Box>
            <Box
              className="text-sm font-semibold"
              sx={{ color: 'text.primary' }}
            >
              Detections Over Time
            </Box>
            <Box ref={chartContainerRef}>
              <BarChart
                skipAnimation
                height={300}
                hideLegend
                xAxis={[
                  {
                    scaleType: 'band',
                    data: bucketLabels,
                    tickLabelStyle: { fontSize: 10 }
                  }
                ]}
                yAxis={[{ tickMinStep: 1 }]}
                series={[
                  {
                    data: bucketCounts,
                    label: 'Detections',
                    color: CHART_COLOR
                  }
                ]}
                borderRadius={4}
              />
            </Box>
          </Box>
          <Box className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <Box
              className="text-sm font-semibold"
              sx={{ color: 'text.primary' }}
            >
              Detections ({visibleDetections.length})
            </Box>
            <Box className="w-full sm:w-64">
              <CustomTextField
                label="Search"
                name={`test_rule_search_${props.name}`}
                size="small"
                value={searchQuery}
                handleChange={(event: ChangeEvent<HTMLInputElement>): void =>
                  setSearchQuery(event.target.value)
                }
              />
            </Box>
          </Box>
          <Box className="overflow-x-auto">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" />
                  <TableCell sortDirection={sortDirection}>
                    <TableSortLabel
                      active
                      direction={sortDirection}
                      onClick={(): void =>
                        setSortDirection(
                          (prevState: 'asc' | 'desc'): 'asc' | 'desc' =>
                            prevState === 'asc' ? 'desc' : 'asc'
                        )
                      }
                    >
                      Time Window
                    </TableSortLabel>
                  </TableCell>
                  <TableCell>Detection Fields</TableCell>
                  <TableCell align="right">Events</TableCell>
                  <TableCell align="right">Risk Score</TableCell>
                  <TableCell>Severity</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {visibleDetections.map(
                  (
                    detection: IRuleTestDetection,
                    index: number
                  ): ReactElement => {
                    const rowKey = detection.id ?? `row-${index}`;
                    const isExpanded = expandedRowKeys.has(rowKey);

                    return (
                      <Fragment key={rowKey}>
                        <TableRow
                          hover
                          className="cursor-pointer"
                          onClick={(): void => handleToggleRow(rowKey)}
                        >
                          <TableCell padding="checkbox">
                            <IconButton size="small">
                              {isExpanded ? (
                                <ExpandLessIcon fontSize="small" />
                              ) : (
                                <ExpandMoreIcon fontSize="small" />
                              )}
                            </IconButton>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {detection.startTime
                              ? new Date(detection.startTime).toLocaleString(
                                  'en-GB'
                                )
                              : '-'}
                          </TableCell>
                          <TableCell>
                            <Box className="line-clamp-1 max-w-72">
                              {formatKeyValues(detection.detectionFields) ||
                                '-'}
                            </Box>
                          </TableCell>
                          <TableCell align="right">
                            {detection.eventCount ?? '-'}
                          </TableCell>
                          <TableCell align="right">
                            {detection.riskScore ?? '-'}
                          </TableCell>
                          <TableCell>{detection.severity ?? '-'}</TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell
                            colSpan={6}
                            sx={{
                              py: 0,
                              border: isExpanded ? undefined : 0
                            }}
                          >
                            <Collapse in={isExpanded} unmountOnExit>
                              <Box className="space-y-2 py-2 text-sm">
                                {(detection.detectionFields ?? []).length >
                                  0 && (
                                  <Box>
                                    <Box className="font-semibold">
                                      Detection Fields
                                    </Box>
                                    {detection.detectionFields!.map(
                                      (
                                        field: IKeyValue,
                                        fieldIndex: number
                                      ): ReactElement => (
                                        <Box
                                          key={`${rowKey}-field-${fieldIndex}`}
                                          className="break-all"
                                        >
                                          {field.key ?? '-'}:{' '}
                                          {field.value ?? '-'}
                                        </Box>
                                      )
                                    )}
                                  </Box>
                                )}
                                {(detection.outcomes ?? []).length > 0 && (
                                  <Box>
                                    <Box className="font-semibold">
                                      Outcomes
                                    </Box>
                                    {detection.outcomes!.map(
                                      (
                                        outcome: IKeyValue,
                                        outcomeIndex: number
                                      ): ReactElement => (
                                        <Box
                                          key={`${rowKey}-outcome-${outcomeIndex}`}
                                          className="break-all"
                                        >
                                          {outcome.key ?? '-'}:{' '}
                                          {outcome.value ?? '-'}
                                        </Box>
                                      )
                                    )}
                                  </Box>
                                )}
                              </Box>
                            </Collapse>
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    );
                  }
                )}
              </TableBody>
            </Table>
          </Box>
        </>
      )}
    </Box>
  );
}

interface TestRuleDialogProps {
  isOpenDialog: boolean;
  subtitle: string;
  customerId: string;
  detection: string;
  existingDetection?: string;
  isLoading: boolean;
  handleClose: () => void;
  handleTestDetailRule: (
    customerId: string,
    detection: string,
    startTime: Date,
    endTime: Date
  ) => Promise<{
    isSuccess: boolean;
    message: string;
    detections: IRuleTestDetection[];
    endTime?: string;
  }>;
  handleSave?: () => Promise<boolean>;
  handleBacktestResult?: (backtest: IRuleBacktest | null) => void;
}

export default function TestRuleDialog(
  props: TestRuleDialogProps
): ReactElement {
  const [rangeValue, setRangeValue] = useState<string>(
    DEFAULT_TIME_RANGE_VALUE
  );
  const isCustomRange = rangeValue === 'custom';
  const [customStartDate, setCustomStartDate] = useState<Date | null>(null);
  const [customEndDate, setCustomEndDate] = useState<Date | null>(null);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [detections, setDetections] = useState<IRuleTestDetection[] | null>(
    null
  );
  const [existingDetections, setExistingDetections] = useState<
    IRuleTestDetection[] | null
  >(null);
  const [isShowExisting, setIsShowExisting] = useState<boolean>(true);
  const [isShowProposed, setIsShowProposed] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [chartImages, setChartImages] = useState<
    Record<TRuleVariant, string | null>
  >({ proposed: null, existing: null });
  const [testedRange, setTestedRange] = useState<ITestedRange | null>(null);
  const [isRangeClamped, setIsRangeClamped] = useState<boolean>(false);
  const [bucketSizeMs, setBucketSizeMs] = useState<number>(HOUR_MS);

  const isCustomRangeInvalid =
    isCustomRange &&
    (!customStartDate ||
      !customEndDate ||
      customStartDate.getTime() >= customEndDate.getTime());

  const isCompareMode = (props.existingDetection ?? '').trim().length > 0;

  const resolveRequestedRange = (): ITestedRange => {
    if (isCustomRange) {
      const startTime = new Date(customStartDate!);
      startTime.setHours(0, 0, 0, 0);
      const endTime = new Date(customEndDate!);
      endTime.setHours(23, 59, 59, 999);
      return { startTime: startTime, endTime: endTime };
    }
    const endTime = roundToNearestHour(new Date());
    const startTime = new Date(
      endTime.getTime() - Number(rangeValue) * HOUR_MS
    );
    return { startTime: startTime, endTime: endTime };
  };

  const handleRunTest = async (): Promise<void> => {
    const { startTime, endTime } = resolveRequestedRange();

    setIsTesting(true);
    setDetections(null);
    setExistingDetections(null);
    setIsShowExisting(true);
    setIsShowProposed(true);
    setChartImages({ proposed: null, existing: null });
    try {
      const [proposedResult, existingResult] = await Promise.all([
        props.handleTestDetailRule(
          props.customerId,
          props.detection,
          startTime,
          endTime
        ),
        isCompareMode
          ? props.handleTestDetailRule(
              props.customerId,
              props.existingDetection!,
              startTime,
              endTime
            )
          : Promise.resolve(null)
      ]);
      if (
        proposedResult.isSuccess &&
        (!existingResult || existingResult.isSuccess)
      ) {
        const actualEndTime = proposedResult.endTime
          ? new Date(proposedResult.endTime)
          : endTime;
        setDetections(proposedResult.detections);
        setExistingDetections(
          existingResult ? existingResult.detections : null
        );
        setTestedRange({ startTime: startTime, endTime: actualEndTime });
        setIsRangeClamped(
          endTime.getTime() - actualEndTime.getTime() > MINUTE_MS
        );
        setBucketSizeMs(
          getDefaultBucketSizeMs(actualEndTime.getTime() - startTime.getTime())
        );
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleCloseDialog = (): void => {
    if (isTesting || isSaving) return;
    setDetections(null);
    setExistingDetections(null);
    setIsShowExisting(true);
    setIsShowProposed(true);
    setChartImages({ proposed: null, existing: null });
    setTestedRange(null);
    setIsRangeClamped(false);
    props.handleClose();
  };

  const handleProposedChartImage = useCallback(
    (dataUrl: string | null): void => {
      setChartImages(
        (
          prevState: Record<TRuleVariant, string | null>
        ): Record<TRuleVariant, string | null> =>
          prevState.proposed === dataUrl
            ? prevState
            : { ...prevState, proposed: dataUrl }
      );
    },
    []
  );
  const handleExistingChartImage = useCallback(
    (dataUrl: string | null): void => {
      setChartImages(
        (
          prevState: Record<TRuleVariant, string | null>
        ): Record<TRuleVariant, string | null> =>
          prevState.existing === dataUrl
            ? prevState
            : { ...prevState, existing: dataUrl }
      );
    },
    []
  );

  const { handleBacktestResult } = props;
  useEffect((): void => {
    if (!handleBacktestResult) return;
    if (!detections || !testedRange) {
      handleBacktestResult(null);
      return;
    }
    handleBacktestResult({
      detection: props.detection,
      timeRange: `${testedRange.startTime.toLocaleString('en-GB')} - ${testedRange.endTime.toLocaleString('en-GB')}`,
      proposed: {
        ...computeBacktestStats(detections, testedRange),
        chartImage: chartImages.proposed
      },
      existing: existingDetections
        ? {
            ...computeBacktestStats(existingDetections, testedRange),
            chartImage: chartImages.existing
          }
        : null
    });
  }, [
    handleBacktestResult,
    detections,
    existingDetections,
    testedRange,
    chartImages,
    props.detection
  ]);

  const handleToggleVariant = (variant: TRuleVariant): void => {
    if (variant === 'existing') {
      if (isShowExisting && !isShowProposed) return;
      setIsShowExisting((prevState: boolean): boolean => !prevState);
    } else {
      if (isShowProposed && !isShowExisting) return;
      setIsShowProposed((prevState: boolean): boolean => !prevState);
    }
  };

  const handleSaveDraft = async (): Promise<void> => {
    if (!props.handleSave || isSaving) return;
    setIsSaving(true);
    try {
      await props.handleSave();
    } finally {
      setIsSaving(false);
    }
  };

  const bucketSizeOptions: IBucketSizeOption[] = useMemo(
    (): IBucketSizeOption[] =>
      testedRange
        ? getBucketSizeOptions(
            testedRange.endTime.getTime() - testedRange.startTime.getTime()
          )
        : [],
    [testedRange]
  );

  const effectiveBucketSizeMs: number = useMemo((): number => {
    if (!testedRange) return bucketSizeMs;
    if (
      bucketSizeOptions.some(
        (option: IBucketSizeOption): boolean => option.ms === bucketSizeMs
      )
    ) {
      return bucketSizeMs;
    }
    return getDefaultBucketSizeMs(
      testedRange.endTime.getTime() - testedRange.startTime.getTime()
    );
  }, [testedRange, bucketSizeOptions, bucketSizeMs]);

  const hasCompareResults = isCompareMode && existingDetections !== null;
  const isSideBySide = hasCompareResults && isShowExisting && isShowProposed;
  const hasAnyVisibleDetections =
    (hasCompareResults &&
      isShowExisting &&
      (existingDetections?.length ?? 0) > 0) ||
    ((!hasCompareResults || isShowProposed) && (detections?.length ?? 0) > 0);

  return (
    <Dialog
      fullWidth
      maxWidth={isCompareMode ? 'xl' : 'md'}
      open={props.isOpenDialog}
      onClose={handleCloseDialog}
    >
      <IconButton
        onClick={handleCloseDialog}
        sx={{ position: 'absolute', top: 8, right: 8, color: 'grey.500' }}
      >
        <CloseIcon />
      </IconButton>
      <DialogTitle sx={{ pr: 6 }}>
        <Box>
          <Box>Test Customer Rule</Box>
          <Box className="text-sm">{props.subtitle}</Box>
        </Box>
      </DialogTitle>
      <DialogContent dividers>
        <Box className="space-y-4">
          <Box className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Box className="w-full sm:w-56">
              <CustomSelect
                label="Time Range"
                name="test_rule_time_range"
                size="small"
                value={rangeValue}
                isLoading={isTesting}
                isSort={false}
                handleAction={(event: SelectChangeEvent): void =>
                  setRangeValue(event.target.value)
                }
                items={TIME_RANGE_OPTIONS.map(
                  (option: ITimeRangeOption): ReactElement => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  )
                )}
              />
            </Box>
            {isCustomRange && (
              <>
                <Box className="w-full sm:w-48">
                  <CustomDatePicker
                    label="Start Date"
                    name="test_rule_start_date"
                    value={customStartDate}
                    onChange={(date: Dayjs | null): void =>
                      setCustomStartDate(date ? date.toDate() : null)
                    }
                  />
                </Box>
                <Box className="w-full sm:w-48">
                  <CustomDatePicker
                    label="End Date"
                    name="test_rule_end_date"
                    value={customEndDate}
                    onChange={(date: Dayjs | null): void =>
                      setCustomEndDate(date ? date.toDate() : null)
                    }
                  />
                </Box>
              </>
            )}
            <Box>
              <CustomButton
                label="Run Test"
                fullWidth={false}
                color="primary"
                startIcon={<RunTestIcon />}
                isLoading={isTesting || props.isLoading}
                isDisable={isCustomRangeInvalid}
                handleAction={handleRunTest}
              />
            </Box>
          </Box>
          {isTesting && (
            <Box className="space-y-2">
              <LinearProgress />
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                Testing rule against Google SecOps data. This may take a few
                minutes...
              </Box>
            </Box>
          )}
          {!isTesting && detections !== null && (
            <>
              {hasCompareResults && (
                <Box className="flex flex-wrap gap-2">
                  <CustomButton
                    label={`Existing Rule (${existingDetections!.length})`}
                    fullWidth={false}
                    variant={isShowExisting ? 'contained' : 'outlined'}
                    handleAction={(): void => handleToggleVariant('existing')}
                  />
                  <CustomButton
                    label={`Proposed Rule (${detections.length})`}
                    fullWidth={false}
                    variant={isShowProposed ? 'contained' : 'outlined'}
                    handleAction={(): void => handleToggleVariant('proposed')}
                  />
                </Box>
              )}
              {testedRange && (
                <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                  Test range was adjusted to the nearest hour:{' '}
                  {testedRange.startTime.toLocaleString('en-GB')} -{' '}
                  {testedRange.endTime.toLocaleString('en-GB')}.
                  {isRangeClamped &&
                    ' Google SecOps data is only available up to the end time above.'}
                </Box>
              )}
              {bucketSizeOptions.length > 0 && hasAnyVisibleDetections && (
                <Box className="flex justify-end">
                  <Box className="w-40">
                    <CustomSelect
                      label="Group By"
                      name="test_rule_group_by"
                      size="small"
                      value={String(effectiveBucketSizeMs)}
                      isSort={false}
                      handleAction={(event: SelectChangeEvent): void =>
                        setBucketSizeMs(Number(event.target.value))
                      }
                      items={bucketSizeOptions.map(
                        (option: IBucketSizeOption): ReactElement => (
                          <MenuItem key={option.ms} value={String(option.ms)}>
                            {option.label}
                          </MenuItem>
                        )
                      )}
                    />
                  </Box>
                </Box>
              )}
              {testedRange && (
                <Box
                  className={
                    isSideBySide ? 'grid gap-4 lg:grid-cols-2' : undefined
                  }
                >
                  {hasCompareResults && isShowExisting && (
                    <RuleTestResultPanel
                      title="Existing Rule"
                      name="existing"
                      detections={existingDetections!}
                      testedRange={testedRange}
                      bucketSizeMs={effectiveBucketSizeMs}
                      onChartImage={handleExistingChartImage}
                    />
                  )}
                  {(!hasCompareResults || isShowProposed) && (
                    <RuleTestResultPanel
                      title={hasCompareResults ? 'Proposed Rule' : undefined}
                      name="proposed"
                      detections={detections}
                      testedRange={testedRange}
                      bucketSizeMs={effectiveBucketSizeMs}
                      onChartImage={handleProposedChartImage}
                    />
                  )}
                </Box>
              )}
            </>
          )}
        </Box>
      </DialogContent>
      {props.handleSave && (
        <DialogActions>
          <CustomButton
            label="Save Draft"
            fullWidth={false}
            color="primary"
            startIcon={<SaveIcon />}
            isLoading={props.isLoading || isSaving}
            isDisable={isTesting || detections === null}
            handleAction={handleSaveDraft}
          />
        </DialogActions>
      )}
    </Dialog>
  );
}
