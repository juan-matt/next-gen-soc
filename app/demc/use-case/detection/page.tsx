'use client';

import { labelCase } from '@/utils/label-case';
import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomChipToggle from '@/components/custom/CustomChipToggle';
import CustomConflictDialog from '@/components/custom/CustomConflictDialog';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomSeverity from '@/components/custom/CustomSeverity';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import useCustomer from '@/hooks/useCustomer';
import useUseCase from '@/hooks/useUseCase';
import {
  ICustomer,
  IDetailRule,
  IRule,
  ISyncGitHubConflict,
  ITactic,
  ITechnique,
  IUseCase,
  IUseCaseCategory
} from '@/interfaces/core';
import { convertDateTime } from '@/utils/datetime';
import {
  Add as AddIcon,
  Archive as ArchiveIcon,
  Close as CloseIcon,
  NavigateNext as NavigateNextIcon,
  Sync as SyncIcon,
  Unarchive as UnarchiveIcon,
  Edit as UpdateIcon,
  Visibility as ViewIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  List,
  ListItem,
  MenuItem,
  SelectChangeEvent,
  Tooltip
} from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { useRouter } from 'next/navigation';
import { MouseEvent, ReactElement, useMemo, useState } from 'react';

export default function UseCaseDetectionPage(): ReactElement {
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('detection.manage');

  const { customers = [], isLoading: isLoadingCustomers } = useCustomer({
    isFetch: true
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('all');
  const handleChangeCustomer = (event: SelectChangeEvent): void => {
    setSelectedCustomerId(event.target.value);
  };

  const {
    useCases = [],
    isLoading,
    isValidating,
    isAction,
    handleToggleArchive,
    handleSyncDetailRuleGitHub
  } = useUseCase({ fetchAll: true });
  const filteredUseCases = useMemo(
    (): IUseCase[] =>
      (useCases ?? []).filter(
        (useCase: IUseCase): boolean =>
          selectedCustomerId === 'all' ||
          (useCase.rules?.some(
            (rule: IRule): boolean =>
              rule.detailRules?.some(
                (detailRule: IDetailRule): boolean =>
                  detailRule.customer?.id === selectedCustomerId
              ) ?? false
          ) ??
            false)
      ),
    [useCases, selectedCustomerId]
  );
  const activeUseCases = useMemo(
    (): IUseCase[] =>
      filteredUseCases.filter(
        (useCase: IUseCase): boolean => !useCase.deletedAt
      ),
    [filteredUseCases]
  );

  const getUniqueTactics = (techniques: ITechnique[]): ITactic[] => {
    const tactics = techniques
      .flatMap(
        (technique: ITechnique): ITactic[] | null | undefined =>
          technique.tactics
      )
      .filter((tactic): tactic is ITactic => tactic != null);
    const uniqueTacticsMap = new Map<string, ITactic>();
    for (const tactic of tactics) {
      if (!uniqueTacticsMap.has(tactic.id!)) {
        uniqueTacticsMap.set(tactic.id!, tactic);
      }
    }
    return Array.from(uniqueTacticsMap.values()).sort(
      (tacticA: ITactic, tacticB: ITactic): number =>
        tacticA.sortOrder! - tacticB.sortOrder!
    );
  };

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const handleSelectAllIds = (): void => {
    if (selectedIds.size === activeUseCases.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(
        new Set(activeUseCases.map((useCase: IUseCase): string => useCase.id!))
      );
    }
  };
  const handleSelectId = (id: string): void => {
    setSelectedIds((prevState: Set<string>): Set<string> => {
      const next = new Set(prevState);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleNavigateSyncGSO = (): void => {
    window.open(
      `/demc/use-case/detection/sync-gso?customerId=${selectedCustomerId}`,
      '_blank'
    );
  };

  const [isShowSyncGitHubDialog, setIsShowSyncGitHubDialog] =
    useState<boolean>(false);
  const [isShowConflictGitHubDialog, setIsShowConflictGitHubDialog] =
    useState<boolean>(false);
  const [pendingGitHubOverrides, setPendingGitHubOverrides] = useState<
    string[]
  >([]);
  const [githubConflicts, setGitHubConflicts] = useState<ISyncGitHubConflict[]>(
    []
  );
  const [githubConflictIndex, setGitHubConflictIndex] = useState<number>(0);
  const currentGitHubConflict: ISyncGitHubConflict | undefined =
    githubConflicts[githubConflictIndex];
  const handleOpenSyncDialog = (): void => {
    setSelectedIds(
      new Set(activeUseCases.map((useCase: IUseCase): string => useCase.id!))
    );
    setIsShowSyncGitHubDialog(true);
  };
  const handleCloseSyncDialog = (): void => setIsShowSyncGitHubDialog(false);
  const handleSyncGitHub = async (): Promise<void> => {
    const { conflicts: detected } = await handleSyncDetailRuleGitHub([
      ...selectedIds
    ]);
    setIsShowSyncGitHubDialog(false);
    if (detected.length > 0) {
      setIsShowConflictGitHubDialog(true);
      setPendingGitHubOverrides([]);
      setGitHubConflicts(detected);
      setGitHubConflictIndex(0);
    }
  };
  const handleCloseConflictDialog = async (): Promise<void> => {
    setIsShowConflictGitHubDialog(false);
    if (pendingGitHubOverrides.length > 0) {
      await handleSyncDetailRuleGitHub(
        [...selectedIds],
        pendingGitHubOverrides,
        true
      );
    }
  };
  const handleConflictGitHub = async (
    choice: 'left' | 'right'
  ): Promise<void> => {
    const conflict = githubConflicts[githubConflictIndex];
    const newPendingOverride =
      choice === 'left'
        ? [...pendingGitHubOverrides, conflict.filePath]
        : pendingGitHubOverrides;
    if (githubConflictIndex + 1 < githubConflicts.length) {
      setPendingGitHubOverrides(newPendingOverride);
      setGitHubConflictIndex((prevState: number): number => prevState + 1);
    } else {
      if (newPendingOverride.length > 0) {
        await handleSyncDetailRuleGitHub(
          [...selectedIds],
          newPendingOverride,
          true
        );
      }
      setIsShowConflictGitHubDialog(false);
    }
  };

  const columns = useMemo<GridColDef<IUseCase>[]>(
    () => [
      {
        type: 'actions',
        field: 'actions',
        headerName: 'Actions',
        getActions: (params: GridRowParams<IUseCase>): ReactElement[] => {
          const id = params.row.id!;
          return [
            <GridActionsCellItem
              key={1}
              icon={<ViewIcon />}
              label="View Detail"
              onClick={(): void =>
                router.push(`/demc/use-case/detection/${id}`)
              }
            />,
            ...(canManage
              ? params.row.deletedAt
                ? [
                    <GridActionsCellItem
                      showInMenu
                      key={2}
                      icon={<UnarchiveIcon />}
                      label="Unarchive"
                      onClick={(): Promise<boolean> => handleToggleArchive(id)}
                    />
                  ]
                : [
                    <GridActionsCellItem
                      showInMenu
                      key={3}
                      icon={<UpdateIcon />}
                      label="Update"
                      onClick={(): void =>
                        router.push(`/demc/use-case/detection/upsert/${id}`)
                      }
                    />,
                    <GridActionsCellItem
                      showInMenu
                      key={4}
                      icon={<ArchiveIcon />}
                      label="Archive"
                      onClick={(): Promise<boolean> => handleToggleArchive(id)}
                    />
                  ]
              : [])
          ];
        }
      },
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        field: 'severity',
        headerName: 'Severity',
        minWidth: 150,
        hideable: false,
        valueGetter: (_value: never, row: IUseCase): string =>
          `${labelCase(row.severity)} (${row.riskScore})`,
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement => {
          const severity = params.row.severity!;
          const riskScore = params.row.riskScore!;
          return (
            <Box className="my-1 flex items-center">
              <CustomSeverity severity={severity} riskScore={riskScore} />
            </Box>
          );
        }
      },
      {
        field: 'tools',
        headerName: 'Tools & Customers',
        minWidth: 250,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.rules
            ?.map((rule: IRule): string[] =>
              rule
                .detailRules!.filter(
                  (detailRule: IDetailRule): boolean =>
                    !detailRule.customer?.isDataRBAC
                )
                .map(
                  (detailRule: IDetailRule): string =>
                    `${rule.tool!.code} (${rule.tool!.name}) - ${detailRule.customer!.code} (${detailRule.customer!.name})`
                )
            )
            .join(', ') || '',
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement => {
          const rules = params.row.rules;
          return (
            <Box className="mb-1 flex flex-wrap">
              {rules!.map((rule: IRule) => (
                <Tooltip key={rule.id} title={rule.tool!.name}>
                  <Box className="mt-1 mr-1">
                    <Chip
                      label={rule.tool!.code}
                      size="small"
                      variant="outlined"
                    />
                  </Box>
                </Tooltip>
              ))}
              {rules!.map((rule: IRule): ReactElement[] =>
                rule
                  .detailRules!.filter(
                    (detailRule: IDetailRule): boolean =>
                      !detailRule.customer?.isDataRBAC
                  )
                  .map((detailRule: IDetailRule): ReactElement => (
                    <Tooltip
                      key={detailRule.id}
                      title={`${rule.tool!.name} - ${detailRule.customer!.name}`}
                    >
                      <Box className="mt-1 mr-1">
                        <Chip
                          label={`${rule.tool!.code} - ${detailRule.customer!.code}`}
                          size="small"
                          variant="outlined"
                        />
                      </Box>
                    </Tooltip>
                  ))
              )}
            </Box>
          );
        }
      },
      {
        type: 'string',
        field: 'name',
        headerName: 'Name',
        minWidth: 200,
        hideable: false
      },
      {
        type: 'string',
        field: 'description',
        headerName: 'Description',
        minWidth: 400
      },
      {
        field: 'categories',
        headerName: 'Categories',
        minWidth: 150,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.useCaseCategories
            ?.map(
              (useCaseCategory: IUseCaseCategory): string =>
                useCaseCategory.name!
            )
            .join(', ') || '',
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement => {
          const useCaseCategories = params.row.useCaseCategories;
          return (
            <Box className="mb-1 flex flex-wrap">
              {useCaseCategories!.map(
                (useCaseCategory: IUseCaseCategory): ReactElement => (
                  <Tooltip
                    key={useCaseCategory.id}
                    title={useCaseCategory.name}
                  >
                    <Box className="mt-1 mr-1">
                      <Chip
                        label={useCaseCategory.identifier}
                        size="small"
                        variant="outlined"
                      />
                    </Box>
                  </Tooltip>
                )
              )}
            </Box>
          );
        }
      },
      {
        field: 'tactics',
        headerName: 'Tactics',
        minWidth: 220,
        valueGetter: (_value: never, row: IUseCase): string => {
          const uniqueTactics = getUniqueTactics(row.techniques!);
          return uniqueTactics
            .map((tactic: ITactic): string => `${tactic.code} - ${tactic.name}`)
            .join(', ');
        },
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement => {
          const uniqueTactics = getUniqueTactics(params.row.techniques!);
          return (
            <CustomChipToggle
              data={uniqueTactics}
              getKey={(tactic: ITactic): string => tactic.id!}
              getLabel={(tactic: ITactic): string => tactic.code!}
              getTooltip={(tactic: ITactic): string => tactic.name!}
              onClick={(event: MouseEvent, tactic: ITactic): void => {
                event.stopPropagation();
                window.open(tactic.url!, '_blank');
              }}
            />
          );
        }
      },
      {
        field: 'techniques',
        headerName: 'Techniques',
        minWidth: 300,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.techniques
            ?.map(
              (technique: ITechnique): string =>
                `${technique.code} - ${technique.name}`
            )
            .join(', ') || '',
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement => {
          const techniques = params.row.techniques as ITechnique[];
          return (
            <CustomChipToggle<ITechnique>
              data={techniques}
              getKey={(technique: ITechnique): string => technique.id!}
              getLabel={(technique: ITechnique): string => technique.code!}
              getTooltip={(technique: ITechnique): string => technique.name!}
              onClick={(event: MouseEvent, technique: ITechnique): void => {
                event.stopPropagation();
                window.open(technique.url!, '_blank');
              }}
            />
          );
        }
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement | undefined => {
          if (!params.row.createdAt) return;
          return <CustomTableDate date={params.row.createdAt} />;
        }
      },
      {
        type: 'string',
        field: 'createdBy',
        headerName: 'Created By',
        minWidth: 150,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.createdBy?.name ?? '-'
      },
      {
        type: 'string',
        field: 'updatedAt',
        headerName: 'Last Updated Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement | undefined => {
          if (!params.row.updatedAt) return;
          return <CustomTableDate date={params.row.updatedAt} />;
        }
      },
      {
        type: 'string',
        field: 'lastUpdatedBy',
        headerName: 'Last Updated By',
        minWidth: 150,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.lastUpdatedBy?.name ?? '-'
      },
      {
        type: 'string',
        field: 'status',
        headerName: 'Status',
        minWidth: 120,
        valueGetter: (_value: never, row: IUseCase): string =>
          row.deletedAt ? 'Archived' : 'Active',
        renderCell: (
          params: GridRenderCellParams<IUseCase, string>
        ): ReactElement | undefined => {
          if (!params.row.deletedAt) return;
          return <CustomTableDate date={params.row.deletedAt} />;
        }
      }
    ],
    [canManage, router, handleToggleArchive]
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Use Case</T></Box>
        <Box className="text-sm font-bold"><T>Detection</T></Box>
      </Breadcrumbs>
      {canManage && (
        <Box className="flex justify-end gap-2">
          <CustomButton
            label="Google SecOps Sync"
            fullWidth={false}
            color="primary"
            variant="outlined"
            startIcon={<SyncIcon />}
            isDisable={
              isLoading ||
              isValidating ||
              isAction ||
              activeUseCases.length === 0 ||
              selectedCustomerId === 'all'
            }
            handleAction={handleNavigateSyncGSO}
          />
          <CustomButton
            label="GitHub Sync"
            fullWidth={false}
            color="primary"
            variant="outlined"
            startIcon={<SyncIcon />}
            isDisable={
              isLoading ||
              isValidating ||
              isAction ||
              activeUseCases.length === 0 ||
              selectedCustomerId === 'all'
            }
            handleAction={handleOpenSyncDialog}
          />
          <CustomButton
            label="Add"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={(): void =>
              router.push('/demc/use-case/detection/upsert')
            }
          />
        </Box>
      )}
      <Box>
        <CustomSelect
          label="Customers"
          name="customer"
          value={selectedCustomerId}
          isLoading={isLoadingCustomers || isLoading}
          handleAction={handleChangeCustomer}
          items={[
            <MenuItem key="all" value="all">
              <em><T>All</T></em>
            </MenuItem>,
            customers!
              .filter((customer: ICustomer): boolean => !customer.isDataRBAC)
              .map((customer: ICustomer): ReactElement => (
                <MenuItem key={customer.id} value={customer.id!}>
                  {customer.name}
                </MenuItem>
              ))
          ]}
        />
      </Box>
      <CustomTable<IUseCase>
        columns={columns}
        data={filteredUseCases!}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false,
          description: false
        }}
        initialStateFilter={{
          items: [{ field: 'status', operator: 'equals', value: 'Active' }]
        }}
      />
      <Dialog
        fullWidth
        keepMounted
        maxWidth="sm"
        open={isShowSyncGitHubDialog}
        onClose={handleCloseSyncDialog}
      >
        <IconButton
          onClick={handleCloseSyncDialog}
          sx={{
            position: 'absolute',
            top: 8,
            right: 8,
            color: 'grey.500'
          }}
        >
          <CloseIcon />
        </IconButton>
        <DialogTitle>Sync to GitHub</DialogTitle>
        <DialogContent dividers>
          <FormControlLabel
            control={
              <Checkbox
                checked={selectedIds.size === activeUseCases.length}
                indeterminate={
                  selectedIds.size > 0 &&
                  selectedIds.size < activeUseCases.length
                }
                onChange={handleSelectAllIds}
              />
            }
            label={
              <Box className="font-bold">
                Select All ({selectedIds.size} / {activeUseCases.length})
              </Box>
            }
          />
          <List dense sx={{ maxHeight: 400, overflow: 'auto', paddingLeft: 2 }}>
            {activeUseCases.map(
              (useCase: IUseCase, index: number): ReactElement => (
                <ListItem key={useCase.id} disablePadding>
                  <FormControlLabel
                    className="w-full"
                    control={
                      <Checkbox
                        size="small"
                        checked={selectedIds.has(useCase.id!)}
                        onChange={(): void => handleSelectId(useCase.id!)}
                      />
                    }
                    label={
                      <Box className={index === 0 ? 'mt-0' : 'mt-4'}>
                        <Box className="text-sm font-medium">
                          {useCase.name}
                        </Box>
                        <Box className="mt-0.5 flex flex-wrap gap-1">
                          {useCase.rules?.map((rule: IRule): ReactElement => (
                            <Chip
                              key={rule.id}
                              label={rule.tool?.code}
                              size="small"
                              variant="outlined"
                            />
                          ))}
                          {useCase.rules?.flatMap(
                            (rule: IRule): ReactElement[] =>
                              rule
                                .detailRules!.filter(
                                  (detailRule: IDetailRule): boolean =>
                                    !detailRule.customer?.isDataRBAC
                                )
                                .map(
                                  (detailRule: IDetailRule): ReactElement => (
                                    <Chip
                                      key={detailRule.id}
                                      label={`${rule.tool?.code} - ${detailRule.customer?.code}`}
                                      size="small"
                                      variant="outlined"
                                    />
                                  )
                                )
                          )}
                        </Box>
                      </Box>
                    }
                  />
                </ListItem>
              )
            )}
          </List>
        </DialogContent>
        <DialogActions className="m-3">
          <CustomButton
            label={`Sync ${selectedIds.size} detection(s)`}
            color="primary"
            isLoading={isAction}
            isDisable={isAction || selectedIds.size === 0}
            startIcon={<SyncIcon />}
            handleAction={handleSyncGitHub}
          />
        </DialogActions>
      </Dialog>
      {isShowConflictGitHubDialog && currentGitHubConflict && (
        <CustomConflictDialog
          title="to GitHub"
          path={currentGitHubConflict.filePath}
          leftLabel="Local"
          rightLabel="GitHub"
          leftContent={currentGitHubConflict.localContent!}
          rightContent={currentGitHubConflict.gheContent!}
          conflictIndex={githubConflictIndex}
          conflictsLength={githubConflicts.length}
          isLoading={isAction}
          handleClose={handleCloseConflictDialog}
          handleAction={handleConflictGitHub}
        />
      )}
    </Box>
  );
}
