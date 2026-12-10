'use client';

import SecopsSyncPanel from '@/components/use-case/SecopsSyncPanel';
import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomConflictDialog from '@/components/custom/CustomConflictDialog';
import CustomSelect from '@/components/custom/CustomSelect';
import useCustomer from '@/hooks/useCustomer';
import useUseCase from '@/hooks/useUseCase';
import { ICustomer, ISyncChronicleConflict, IUseCase } from '@/interfaces/core';
import { parseYaraL } from '@/utils/parser';
import {
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  NavigateNext as NavigateNextIcon,
  OpenInNew as OpenInNewIcon,
  Sync as SyncIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Chip,
  Collapse,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  SelectChangeEvent,
  Tooltip
} from '@mui/material';
import { useRouter, useSearchParams } from 'next/navigation';
import { ReactElement, Suspense, useEffect, useMemo, useState } from 'react';

interface SyncRuleCardProps {
  item: ISyncChronicleConflict;
  expandedKeys: Set<string>;
  onToggle: (key: string) => void;
  content: string;
  chipLabel?: string;
  action?: ReactElement;
}

function SyncRuleCard({
  item,
  expandedKeys,
  onToggle,
  content,
  chipLabel,
  action
}: SyncRuleCardProps): ReactElement {
  const key = `${item.customerId}::${item.detailRuleId ?? item.chronicleResourceName}`;
  const isExpanded = expandedKeys.has(key);

  return (
    <Paper key={key} variant="outlined" className="p-2">
      <Box className="flex items-center justify-between gap-2">
        <Box className="flex items-center gap-2">
          <Box className="text-sm font-medium">{item.ruleName}</Box>
          {chipLabel && (
            <Chip
              label={chipLabel}
              size="small"
              color="warning"
              variant="outlined"
            />
          )}
        </Box>
        <IconButton size="small" onClick={(): void => onToggle(key)}>
          {isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
        </IconButton>
      </Box>
      <Collapse in={isExpanded} unmountOnExit>
        <Divider className="my-2" />
        <Box
          component="pre"
          className="max-h-96 overflow-auto rounded bg-gray-50 p-2 dark:bg-white/5 text-xs break-all whitespace-pre-wrap"
        >
          {content}
        </Box>
        {action && <Box className="mt-2 flex justify-end">{action}</Box>}
      </Collapse>
    </Paper>
  );
}

function UseCaseDetectionSyncGSOPageContent(): ReactElement {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCustomerId = searchParams?.get('customerId') ?? '';

  const { customers = [], isLoading: isLoadingCustomers } = useCustomer({
    isFetch: true
  });
  const {
    useCases = [],
    isLoading,
    isValidating,
    isAction,
    handleSyncDetailRuleChronicle
  } = useUseCase({ fetchAll: true });

  const [isShowConflictChronicleDialog, setIsShowConflictChronicleDialog] =
    useState<boolean>(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const [pendingChronicleOverrides, setPendingChronicleOverrides] = useState<
    string[]
  >([]);
  const [chronicleConflicts, setChronicleConflicts] = useState<
    ISyncChronicleConflict[]
  >([]);
  const [chronicleMissing, setChronicleMissing] = useState<
    ISyncChronicleConflict[]
  >([]);
  const [chroniclePending, setChroniclePending] = useState<
    ISyncChronicleConflict[]
  >([]);
  const [chronicleOver, setChronicleOver] = useState<ISyncChronicleConflict[]>(
    []
  );
  const [expandedMissingKeys, setExpandedMissingKeys] = useState<Set<string>>(
    new Set()
  );
  const [chronicleConflictIndex, setChronicleConflictIndex] =
    useState<number>(0);
  const currentChronicleConflict: ISyncChronicleConflict | undefined =
    chronicleConflicts[chronicleConflictIndex];

  useEffect((): void => {
    if (!initialCustomerId || selectedCustomerId) return;
    if (
      customers?.some(
        (customer: ICustomer): boolean => customer.id === initialCustomerId
      )
    ) {
      setSelectedCustomerId(initialCustomerId);
    }
  }, [customers, initialCustomerId, selectedCustomerId]);

  const handleChangeCustomer = (event: SelectChangeEvent): void => {
    setSelectedCustomerId(event.target.value);
    setPendingChronicleOverrides([]);
    setChronicleConflicts([]);
    setChronicleMissing([]);
    setChroniclePending([]);
    setChronicleOver([]);
    setChronicleConflictIndex(0);
    setHasFetched(false);
  };

  const handleSyncChronicle = async (): Promise<void> => {
    const { items } = await handleSyncDetailRuleChronicle(
      selectedCustomerId || undefined
    );
    const conflicts = items.filter(
      (item: ISyncChronicleConflict): boolean => item.type === 'conflict'
    );
    const missing = items.filter(
      (item: ISyncChronicleConflict): boolean => item.type === 'missing'
    );
    const pending = items.filter(
      (item: ISyncChronicleConflict): boolean => item.type === 'pending'
    );
    const over = items.filter(
      (item: ISyncChronicleConflict): boolean => item.type === 'over'
    );

    if (conflicts.length > 0) {
      setIsShowConflictChronicleDialog(true);
    }
    setPendingChronicleOverrides([]);
    setChronicleConflicts(conflicts);
    setChronicleMissing(missing);
    setChroniclePending(pending);
    setChronicleOver(over);
    setChronicleConflictIndex(0);
    setHasFetched(true);
  };
  const handleCloseConflictDialog = async (): Promise<void> => {
    setIsShowConflictChronicleDialog(false);
    if (pendingChronicleOverrides.length > 0) {
      await handleSyncDetailRuleChronicle(
        selectedCustomerId || undefined,
        pendingChronicleOverrides
      );
    }
  };

  const handleConflictChronicle = async (
    choice: 'left' | 'right'
  ): Promise<void> => {
    const conflict = chronicleConflicts[chronicleConflictIndex];
    const newOverrides =
      choice === 'left'
        ? [...pendingChronicleOverrides, conflict.detailRuleId!]
        : pendingChronicleOverrides;
    if (chronicleConflictIndex + 1 < chronicleConflicts.length) {
      setPendingChronicleOverrides(newOverrides);
      setChronicleConflictIndex((prevState: number): number => prevState + 1);
    } else {
      if (newOverrides.length > 0) {
        await handleSyncDetailRuleChronicle(
          selectedCustomerId || undefined,
          newOverrides
        );
      }
      setPendingChronicleOverrides([]);
      setChronicleConflicts([]);
    }
  };

  const handleToggleMissingKey = (key: string): void => {
    setExpandedMissingKeys((prevState: Set<string>): Set<string> => {
      const next = new Set(prevState);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const handleOpenMissingRule = (item: ISyncChronicleConflict): void => {
    const normalize = (value: string | null | undefined): string =>
      (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const existingUseCase = (useCases ?? []).find(
      (useCase: IUseCase): boolean =>
        !useCase.deletedAt &&
        normalize(useCase.name) === normalize(item.ruleName)
    );
    if (existingUseCase) {
      const detailParams = new URLSearchParams({ tab: '2' });
      if (item.customerId) detailParams.set('customerId', item.customerId);
      window.open(
        `/demc/use-case/detection/${existingUseCase.id}?${detailParams.toString()}`,
        '_blank'
      );
    } else {
      const upsertParams = new URLSearchParams();
      if (item.ruleName) {
        upsertParams.set('name', item.ruleName);
      }
      if (item.chronicleResourceName) {
        upsertParams.set('chronicleResourceName', item.chronicleResourceName);
      }
      if (item.customerId) {
        upsertParams.set('customerId', item.customerId);
      }

      const ruleText: string | null | undefined = item.remoteRule?.text;
      if (ruleText) {
        const parsed = parseYaraL(ruleText);
        if (parsed.description) {
          upsertParams.set('description', parsed.description);
        }
        if (parsed.classification) {
          upsertParams.set('classification', parsed.classification);
        }
        if (parsed.severity) {
          upsertParams.set('severity', parsed.severity);
        }
        if (parsed.riskScore !== undefined) {
          upsertParams.set('riskScore', String(parsed.riskScore));
        }
        if (parsed.cyberKillChainIdentifiers?.length) {
          upsertParams.set(
            'categoryIdentifiers',
            parsed.cyberKillChainIdentifiers.join(',')
          );
        }
        if (parsed.techniqueCodes?.length) {
          upsertParams.set('techniqueCodes', parsed.techniqueCodes.join(','));
        }
      }
      if (ruleText) {
        upsertParams.set('ruleText', ruleText);
      }
      window.open(
        `/demc/use-case/detection/provision?${upsertParams.toString()}`,
        '_blank'
      );
    }
  };

  const getSyncKey = (item: ISyncChronicleConflict): string =>
    `${item.customerId}::${item.detailRuleId ?? item.chronicleResourceName}`;

  const { missingKeys, pendingKeys, overKeys } = useMemo(
    (): {
      missingKeys: string[];
      pendingKeys: string[];
      overKeys: string[];
    } => ({
      missingKeys: chronicleMissing.map(getSyncKey),
      pendingKeys: chroniclePending.map(getSyncKey),
      overKeys: chronicleOver
        .filter(
          (item: ISyncChronicleConflict): boolean =>
            !!item.localRule?.detection || !!item.localRule?.detectionDraft
        )
        .map(getSyncKey)
    }),
    [chronicleMissing, chroniclePending, chronicleOver]
  );

  const isGroupOpen = (keys: string[]): boolean =>
    keys.length > 0 &&
    keys.every((key: string): boolean => expandedMissingKeys.has(key));

  const allSyncKeys = [...missingKeys, ...pendingKeys, ...overKeys];
  const isMissingOpen = isGroupOpen(missingKeys);
  const isPendingOpen = isGroupOpen(pendingKeys);
  const isOverOpen = isGroupOpen(overKeys);
  const isAllSyncOpen = isGroupOpen(allSyncKeys);

  const handleBulkToggleSync = (
    target: 'all' | 'missing' | 'pending' | 'over'
  ): void => {
    const keys =
      target === 'missing'
        ? missingKeys
        : target === 'pending'
          ? pendingKeys
          : target === 'over'
            ? overKeys
            : allSyncKeys;
    setExpandedMissingKeys((prevState: Set<string>): Set<string> => {
      const next = new Set(prevState);
      const allOpen =
        keys.length > 0 && keys.every((key: string): boolean => next.has(key));
      keys.forEach((key: string): void => {
        if (allOpen) {
          next.delete(key);
        } else {
          next.add(key);
        }
      });
      return next;
    });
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
        <Box className="text-sm font-bold"><T>Google SecOps Sync</T></Box>
      </Breadcrumbs>
      <Box className="my-4 flex items-center gap-2">
        <Box className="flex-1">
          <CustomSelect
            label="Customers"
            name="customer"
            value={selectedCustomerId}
            isLoading={isLoading || isLoadingCustomers}
            handleAction={handleChangeCustomer}
            items={customers!
              .filter((customer: ICustomer): boolean => !customer.isDataRBAC)
              .map((customer: ICustomer): ReactElement => (
                <MenuItem key={customer.id} value={customer.id!}>
                  {customer.name}
                </MenuItem>
              ))}
          />
        </Box>
        <Box className="flex h-14 items-stretch">
          <Tooltip title="Sync">
            <span className="flex h-full">
              <CustomButton
                label=""
                fullWidth={false}
                color="secondary"
                isDisable={
                  isLoading || isValidating || isAction || !selectedCustomerId
                }
                startIcon={<SyncIcon />}
                handleAction={handleSyncChronicle}
              />
            </span>
          </Tooltip>
        </Box>
      </Box>
      <SecopsSyncPanel
        customerId={selectedCustomerId}
        customerName={(customers ?? []).find((customer: ICustomer): boolean => customer.id === selectedCustomerId)?.name ?? ''}
        onImported={(): void => {
          void handleSyncChronicle();
        }}
      />
      {hasFetched &&
        chronicleConflicts.length === 0 &&
        chronicleMissing.length === 0 &&
        chroniclePending.length === 0 &&
        chronicleOver.length === 0 && (
          <Paper variant="outlined" className="p-4">
            <Box className="text-sm">
              All detection rules for the selected customer are up to date with
              the Google SecOps instance.
            </Box>
          </Paper>
        )}
      {isShowConflictChronicleDialog && currentChronicleConflict && (
        <CustomConflictDialog
          title="from Google SecOps"
          path={currentChronicleConflict.chronicleResourceName}
          leftLabel="Google SecOps"
          rightLabel="Local"
          leftContent={currentChronicleConflict.remoteRule?.text ?? ''}
          rightContent={currentChronicleConflict.localRule?.detection ?? ''}
          conflictIndex={chronicleConflictIndex}
          conflictsLength={chronicleConflicts.length}
          isLoading={isLoading}
          handleClose={handleCloseConflictDialog}
          handleAction={handleConflictChronicle}
        />
      )}
      {chronicleConflicts.length === 0 &&
        (chronicleMissing.length > 0 ||
          chroniclePending.length > 0 ||
          chronicleOver.length > 0) && (
          <Paper variant="outlined" className="space-y-4 p-4">
            {chronicleMissing.length > 0 && (
              <Box>
                <Box className="flex flex-wrap justify-end gap-2">
                  <CustomButton
                    label="All"
                    fullWidth={false}
                    variant={isAllSyncOpen ? 'contained' : 'outlined'}
                    startIcon={
                      isAllSyncOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />
                    }
                    handleAction={(): void => handleBulkToggleSync('all')}
                  />
                  <CustomButton
                    label="Missing"
                    fullWidth={false}
                    variant={isMissingOpen ? 'contained' : 'outlined'}
                    isDisable={missingKeys.length === 0}
                    startIcon={
                      isMissingOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />
                    }
                    handleAction={(): void => handleBulkToggleSync('missing')}
                  />
                </Box>
                <Box className="font-bold">Missing Rules</Box>
                <Box className="mb-3 text-sm">
                  The following detection exist in the Google SecOps instance
                  but have not yet been added locally. Expand a rule to view its
                  content, then click &quot;Open&quot; to create it manually in
                  a new tab.
                </Box>
                <Box className="space-y-2">
                  {chronicleMissing.map(
                    (item: ISyncChronicleConflict): ReactElement => (
                      <SyncRuleCard
                        key={`${item.customerId}::${item.chronicleResourceName}`}
                        item={item}
                        expandedKeys={expandedMissingKeys}
                        onToggle={handleToggleMissingKey}
                        content={item.remoteRule?.text ?? '(empty rule text)'}
                        action={
                          <CustomButton
                            label="Open"
                            fullWidth={false}
                            variant="outlined"
                            startIcon={<OpenInNewIcon />}
                            handleAction={(): void =>
                              handleOpenMissingRule(item)
                            }
                          />
                        }
                      />
                    )
                  )}
                </Box>
              </Box>
            )}
            {chroniclePending.length > 0 && (
              <Box>
                {chronicleMissing.length > 0 && <Divider className="!my-2" />}
                <Box className="mt-4 flex flex-wrap justify-end">
                  <CustomButton
                    label="Pending"
                    fullWidth={false}
                    variant={isPendingOpen ? 'contained' : 'outlined'}
                    isDisable={pendingKeys.length === 0}
                    startIcon={
                      isPendingOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />
                    }
                    handleAction={(): void => handleBulkToggleSync('pending')}
                  />
                </Box>
                <Box className="font-bold">Pending Rules</Box>
                <Box className="mb-3 text-sm">
                  The following detection exist in the Google SecOps instance
                  but are still pending deployment.
                </Box>
                <Box className="space-y-2">
                  {chroniclePending.map(
                    (item: ISyncChronicleConflict): ReactElement => (
                      <SyncRuleCard
                        key={`${item.customerId}::${item.chronicleResourceName}`}
                        item={item}
                        expandedKeys={expandedMissingKeys}
                        onToggle={handleToggleMissingKey}
                        content={item.remoteRule?.text ?? '(empty rule text)'}
                        action={
                          <CustomButton
                            label="Open"
                            fullWidth={false}
                            variant="outlined"
                            startIcon={<OpenInNewIcon />}
                            handleAction={(): void =>
                              handleOpenMissingRule(item)
                            }
                          />
                        }
                      />
                    )
                  )}
                </Box>
              </Box>
            )}
            {chronicleOver.length > 0 && (
              <Box>
                {(chronicleMissing.length > 0 ||
                  chroniclePending.length > 0) && <Divider className="!my-2" />}
                <Box className="mt-4 flex flex-wrap justify-end">
                  <CustomButton
                    label="Local Only"
                    fullWidth={false}
                    variant={isOverOpen ? 'contained' : 'outlined'}
                    isDisable={overKeys.length === 0}
                    startIcon={
                      isOverOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />
                    }
                    handleAction={(): void => handleBulkToggleSync('over')}
                  />
                </Box>
                <Box className="font-bold">Local Only</Box>
                <Box className="mb-3 text-sm">
                  The following rules exist locally but were not found in the
                  Google SecOps instance.
                </Box>
                <Box className="space-y-2">
                  {chronicleOver
                    .filter(
                      (item: ISyncChronicleConflict): boolean =>
                        !!item.localRule?.detection
                    )
                    .map((item: ISyncChronicleConflict): ReactElement => (
                      <SyncRuleCard
                        key={`${item.customerId}::${item.detailRuleId ?? item.chronicleResourceName}`}
                        item={item}
                        expandedKeys={expandedMissingKeys}
                        onToggle={handleToggleMissingKey}
                        content={item.localRule?.detection ?? '(no rule text)'}
                      />
                    ))}
                  {chronicleOver
                    .filter(
                      (item: ISyncChronicleConflict): boolean =>
                        !item.localRule?.detection &&
                        !!item.localRule?.detectionDraft
                    )
                    .map((item: ISyncChronicleConflict): ReactElement => (
                      <SyncRuleCard
                        key={`${item.customerId}::${item.detailRuleId ?? item.chronicleResourceName}`}
                        item={item}
                        expandedKeys={expandedMissingKeys}
                        onToggle={handleToggleMissingKey}
                        content={
                          item.localRule?.detectionDraft ?? '(no draft text)'
                        }
                        chipLabel="Draft"
                      />
                    ))}
                </Box>
              </Box>
            )}
          </Paper>
        )}
    </Box>
  );
}

export default function UseCaseDetectionSyncGSOPage(): ReactElement {
  return (
    <Suspense fallback={null}>
      <UseCaseDetectionSyncGSOPageContent />
    </Suspense>
  );
}
