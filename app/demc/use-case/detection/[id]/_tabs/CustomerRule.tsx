'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomConflictDialog from '@/components/custom/CustomConflictDialog';
import CustomTextField from '@/components/custom/CustomTextField';
import useSession from '@/contexts/ContextSession';
import CustomerRuleForm from '@/demc/use-case/detection/_components/CustomerRuleForm';
import {
  IChronicleRuleStatus,
  IDetailRule,
  IRule,
  IRuleBacktest,
  IRuleTestDetection,
  ISyncGitHubConflict
} from '@/interfaces/core';
import {
  NotificationsActive as AlertingIcon,
  Archive as ArchiveIcon,
  Close as CloseIcon,
  RocketLaunch as DeployIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  Link as LinkIcon,
  PowerSettingsNew as LiveStatusIcon,
  Restore as ResetIcon,
  Sync as SyncIcon,
  Science as TestIcon,
  Undo as UndoIcon,
  LinkOff as UnlinkIcon,
  Edit as UpdateIcon
} from '@mui/icons-material';
import {
  Box,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton
} from '@mui/material';
import { highlight, languages } from 'prismjs';
import { ReactElement, ReactNode, useEffect, useMemo, useState } from 'react';
import Editor from 'react-simple-code-editor';
import { toast } from 'react-toastify';

import SyntaxErrorDialog, {
  formatDiagnostics
} from '@/demc/use-case/detection/_components/SyntaxErrorDialog';
import TestRuleDialog from '@/demc/use-case/detection/_components/TestRuleDialog';
import 'prismjs/components/prism-verilog';
import 'prismjs/themes/prism.css';

interface UseCaseDetectionDetailCustomerRuleTabProps {
  rules: IRule[];
  useCaseName: string;
  useCaseId: string;
  isLoading: boolean;
  initialRuleId?: string;
  initialCustomerId?: string;
  renderDiff: (oldText: string, newText: string) => ReactNode;
  handleAddDetailRule: (detailRule: IDetailRule) => Promise<boolean>;
  handleUpdateDetailRule: (
    id: string,
    detailRule: IDetailRule
  ) => Promise<boolean>;
  handleToggleArchiveDetailRule: (id: string) => Promise<boolean>;
  handleRevertDetailRule: (id: string) => Promise<boolean>;
  handleDeployDetailRule: (id: string) => Promise<boolean>;
  handleVerifyDetailRule: (detailRule: IDetailRule) => Promise<{
    isValid: boolean;
    diagnostics: Record<string, any>[];
    message: string;
  }>;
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
  handleValidateJiraTicket: (
    jiraTicketKey: string,
    customerCode: string
  ) => Promise<'match' | 'mismatch' | 'not_found' | 'bypass'>;
  handleJiraBacktestDetailRule: (
    jiraTicketKey: string,
    customerCode: string,
    backtest: IRuleBacktest
  ) => Promise<boolean>;
  handleUpdateDetailRuleChronicle: (
    id: string,
    ruleStatus: IChronicleRuleStatus
  ) => Promise<boolean>;
  handleRefreshDetailRuleChronicle: (id: string) => Promise<boolean>;
  handleLinkDetailRuleChronicle: (id: string) => Promise<boolean>;
  handleSyncDetailRuleGitHub: (
    useCaseIds: string[],
    overrides?: string[],
    forceOverride?: boolean,
    filePaths?: string[]
  ) => Promise<{ conflicts: ISyncGitHubConflict[] }>;
}

export const UseCaseDetectionDetailCustomerRuleTab = (
  props: UseCaseDetectionDetailCustomerRuleTabProps
): ReactElement => {
  const { hasPermission } = useSession();
  const canManage = hasPermission('detection.manage');
  const [allRules, setAllRules] = useState<IRule[]>([]);
  const [isShowSyntaxErrorDialog, setIsShowSyntaxErrorDialog] =
    useState<boolean>(false);
  const [syntaxDiagnostics, setSyntaxDiagnostics] = useState<
    Record<string, any>[]
  >([]);
  useEffect((): void => {
    const clonedRules = props.rules.map((rule: IRule) => ({
      ...rule,
      detailRules: rule.detailRules?.map((detailRule: IDetailRule) => ({
        ...detailRule
      }))
    }));
    setAllRules(clonedRules);
  }, [props.rules]);

  const handleChangeCustomerRule = (
    indexRule: number,
    indexDetailRule: number,
    newValue: string
  ): void => {
    const updatedRules = [...allRules];
    updatedRules[indexRule].detailRules![indexDetailRule].detection = newValue;
    setAllRules(updatedRules);
  };

  const [isShowConflictDialog, setIsShowConflictDialog] =
    useState<boolean>(false);
  const [pendingOverrides, setPendingOverrides] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<ISyncGitHubConflict[]>([]);
  const [conflictIndex, setConflictIndex] = useState<number>(0);
  const currentConflict: ISyncGitHubConflict | undefined =
    conflicts[conflictIndex];
  const handleSyncGitHub = async (filePath: string): Promise<void> => {
    const { conflicts: detected } = await props.handleSyncDetailRuleGitHub(
      [props.useCaseId],
      undefined,
      undefined,
      [filePath]
    );
    if (detected.length > 0) {
      setIsShowConflictDialog(true);
      setPendingOverrides([]);
      setConflicts(detected);
      setConflictIndex(0);
    }
  };
  const handleCloseConflictDialog = async (): Promise<void> => {
    setIsShowConflictDialog(false);
    if (pendingOverrides.length > 0) {
      await props.handleSyncDetailRuleGitHub(
        [props.useCaseId],
        pendingOverrides,
        true
      );
    }
  };
  const handleConflictGitHub = async (
    choice: 'left' | 'right'
  ): Promise<void> => {
    const conflict = conflicts[conflictIndex];
    const newPendingOverride =
      choice === 'left'
        ? [...pendingOverrides, conflict.filePath]
        : pendingOverrides;
    if (conflictIndex + 1 < conflicts.length) {
      setPendingOverrides(newPendingOverride);
      setConflictIndex((prevState: number): number => prevState + 1);
    } else {
      if (newPendingOverride.length > 0) {
        await props.handleSyncDetailRuleGitHub(
          [props.useCaseId],
          newPendingOverride,
          true
        );
      }
      setIsShowConflictDialog(false);
    }
  };

  const handleCloseSyntaxErrorDialog = (): void => {
    setIsShowSyntaxErrorDialog(false);
    setSyntaxDiagnostics([]);
  };

  const [overwriteRule, setOverwriteRule] = useState<{
    indexRule: number;
    indexDetailRule: number;
  } | null>(null);
  const [overwriteRuleDraft, setOverwriteRuleDraft] = useState<string>('');
  const [overwriteJiraTicketKey, setOverwriteJiraTicketKey] =
    useState<string>('');
  const handleOpenOverwriteDialog = (
    indexRule: number,
    indexDetailRule: number
  ): void => {
    setOverwriteRule({ indexRule, indexDetailRule });
    setOverwriteRuleDraft(
      allRules[indexRule].detailRules![indexDetailRule].detection ??
        allRules[indexRule].detailRules![indexDetailRule].detectionDraft ??
        ''
    );
    setOverwriteJiraTicketKey(
      allRules[indexRule].detailRules![indexDetailRule].jiraTicketKey ?? ''
    );
  };
  const handleCloseOverwriteDialog = (): void => {
    setOverwriteRule(null);
    setOverwriteRuleDraft('');
    setOverwriteJiraTicketKey('');
  };
  const handleOverwriteRuleResetDefault = (): void => {
    if (overwriteRule) {
      setOverwriteRuleDraft(props.rules[overwriteRule.indexRule].detection!);
    }
  };
  const handleOverwriteRuleReset = (): void => {
    if (overwriteRule) {
      setOverwriteRuleDraft(
        props.rules[overwriteRule.indexRule].detailRules![
          overwriteRule.indexDetailRule
        ].detection ??
          props.rules[overwriteRule.indexRule].detailRules![
            overwriteRule.indexDetailRule
          ].detectionDraft ??
          ''
      );
    }
  };
  const handleOverwriteRule = async (): Promise<boolean> => {
    if (!overwriteRule) return false;

    const rule =
      allRules[overwriteRule.indexRule].detailRules![
        overwriteRule.indexDetailRule
      ];

    const { isValid, diagnostics, message } =
      await props.handleVerifyDetailRule({
        detection: overwriteRuleDraft,
        customerId: rule.customer!.id
      });

    if (!isValid) {
      setSyntaxDiagnostics(formatDiagnostics(diagnostics, message));
      setIsShowSyntaxErrorDialog(true);
      return false;
    }

    const success = await props.handleUpdateDetailRule(rule.id!, {
      detection: overwriteRuleDraft,
      jiraTicketKey: overwriteJiraTicketKey
    });
    if (success) {
      handleChangeCustomerRule(
        overwriteRule.indexRule,
        overwriteRule.indexDetailRule,
        overwriteRuleDraft
      );
      handleCloseOverwriteDialog();
    }
    return success;
  };

  const [isShowOverwriteTestDialog, setIsShowOverwriteTestDialog] =
    useState<boolean>(false);
  const [overwriteBacktest, setOverwriteBacktest] =
    useState<IRuleBacktest | null>(null);
  const overwriteDetailRule: IDetailRule | undefined = overwriteRule
    ? props.rules[overwriteRule.indexRule]?.detailRules?.[
        overwriteRule.indexDetailRule
      ]
    : undefined;
  const overwriteExistingDetection: string =
    overwriteDetailRule?.detection ?? overwriteDetailRule?.detectionDraft ?? '';
  const isOverwriteFormIncomplete: boolean =
    !overwriteRuleDraft.trim() || !overwriteJiraTicketKey.trim();
  const handleSaveOverwriteFromTest = async (): Promise<boolean> => {
    const ticketKey = overwriteJiraTicketKey.trim();
    const savedDetection = overwriteRuleDraft.trim();
    const backtest = overwriteBacktest;
    const customerCode = overwriteDetailRule?.customer?.code ?? '';

    const validation = await props.handleValidateJiraTicket(
      ticketKey,
      customerCode
    );
    if (validation === 'mismatch') {
      toast.error(
        `Save cancelled — Jira ticket "${ticketKey}" belongs to a different customer. Please start over.`
      );
      return false;
    }

    const success = await handleOverwriteRule();
    if (success) {
      setIsShowOverwriteTestDialog(false);
      if (validation === 'not_found') {
        toast.warning(
          `Rule saved, but no Jira ticket was found for "${ticketKey}" — the ticket was not updated.`
        );
      } else if (validation === 'bypass') {
        // Bypass passphrase — no real Jira ticket to backtest against.
      } else if (
        backtest &&
        ticketKey &&
        backtest.detection.trim() === savedDetection
      ) {
        await props.handleJiraBacktestDetailRule(
          ticketKey,
          customerCode,
          backtest
        );
      }
      setOverwriteBacktest(null);
    }
    return success;
  };

  const [revertRuleId, setRevertRuleId] = useState<string | null>(null);
  const [expandedDiffKeys, setExpandedDiffKeys] = useState<Set<string>>(
    new Set()
  );
  const handleToggleDiffKey = (key: string): void => {
    setExpandedDiffKeys((prevState: Set<string>): Set<string> => {
      const next = new Set(prevState);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };
  const { currentDiffKeys, pendingDiffKeys } = useMemo((): {
    currentDiffKeys: string[];
    pendingDiffKeys: string[];
  } => {
    const current: string[] = [];
    const pending: string[] = [];
    allRules.forEach((rule: IRule): void => {
      rule.detailRules?.forEach((detailRule: IDetailRule): void => {
        const isDefaultRule =
          !!rule.detection && rule.detection === detailRule.detection;
        if (detailRule.detection && !isDefaultRule) {
          current.push(`${detailRule.id}::current`);
        }
        if (detailRule.isPendingDeployment === true) {
          pending.push(`${detailRule.id}::pending`);
        }
      });
    });
    return { currentDiffKeys: current, pendingDiffKeys: pending };
  }, [allRules]);

  const isCurrentDiffOpen =
    currentDiffKeys.length > 0 &&
    currentDiffKeys.every((key: string): boolean => expandedDiffKeys.has(key));
  const isPendingDiffOpen =
    pendingDiffKeys.length > 0 &&
    pendingDiffKeys.every((key: string): boolean => expandedDiffKeys.has(key));
  const isAllDiffOpen =
    currentDiffKeys.length + pendingDiffKeys.length > 0 &&
    [...currentDiffKeys, ...pendingDiffKeys].every((key: string): boolean =>
      expandedDiffKeys.has(key)
    );

  const handleBulkToggleDiff = (
    target: 'all' | 'current' | 'pending'
  ): void => {
    const keys =
      target === 'current'
        ? currentDiffKeys
        : target === 'pending'
          ? pendingDiffKeys
          : [...currentDiffKeys, ...pendingDiffKeys];
    setExpandedDiffKeys((prevState: Set<string>): Set<string> => {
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

  const handleOpenRevertDialog = (id: string): void => {
    setRevertRuleId(id);
  };
  const handleCloseRevertDialog = (): void => {
    setRevertRuleId(null);
  };
  const handleConfirmRevert = async (): Promise<void> => {
    if (revertRuleId) {
      const success = await props.handleRevertDetailRule(revertRuleId);
      if (success) handleCloseRevertDialog();
    }
  };

  return (
    <Box className="mt-4 space-y-2">
      {canManage && (
        <CustomerRuleForm
          rules={props.rules}
          useCaseId={props.useCaseId}
          initialRuleId={props.initialRuleId}
          initialCustomerId={props.initialCustomerId}
          isLoading={props.isLoading}
          handleVerifyDetailRule={props.handleVerifyDetailRule}
          handleTestDetailRule={props.handleTestDetailRule}
          handleAddDetailRule={props.handleAddDetailRule}
          handleValidateJiraTicket={props.handleValidateJiraTicket}
          handleJiraBacktestDetailRule={props.handleJiraBacktestDetailRule}
        />
      )}
      {(currentDiffKeys.length > 0 || pendingDiffKeys.length > 0) && (
        <Box className="mt-4 flex flex-wrap justify-end gap-2">
          <CustomButton
            label="All"
            fullWidth={false}
            variant={isAllDiffOpen ? 'contained' : 'outlined'}
            startIcon={isAllDiffOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            handleAction={(): void => handleBulkToggleDiff('all')}
          />
          <CustomButton
            label="Current Rule"
            fullWidth={false}
            variant={isCurrentDiffOpen ? 'contained' : 'outlined'}
            isDisable={currentDiffKeys.length === 0}
            startIcon={
              isCurrentDiffOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />
            }
            handleAction={(): void => handleBulkToggleDiff('current')}
          />
          <CustomButton
            label="Pending Rule"
            fullWidth={false}
            variant={isPendingDiffOpen ? 'contained' : 'outlined'}
            isDisable={pendingDiffKeys.length === 0}
            startIcon={
              isPendingDiffOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />
            }
            handleAction={(): void => handleBulkToggleDiff('pending')}
          />
        </Box>
      )}
      {allRules.map(
        (rule: IRule, indexRule: number): false | ReactElement =>
          rule.detailRules!.length > 0 && (
            <Box key={rule.id} className="mt-2 space-y-2">
              <Box
                className="font-semibold underline"
                sx={{ color: 'text.primary' }}
              >
                Available {rule.tool!.name!} Rule
              </Box>
              {rule.detailRules!.map(
                (
                  detailRule: IDetailRule,
                  indexDetailRule: number
                ): ReactElement => {
                  const isDefaultRule =
                    !!rule.detection && rule.detection === detailRule.detection;
                  const isPendingDeployment =
                    detailRule.isPendingDeployment === true;
                  const canRevert =
                    isPendingDeployment && !!detailRule.detectionDraft;

                  return (
                    <Box
                      key={detailRule.id}
                      className="pt-4"
                      sx={{
                        borderTop: indexDetailRule > 0 ? 1 : 0,
                        borderColor: 'divider'
                      }}
                    >
                      <Box className="flex flex-col items-start justify-between lg:flex-row">
                        <Box
                          className="font-semibold"
                          sx={{ color: 'text.primary' }}
                        >
                          <Box className="flex flex-col justify-center">
                            <Box>
                              {detailRule.customer!.name} (
                              {detailRule.customer!.code})
                            </Box>
                            {!detailRule.deletedAt && (
                              <Box className="space-x-2">
                                {!props.rules[indexRule].detailRules![
                                  indexDetailRule
                                ].detection && (
                                  <Chip
                                    label="Undeployed"
                                    size="small"
                                    color="success"
                                    variant="outlined"
                                  />
                                )}
                                {isDefaultRule && (
                                  <Chip
                                    label="Currently Default"
                                    size="small"
                                    color="success"
                                    variant="outlined"
                                  />
                                )}
                                {isPendingDeployment && (
                                  <Chip
                                    label={`Pending (${detailRule.jiraTicketKey})`}
                                    size="small"
                                    color="warning"
                                    variant="outlined"
                                  />
                                )}
                              </Box>
                            )}
                            {detailRule.deletedAt && (
                              <Box className="space-x-2">
                                <Chip
                                  label="Archived"
                                  size="small"
                                  color="error"
                                  variant="outlined"
                                />
                              </Box>
                            )}
                          </Box>
                        </Box>
                        {canManage && (
                          <Box className="mt-2 flex flex-wrap space-y-2 space-x-2 lg:mt-0">
                            {!detailRule.deletedAt && (
                              <>
                                <Box>
                                  <CustomButton
                                    label="Overwrite"
                                    fullWidth={false}
                                    startIcon={<UpdateIcon />}
                                    handleAction={(): void =>
                                      handleOpenOverwriteDialog(
                                        indexRule,
                                        indexDetailRule
                                      )
                                    }
                                  />
                                </Box>
                                <Box>
                                  <CustomButton
                                    label={
                                      detailRule.chronicleResourceName
                                        ? 'Unlink'
                                        : 'Link'
                                    }
                                    fullWidth={false}
                                    startIcon={
                                      detailRule.chronicleResourceName ? (
                                        <UnlinkIcon />
                                      ) : (
                                        <LinkIcon />
                                      )
                                    }
                                    handleAction={(): void =>
                                      void props.handleLinkDetailRuleChronicle(
                                        detailRule.id!
                                      )
                                    }
                                  />
                                </Box>
                                {canRevert && (
                                  <Box>
                                    <CustomButton
                                      label="Revert"
                                      fullWidth={false}
                                      startIcon={<UndoIcon />}
                                      handleAction={(): void =>
                                        handleOpenRevertDialog(detailRule.id!)
                                      }
                                    />
                                  </Box>
                                )}
                                {isPendingDeployment && (
                                  <Box>
                                    <CustomButton
                                      label="Deploy"
                                      fullWidth={false}
                                      color="primary"
                                      startIcon={<DeployIcon />}
                                      isLoading={props.isLoading}
                                      handleAction={(): void =>
                                        void props.handleDeployDetailRule(
                                          detailRule.id!
                                        )
                                      }
                                    />
                                  </Box>
                                )}
                                <Box>
                                  <CustomButton
                                    label="Sync to GitHub"
                                    fullWidth={false}
                                    color="primary"
                                    startIcon={<SyncIcon />}
                                    isLoading={props.isLoading}
                                    handleAction={(): Promise<void> => {
                                      const filePath = `detection/${rule.tool!.name}/${props.useCaseName}/customers/${detailRule.customer!.code}.yaral`;
                                      return handleSyncGitHub(filePath);
                                    }}
                                  />
                                </Box>
                              </>
                            )}
                            <Box>
                              <CustomButton
                                label={
                                  !detailRule.deletedAt
                                    ? 'Archive'
                                    : 'Unarchive'
                                }
                                fullWidth={false}
                                color="error"
                                startIcon={<ArchiveIcon />}
                                handleAction={(): void =>
                                  void props.handleToggleArchiveDetailRule(
                                    allRules[indexRule].detailRules![
                                      indexDetailRule
                                    ].id!
                                  )
                                }
                              />
                            </Box>
                          </Box>
                        )}
                      </Box>
                      {canManage &&
                        !detailRule.deletedAt &&
                        detailRule.chronicleResourceName && (
                          <Box className="flex items-center justify-end py-2">
                            <Box className="flex flex-wrap gap-2">
                              {detailRule.chronicleArchive ? (
                                <Box>
                                  <CustomButton
                                    label="Chronicle Unarchive"
                                    fullWidth={false}
                                    color="error"
                                    startIcon={<ArchiveIcon />}
                                    isLoading={props.isLoading}
                                    handleAction={(): void =>
                                      void props.handleUpdateDetailRuleChronicle(
                                        detailRule.id!,
                                        {
                                          archive: !(
                                            detailRule.chronicleArchive === true
                                          )
                                        }
                                      )
                                    }
                                  />
                                </Box>
                              ) : (
                                <>
                                  <Box>
                                    <CustomButton
                                      label={
                                        detailRule.chronicleLiveStatus === true
                                          ? 'Live Status Enabled'
                                          : 'Live Status Disabled'
                                      }
                                      fullWidth={false}
                                      color={
                                        detailRule.chronicleLiveStatus === true
                                          ? 'success'
                                          : 'inherit'
                                      }
                                      variant={
                                        detailRule.chronicleLiveStatus === true
                                          ? 'contained'
                                          : 'outlined'
                                      }
                                      startIcon={<LiveStatusIcon />}
                                      isLoading={props.isLoading}
                                      handleAction={(): void =>
                                        void props.handleUpdateDetailRuleChronicle(
                                          detailRule.id!,
                                          {
                                            liveStatus: !(
                                              detailRule.chronicleLiveStatus ===
                                              true
                                            )
                                          }
                                        )
                                      }
                                    />
                                  </Box>
                                  <Box>
                                    <CustomButton
                                      label={
                                        detailRule.chronicleAlerting === true
                                          ? 'Alerting On'
                                          : 'Alerting Off'
                                      }
                                      fullWidth={false}
                                      color={
                                        detailRule.chronicleAlerting === true
                                          ? 'success'
                                          : 'inherit'
                                      }
                                      variant={
                                        detailRule.chronicleAlerting === true
                                          ? 'contained'
                                          : 'outlined'
                                      }
                                      startIcon={<AlertingIcon />}
                                      isLoading={props.isLoading}
                                      handleAction={(): void =>
                                        void props.handleUpdateDetailRuleChronicle(
                                          detailRule.id!,
                                          {
                                            alerting: !(
                                              detailRule.chronicleAlerting ===
                                              true
                                            )
                                          }
                                        )
                                      }
                                    />
                                  </Box>
                                  <Box>
                                    <CustomButton
                                      label="Sync with Chronicle"
                                      fullWidth={false}
                                      color="primary"
                                      startIcon={<SyncIcon />}
                                      isLoading={props.isLoading}
                                      handleAction={(): void =>
                                        void props.handleRefreshDetailRuleChronicle(
                                          detailRule.id!
                                        )
                                      }
                                    />
                                  </Box>
                                  {!detailRule.chronicleLiveStatus &&
                                    !detailRule.chronicleAlerting && (
                                      <Box>
                                        <CustomButton
                                          label="Chronicle Archive"
                                          fullWidth={false}
                                          color="error"
                                          startIcon={<ArchiveIcon />}
                                          isLoading={props.isLoading}
                                          handleAction={(): void =>
                                            void props.handleUpdateDetailRuleChronicle(
                                              detailRule.id!,
                                              {
                                                archive: !(
                                                  detailRule.chronicleArchive ===
                                                  true
                                                )
                                              }
                                            )
                                          }
                                        />
                                      </Box>
                                    )}
                                </>
                              )}
                            </Box>
                          </Box>
                        )}
                      {detailRule.detection && !isDefaultRule && (
                        <Box
                          className="mt-2 mb-2 rounded-md border border-dashed p-2 text-sm"
                          sx={{ borderColor: 'primary.main' }}
                        >
                          <Box className="flex items-center justify-between">
                            <Box className="font-bold">Current Rule</Box>
                            <IconButton
                              size="small"
                              onClick={(): void =>
                                handleToggleDiffKey(`${detailRule.id}::current`)
                              }
                            >
                              {expandedDiffKeys.has(
                                `${detailRule.id}::current`
                              ) ? (
                                <ExpandLessIcon />
                              ) : (
                                <ExpandMoreIcon />
                              )}
                            </IconButton>
                          </Box>
                          <Collapse
                            in={expandedDiffKeys.has(
                              `${detailRule.id}::current`
                            )}
                            unmountOnExit
                          >
                            <Box className="mt-2">
                              {props.renderDiff(
                                rule.detection!,
                                detailRule.detection!
                              )}
                            </Box>
                          </Collapse>
                        </Box>
                      )}
                      {isPendingDeployment && (
                        <Box
                          className="mt-2 mb-2 rounded-md border border-dashed p-2 text-sm"
                          sx={{ borderColor: 'primary.main' }}
                        >
                          <Box className="flex items-center justify-between">
                            <Box className="font-bold">Pending Rule</Box>
                            <IconButton
                              size="small"
                              onClick={(): void =>
                                handleToggleDiffKey(`${detailRule.id}::pending`)
                              }
                            >
                              {expandedDiffKeys.has(
                                `${detailRule.id}::pending`
                              ) ? (
                                <ExpandLessIcon />
                              ) : (
                                <ExpandMoreIcon />
                              )}
                            </IconButton>
                          </Box>
                          <Collapse
                            in={expandedDiffKeys.has(
                              `${detailRule.id}::pending`
                            )}
                            unmountOnExit
                          >
                            <Box className="mt-2">
                              {props.renderDiff(
                                rule.detection!,
                                detailRule.detectionDraft!
                              )}
                            </Box>
                          </Collapse>
                        </Box>
                      )}
                    </Box>
                  );
                }
              )}
            </Box>
          )
      )}
      <Dialog
        fullWidth
        keepMounted
        maxWidth="md"
        open={overwriteRule !== null && !isShowOverwriteTestDialog}
        onClose={handleCloseOverwriteDialog}
      >
        <IconButton
          onClick={handleCloseOverwriteDialog}
          sx={{
            position: 'absolute',
            top: 8,
            right: 8,
            color: 'grey.500'
          }}
        >
          <CloseIcon />
        </IconButton>
        <DialogTitle sx={{ pr: 6 }}>
          {overwriteRule && (
            <Box>
              <Box>Overwrite Customer Rule</Box>
              <Box className="text-sm">
                {allRules[overwriteRule.indexRule].tool!.name} -{' '}
                {
                  allRules[overwriteRule.indexRule].detailRules![
                    overwriteRule.indexDetailRule
                  ].customer!.name
                }
              </Box>
            </Box>
          )}
        </DialogTitle>
        <DialogContent dividers>
          <Box className="space-y-4">
            <Box
              className="rounded-md border"
              sx={{ borderColor: 'primary.main' }}
            >
              <Editor
                ignoreTabKey
                value={overwriteRuleDraft}
                highlight={(code: string): string =>
                  highlight(code, languages.verilog, 'verilog')
                }
                onValueChange={(code: string): void =>
                  setOverwriteRuleDraft(code)
                }
                textareaClassName="outline-none"
                padding={10}
              />
            </Box>
            <CustomTextField
              label="Jira Ticket Key"
              name="jira_ticket_key"
              value={overwriteJiraTicketKey}
              handleChange={(event): void =>
                setOverwriteJiraTicketKey(event.target.value)
              }
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <CustomButton
            label="Reset"
            fullWidth={false}
            isDisable={
              overwriteRule !== null &&
              overwriteRuleDraft ===
                props.rules[overwriteRule.indexRule].detailRules![
                  overwriteRule.indexDetailRule
                ].detection
            }
            startIcon={<ResetIcon />}
            handleAction={handleOverwriteRuleReset}
          />
          <CustomButton
            label="Use Default"
            fullWidth={false}
            isDisable={
              overwriteRule !== null &&
              overwriteRuleDraft ===
                props.rules[overwriteRule.indexRule].detection
            }
            startIcon={<ResetIcon />}
            handleAction={handleOverwriteRuleResetDefault}
          />
          <CustomButton
            label="Test Rule"
            fullWidth={false}
            color="primary"
            isLoading={props.isLoading}
            isDisable={isOverwriteFormIncomplete}
            startIcon={<TestIcon />}
            handleAction={(): void => setIsShowOverwriteTestDialog(true)}
          />
        </DialogActions>
      </Dialog>
      {overwriteRule && overwriteDetailRule && isShowOverwriteTestDialog && (
        <TestRuleDialog
          isOpenDialog={isShowOverwriteTestDialog}
          subtitle={`${allRules[overwriteRule.indexRule].tool!.name} - ${overwriteDetailRule.customer!.name}`}
          customerId={overwriteDetailRule.customer!.id!}
          detection={overwriteRuleDraft}
          existingDetection={overwriteExistingDetection}
          isLoading={props.isLoading}
          handleClose={(): void => setIsShowOverwriteTestDialog(false)}
          handleTestDetailRule={props.handleTestDetailRule}
          handleSave={handleSaveOverwriteFromTest}
          handleBacktestResult={setOverwriteBacktest}
        />
      )}
      <SyntaxErrorDialog
        open={isShowSyntaxErrorDialog}
        diagnostics={syntaxDiagnostics}
        onClose={handleCloseSyntaxErrorDialog}
      />
      <CustomConfirmationDialog
        name="Revert Customer Rule"
        isOpenDialog={revertRuleId !== null}
        isLoading={props.isLoading}
        handleClose={handleCloseRevertDialog}
        handleAction={handleConfirmRevert}
      />
      {isShowConflictDialog && currentConflict && (
        <CustomConflictDialog
          title="to GitHub"
          path={currentConflict.filePath}
          leftLabel="Local"
          rightLabel="GitHub"
          leftContent={currentConflict.localContent!}
          rightContent={currentConflict.gheContent!}
          conflictIndex={conflictIndex}
          conflictsLength={conflicts.length}
          isLoading={props.isLoading}
          handleClose={handleCloseConflictDialog}
          handleAction={handleConflictGitHub}
        />
      )}
    </Box>
  );
};
