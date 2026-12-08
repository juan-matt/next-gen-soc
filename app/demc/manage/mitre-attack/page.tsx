'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import useTactic from '@/hooks/useTactic';
import { ISyncLogItem, ITactic, ITechnique } from '@/interfaces/core';
import {
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  NavigateNext as NavigateNextIcon,
  Sync as SyncIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Collapse,
  IconButton,
  Paper,
  Skeleton
} from '@mui/material';
import { MouseEvent, ReactElement, useEffect, useState } from 'react';

export default function ManageMITREATTACKPage(): ReactElement {
  const {
    tactics = [],
    isLoading,
    isValidating,
    isAction,
    handleSync
  } = useTactic({
    withTechniques: true,
    withSubTechniques: true
  });

  const [isOpenDetail, setIsOpenDetail] = useState<boolean[][]>([]);
  const [syncLogs, setSyncLogs] = useState<ISyncLogItem[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  useEffect((): void => {
    setIsOpenDetail(
      tactics.map((tactic: ITactic): boolean[] =>
        Array(tactic.techniques!.length).fill(false)
      )
    );
  }, [tactics]);
  const toggleOpenDetail = (
    tacticIndex: number,
    techniqueIndex: number
  ): void => {
    setIsOpenDetail((prevState: boolean[][]): boolean[][] =>
      prevState.map((tacticRow: boolean[], _tacticIndex: number): boolean[] => {
        if (_tacticIndex !== tacticIndex) return tacticRow;
        return tacticRow.map(
          (isCollapsed: boolean, _techniqueIndex: number): boolean =>
            _techniqueIndex === techniqueIndex ? !isCollapsed : isCollapsed
        );
      })
    );
  };

  const [isOpenSyncDialog, setIsOpenSyncDialog] = useState<boolean>(false);
  const handleSyncDialog = async (): Promise<void> => {
    const { isSuccess, logs } = await handleSync();
    if (isSuccess) {
      setSyncLogs(logs);
      setExpandedKeys(new Set());
      setExpandedGroups(new Set());
      setIsOpenSyncDialog(false);
    }
  };
  const handleClose = (): void => {
    if (!isAction) setIsOpenSyncDialog(false);
  };

  const handleToggleKey = (key: string): void => {
    setExpandedKeys((prev: Set<string>): Set<string> => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const handleToggleGroup = (type: string): void => {
    setExpandedGroups((prev: Set<string>): Set<string> => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const classSeparator = (
    techniqueIndex: number,
    techniqueLength: number
  ): 'border-b' | '' =>
    techniqueIndex !== techniqueLength - 1 ? 'border-b' : '';
  const classOpenable = (subTechniqueLength: number): 'cursor-pointer' | '' =>
    subTechniqueLength > 0 ? 'cursor-pointer' : '';

  const handleRedirect = (event: MouseEvent, url: string): void => {
    event.stopPropagation();
    window.open(url, '_blank');
  };

  const SubTechniqueCard = (
    subTechnique: ITechnique,
    tacticIndex: number
  ): ReactElement => {
    return (
      <Box
        key={`${subTechnique.id}-${tacticIndex}`}
        onClick={(event: MouseEvent): void =>
          handleRedirect(event, subTechnique.url!)
        }
        className="ml-3 cursor-pointer py-2 text-sm hover:underline"
      >
        <span className="font-semibold">
          .{subTechnique.code!.split('.')[1]}
        </span>{' '}
        - {subTechnique.name!.split(':')[1]}
      </Box>
    );
  };

  const TechniqueCard = (
    technique: ITechnique,
    tacticIndex: number,
    techniqueIndex: number,
    techniqueLength: number
  ): ReactElement | undefined => {
    if (!technique.subTechniques) return;

    const subTechniqueLength = technique.subTechniques.length;
    return (
      <Box
        key={`${technique.id}-${tacticIndex}`}
        className={`mx-3 ${classSeparator(techniqueIndex, techniqueLength)}`}
        sx={{ borderColor: 'primary.main' }}
      >
        <Box
          onClick={(): void => toggleOpenDetail(tacticIndex, techniqueIndex)}
          className={`flex flex-row items-center justify-between py-2 ${classOpenable(subTechniqueLength)}`}
        >
          <Box>
            <Box
              onClick={(event: MouseEvent): void =>
                handleRedirect(event, technique.url!)
              }
              className="w-fit cursor-pointer hover:underline"
            >
              <span className="font-semibold">{technique.code}</span> -{' '}
              {technique.name}
            </Box>
            <Box className="text-xs">
              v{technique.version}
              {subTechniqueLength > 0 && (
                <span> • {subTechniqueLength} sub-techniques</span>
              )}
            </Box>
          </Box>
          {subTechniqueLength > 0 && (
            <Box>
              {isOpenDetail[tacticIndex] &&
              isOpenDetail[tacticIndex][techniqueIndex] ? (
                <ExpandLessIcon />
              ) : (
                <ExpandMoreIcon />
              )}
            </Box>
          )}
        </Box>
        <Collapse
          in={
            isOpenDetail[tacticIndex] &&
            isOpenDetail[tacticIndex][techniqueIndex]
          }
        >
          {technique.subTechniques.map(
            (subTechnique: ITechnique): ReactElement =>
              SubTechniqueCard(subTechnique, tacticIndex)
          )}
        </Collapse>
      </Box>
    );
  };

  const TacticCard = (
    tactic: ITactic,
    tacticIndex: number
  ): ReactElement | undefined => {
    if (!tactic.techniques) return;

    const techniqueLength = tactic.techniques.length;
    return (
      <Box key={tactic.id}>
        <Box
          className="w-md rounded-t-md px-3 py-2 text-white"
          sx={{ backgroundColor: 'primary.main' }}
        >
          <Box
            onClick={(event: MouseEvent): void =>
              handleRedirect(event, tactic.url!)
            }
            className="w-fit cursor-pointer hover:underline"
          >
            <span className="font-semibold">{tactic.code}</span> - {tactic.name}
          </Box>
          <Box className="text-xs">
            v{tactic.version} • {techniqueLength} techniques
          </Box>
        </Box>
        <Box
          className="rounded-b-md border-2"
          sx={{ borderColor: 'primary.main', color: 'text.primary' }}
        >
          {tactic.techniques.map(
            (
              technique: ITechnique,
              techniqueIndex: number
            ): ReactElement | undefined =>
              TechniqueCard(
                technique,
                tacticIndex,
                techniqueIndex,
                techniqueLength
              )
          )}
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
        <Box className="text-sm"><T>Manage</T></Box>
        <Box
          className="cursor-pointer text-sm font-bold hover:underline"
          onClick={(event: MouseEvent): void =>
            handleRedirect(event, 'https://attack.mitre.org/')
          }
        >
          MITRE ATT&CK
        </Box>
      </Breadcrumbs>
      <Box className="flex justify-end gap-2">
        <CustomButton
          label="Sync MITRE ATT&CK"
          fullWidth={false}
          isLoading={isAction}
          isDisable={isLoading || isValidating}
          startIcon={<SyncIcon />}
          handleAction={(): void => setIsOpenSyncDialog(true)}
        />
      </Box>
      {syncLogs.length > 0 && (
        <Paper variant="outlined" className="p-4">
          <Box className="mb-3 flex items-center justify-between">
            <Box className="text-sm font-bold"><T>Sync Changes</T></Box>
            <Box
              className="cursor-pointer text-xs hover:underline"
              onClick={(): void => setSyncLogs([])}
            >
              Dismiss
            </Box>
          </Box>
          <Box className="mb-3 flex flex-row gap-2">
            {[
              { label: 'Created', type: 'created', color: 'success.main' },
              { label: 'Updated', type: 'updated', color: 'warning.main' },
              { label: 'Restored', type: 'restored', color: 'info.main' },
              { label: 'Deleted', type: 'deleted', color: 'error.main' }
            ].map((group): ReactElement => (
              <Box
                key={group.label}
                className="rounded-md px-3 py-1 text-xs font-semibold"
                sx={{
                  color: group.color,
                  backgroundColor: `${group.color}15`
                }}
              >
                {
                  syncLogs.filter(
                    (log: ISyncLogItem): boolean => log.type === group.type
                  ).length
                }{' '}
                {group.label}
              </Box>
            ))}
          </Box>
          <Box className="space-y-1">
            {['created', 'updated', 'restored', 'deleted'].map(
              (type: string): ReactElement | null => {
                const items = syncLogs.filter(
                  (log: ISyncLogItem): boolean => log.type === type
                );
                if (items.length === 0) return null;
                const color =
                  type === 'created'
                    ? 'success.main'
                    : type === 'updated'
                      ? 'warning.main'
                      : type === 'restored'
                        ? 'info.main'
                        : 'error.main';
                const isGroupOpen = expandedGroups.has(type);
                return (
                  <Box key={type}>
                    <Box
                      className="flex cursor-pointer items-center gap-1"
                      onClick={(): void => handleToggleGroup(type)}
                    >
                      {isGroupOpen ? (
                        <ExpandLessIcon fontSize="small" sx={{ color }} />
                      ) : (
                        <ExpandMoreIcon fontSize="small" sx={{ color }} />
                      )}
                      <Box
                        className="text-xs font-semibold capitalize"
                        sx={{ color }}
                      >
                        {type} ({items.length})
                      </Box>
                    </Box>
                    <Collapse in={isGroupOpen}>
                      {items.map((item: ISyncLogItem): ReactElement => {
                        const key = `${item.type}::${item.code}`;
                        const isExpanded = expandedKeys.has(key);
                        const hasDetails = item.type !== 'deleted';
                        return (
                          <Box
                            key={key}
                            className="border-b"
                            sx={{ borderColor: 'divider' }}
                          >
                            <Box
                              className={`flex items-center justify-between py-1 ${hasDetails ? 'cursor-pointer' : ''}`}
                              onClick={
                                hasDetails
                                  ? (): void => handleToggleKey(key)
                                  : undefined
                              }
                            >
                              <Box className="text-sm">
                                <span className="font-medium">{item.code}</span>
                                <span className="mx-1">-</span>
                                <span>{item.name}</span>
                                <span
                                  className="ml-1 text-xs"
                                  style={{ opacity: 0.6 }}
                                >
                                  {item.category}
                                </span>
                              </Box>
                              {hasDetails && (
                                <IconButton size="small">
                                  {isExpanded ? (
                                    <ExpandLessIcon fontSize="small" />
                                  ) : (
                                    <ExpandMoreIcon fontSize="small" />
                                  )}
                                </IconButton>
                              )}
                            </Box>
                            {hasDetails && (
                              <Collapse in={isExpanded} unmountOnExit>
                                <Box
                                  className="space-y-1 pb-2 pl-2 text-xs"
                                  sx={{ color: 'text.secondary' }}
                                >
                                  {item.version && (
                                    <Box>Version: {item.version}</Box>
                                  )}
                                  {item.url && (
                                    <Box
                                      className="cursor-pointer hover:underline"
                                      sx={{ color: 'primary.main' }}
                                      onClick={(): void => {
                                        window.open(item.url, '_blank');
                                      }}
                                    >
                                      {item.url}
                                    </Box>
                                  )}
                                  {item.description && (
                                    <Box
                                      className="max-h-24 overflow-auto rounded bg-gray-50 p-2 dark:bg-white/5"
                                      dangerouslySetInnerHTML={{
                                        __html: item.description
                                      }}
                                    />
                                  )}
                                </Box>
                              </Collapse>
                            )}
                          </Box>
                        );
                      })}
                    </Collapse>
                  </Box>
                );
              }
            )}
          </Box>
        </Paper>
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
            {tactics.map(
              (
                tactic: ITactic,
                tacticIndex: number
              ): ReactElement | undefined => TacticCard(tactic, tacticIndex)
            )}
          </Box>
        </Box>
      )}
      <CustomConfirmationDialog
        name="Sync MITRE ATT&CK"
        isOpenDialog={isOpenSyncDialog}
        isLoading={isLoading || isValidating || isAction}
        handleClose={handleClose}
        handleAction={handleSyncDialog}
      />
    </Box>
  );
}
