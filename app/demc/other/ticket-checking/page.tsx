'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableColumnInfo from '@/components/custom/CustomTableColumnInfo';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import useTicketRecord from '@/hooks/useTicketRecord';
import { ITicketRecord } from '@/interfaces/core';
import { convertDateTime, convertDateTimeInterval } from '@/utils/datetime';
import {
  NavigateNext as NavigateNextIcon,
  Cancel as NoIcon,
  Pending as PendingIcon,
  SyncAlt as SyncAltIcon,
  SyncDisabled as SyncDisabledIcon,
  Timeline as TimelineIcon,
  CheckCircle as YesIcon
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
  Drawer,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  Tooltip
} from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { ReactElement, useMemo, useState } from 'react';

// Jira site for ticket links, e.g. https://your-site.atlassian.net (optional, set at build time).
const JIRA_BROWSE_URL = process.env.NEXT_PUBLIC_JIRA_URL ?? '';

const isTicketRecordComplete = (ticketRecord: ITicketRecord): boolean =>
  !!ticketRecord.isSync &&
  !!ticketRecord.isSyncCompletely &&
  !!ticketRecord.emailSent &&
  !!ticketRecord.isClosed;

export default function OtherTicketCheckingPage(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('ticket-checking.manage');

  const {
    ticketRecords = [],
    isLoading,
    isValidating,
    isAction,
    handleForceSync,
    handleForceSyncMultiple
  } = useTicketRecord();

  const [filters, setFilters] = useState({
    notSynced: false,
    partiallySynced: false,
    notEmail: false,
    notClosed: false
  });
  const handleToggleFilter = (key: keyof typeof filters): void =>
    setFilters((prevState) => ({ ...prevState, [key]: !prevState[key] }));
  const filteredTicketRecords = useMemo(
    (): ITicketRecord[] =>
      ticketRecords!.filter(
        (ticketRecord: ITicketRecord): boolean =>
          !(filters.notSynced && ticketRecord.isSync) &&
          !(filters.partiallySynced && ticketRecord.isSyncCompletely) &&
          !(filters.notEmail && ticketRecord.emailSent) &&
          !(filters.notClosed && ticketRecord.isClosed)
      ),
    [ticketRecords, filters]
  );
  const syncableTicketRecords = useMemo(
    (): ITicketRecord[] =>
      ticketRecords!.filter(
        (ticketRecord: ITicketRecord): boolean =>
          !isTicketRecordComplete(ticketRecord)
      ),
    [ticketRecords]
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const handleSelectAllIds = (): void => {
    if (selectedIds.size === syncableTicketRecords.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(
        new Set(
          syncableTicketRecords.map(
            (ticketRecord: ITicketRecord): string => ticketRecord.id!
          )
        )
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

  const [isShowDialog, setIsShowDialog] = useState<boolean>(false);
  const handleOpenDialog = (): void => {
    setSelectedIds(
      new Set(
        syncableTicketRecords.map(
          (ticketRecord: ITicketRecord): string => ticketRecord.id!
        )
      )
    );
    setIsShowDialog(true);
  };
  const handleCloseDialog = (): void => setIsShowDialog(false);
  const handleForceSyncTickets = async (): Promise<void> => {
    await handleForceSyncMultiple([...selectedIds]);
    setIsShowDialog(false);
  };

  const [ticketRecordTimeline, setTicketRecordTimeline] =
    useState<ITicketRecord | null>(null);

  const columns = useMemo<GridColDef<ITicketRecord>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Action',
              getActions: (
                params: GridRowParams<ITicketRecord>
              ): ReactElement[] => {
                return [
                  <GridActionsCellItem
                    key={1}
                    icon={<SyncAltIcon />}
                    label={
                      isTicketRecordComplete(params.row)
                        ? 'Already Complete'
                        : 'Force Sync'
                    }
                    disabled={isAction || isTicketRecordComplete(params.row)}
                    onClick={(): void => void handleForceSync(params.row.id!)}
                  />,
                  <GridActionsCellItem
                    key={2}
                    icon={<TimelineIcon />}
                    label="Timeline"
                    onClick={(): void => setTicketRecordTimeline(params.row)}
                  />
                ];
              }
            }
          ] as GridColDef<ITicketRecord>[])
        : []),
      {
        type: 'string',
        field: 'soarCaseId',
        headerName: 'SOAR - Case ID',
        minWidth: 130,
        hideable: false
      },
      {
        type: 'string',
        field: 'soarCaseName',
        headerName: 'SOAR - Case Name',
        minWidth: 300,
        flex: 1
      },
      {
        type: 'string',
        field: 'soarTags',
        headerName: 'SOAR - Ticket Key',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'soarEnvironment',
        headerName: 'SOAR - Environment',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'soarAssignee',
        headerName: 'SOAR - Assignee',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'soarCreatedAt',
        headerName: 'SOAR - Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: ITicketRecord): string =>
          row.soarCreatedAt ? convertDateTime(row.soarCreatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement | undefined => {
          if (!params.row.soarCreatedAt) return;
          return <CustomTableDate date={params.row.soarCreatedAt} />;
        }
      },
      {
        type: 'string',
        field: 'jiraTicketKey',
        headerName: 'JIRA - Ticket Key',
        minWidth: 180,
        renderCell: (params: GridRenderCellParams<ITicketRecord>) => {
          const key = params.row.jiraTicketKey;
          if (!key) return '';
          if (!JIRA_BROWSE_URL) return key;
          const url = `${JIRA_BROWSE_URL.replace(/\/+$/, '')}/browse/${key}`;
          return (
            <Tooltip title={url} arrow>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                style={{ color: '#1976d2', textDecoration: 'underline' }}
              >
                {key}
              </a>
            </Tooltip>
          );
        }
      },
      {
        type: 'string',
        field: 'jiraSummary',
        headerName: 'JIRA - Summary',
        minWidth: 300
      },
      {
        type: 'string',
        field: 'jiraCaseId',
        headerName: 'JIRA - Case ID',
        minWidth: 130
      },
      {
        type: 'string',
        field: 'jiraStatus',
        headerName: 'JIRA - Status',
        minWidth: 150
      },

      {
        type: 'string',
        field: 'jiraAssignee',
        headerName: 'JIRA - Assignee',
        minWidth: 150
      },

      {
        type: 'string',
        field: 'jiraTTD',
        headerName: 'JIRA - TTD (Elapsed)',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'jiraTTR',
        headerName: 'JIRA - TTR (Elapsed)',
        minWidth: 150
      },
      {
        type: 'string',
        field: 'jiraFirstEvent',
        headerName: 'JIRA - First Event',
        minWidth: 150,
        valueGetter: (_value: never, row: ITicketRecord): string =>
          row.jiraFirstEvent ? convertDateTime(row.jiraFirstEvent!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement | undefined => {
          if (!params.row.jiraFirstEvent) return;
          return <CustomTableDate date={params.row.jiraFirstEvent} />;
        }
      },
      {
        type: 'string',
        field: 'jiraFirstAlert',
        headerName: 'JIRA - First Alert',
        minWidth: 150,
        valueGetter: (_value: never, row: ITicketRecord): string =>
          row.jiraFirstAlert ? convertDateTime(row.jiraFirstAlert!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement | undefined => {
          if (!params.row.jiraFirstAlert) return;
          return <CustomTableDate date={params.row.jiraFirstAlert} />;
        }
      },
      {
        type: 'string',
        field: 'jiraCreatedAt',
        headerName: 'JIRA - Created Date',
        minWidth: 150,
        valueGetter: (_value: never, row: ITicketRecord): string =>
          row.jiraCreatedAt ? convertDateTime(row.jiraCreatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement | undefined => {
          if (!params.row.jiraCreatedAt) return;
          return <CustomTableDate date={params.row.jiraCreatedAt} />;
        }
      },
      {
        type: 'boolean',
        field: 'isSync',
        headerName: 'Sync',
        minWidth: 110,
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement => (
          <Chip
            label={params.row.isSync ? 'Synced' : 'Not Synced'}
            size="small"
            color={params.row.isSync ? 'success' : 'error'}
            icon={params.row.isSync ? <SyncAltIcon /> : <SyncDisabledIcon />}
          />
        )
      },
      {
        type: 'boolean',
        field: 'isSyncCompletely',
        headerName: 'Sync Completely',
        minWidth: 130,
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement => (
          <Chip
            label={params.row.isSyncCompletely ? 'Completely' : 'Partially'}
            size="small"
            color={params.row.isSyncCompletely ? 'success' : 'error'}
            icon={
              params.row.isSyncCompletely ? (
                <SyncAltIcon />
              ) : (
                <SyncDisabledIcon />
              )
            }
          />
        )
      },
      {
        type: 'boolean',
        field: 'emailSent',
        headerName: 'Email Sent',
        minWidth: 130,
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement => {
          const status = params.row.jiraStatus?.toUpperCase() ?? '';
          const isSkipped =
            params.row.emailSent &&
            [
              'FALSE POSITIVE',
              'DUPLICATE',
              'CANCELLED',
              'MAINTANANCE'
            ].includes(status);
          return (
            <Chip
              label={
                isSkipped ? 'Skip' : params.row.emailSent ? 'Sent' : 'Pending'
              }
              size="small"
              color={
                isSkipped
                  ? 'default'
                  : params.row.emailSent
                    ? 'success'
                    : 'warning'
              }
              icon={
                isSkipped ? (
                  <NoIcon />
                ) : params.row.emailSent ? (
                  <YesIcon />
                ) : (
                  <PendingIcon />
                )
              }
            />
          );
        }
      },
      {
        type: 'string',
        field: 'emailSentAt',
        headerName: 'Email Sent At',
        minWidth: 150,
        valueGetter: (_value: never, row: ITicketRecord): string =>
          row.emailSentAt ? convertDateTime(row.emailSentAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement | undefined => {
          if (!params.row.emailSentAt) return;
          return <CustomTableDate date={params.row.emailSentAt} />;
        }
      },
      {
        type: 'boolean',
        field: 'isClosed',
        headerName: 'Ticket Closed',
        minWidth: 130,
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement => (
          <Chip
            label={params.row.isClosed ? 'Closed' : 'Open'}
            size="small"
            color={params.row.isClosed ? 'success' : 'default'}
            icon={params.row.isClosed ? <YesIcon /> : <PendingIcon />}
          />
        )
      },
      {
        type: 'boolean',
        field: 'isComplete',
        headerName: 'Record Complete',
        minWidth: 190,
        valueGetter: (_value: never, row: ITicketRecord): boolean =>
          isTicketRecordComplete(row),
        renderHeader: (): ReactElement => (
          <CustomTableColumnInfo
            label="Record Complete"
            description={
              <Box className="space-y-1 py-1 text-xs">
                <Box>
                  Combines Sync, Sync Completely, Email Sent, and Ticket Closed.
                  Not stored in the database.
                </Box>
                <Box className="font-semibold">When complete:</Box>
                <Box component="ul" className="list-disc space-y-0.5 pl-4">
                  <Box component="li">All sync jobs skip the record.</Box>
                  <Box component="li">Force Sync is disabled.</Box>
                  <Box component="li">
                    Deleted automatically on the 1st and 15th, but only once the
                    record is at least 14 days old.
                  </Box>
                </Box>
              </Box>
            }
          />
        ),
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, boolean>
        ): ReactElement => {
          const isComplete = isTicketRecordComplete(params.row);
          return (
            <Chip
              label={isComplete ? 'Complete' : 'Incomplete'}
              size="small"
              color={isComplete ? 'success' : 'warning'}
              icon={isComplete ? <YesIcon /> : <PendingIcon />}
            />
          );
        }
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'First Sync Time',
        minWidth: 150,
        valueGetter: (_value: never, row: ITicketRecord): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement | undefined => {
          if (!params.row.createdAt) return;
          return <CustomTableDate date={params.row.createdAt} />;
        }
      },
      {
        type: 'string',
        field: 'updatedAt',
        headerName: 'Last Sync Time',
        minWidth: 150,
        valueGetter: (_value: never, row: ITicketRecord): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<ITicketRecord, string>
        ): ReactElement | undefined => {
          if (!params.row.updatedAt) return;
          return <CustomTableDate date={params.row.updatedAt} />;
        }
      }
    ],
    [isAction, canManage, handleForceSync]
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Other</T></Box>
        <Box className="text-sm font-bold"><T>Ticket Checking</T></Box>
      </Breadcrumbs>

      <Box className="mt-4 flex flex-col-reverse justify-between gap-2 lg:flex-row lg:items-center">
        <Box className="flex justify-around gap-2 sm:justify-start">
          <Chip
            label="Not Synced"
            color={filters.notSynced ? 'warning' : 'default'}
            variant={filters.notSynced ? 'filled' : 'outlined'}
            icon={<SyncDisabledIcon />}
            onClick={(): void => handleToggleFilter('notSynced')}
            clickable
          />
          <Chip
            label="Partially Synced"
            color={filters.partiallySynced ? 'warning' : 'default'}
            variant={filters.partiallySynced ? 'filled' : 'outlined'}
            icon={<SyncDisabledIcon />}
            onClick={(): void => handleToggleFilter('partiallySynced')}
            clickable
          />
          <Chip
            label="Not Email"
            color={filters.notEmail ? 'warning' : 'default'}
            variant={filters.notEmail ? 'filled' : 'outlined'}
            icon={<PendingIcon />}
            onClick={(): void => handleToggleFilter('notEmail')}
            clickable
          />
          <Chip
            label="Not Closed"
            color={filters.notClosed ? 'warning' : 'default'}
            variant={filters.notClosed ? 'filled' : 'outlined'}
            icon={<PendingIcon />}
            onClick={(): void => handleToggleFilter('notClosed')}
            clickable
          />
        </Box>
        {canManage && (
          <CustomButton
            label={`Force Sync (${syncableTicketRecords.length})`}
            fullWidth={false}
            color="primary"
            variant="outlined"
            isDisable={
              isLoading ||
              isValidating ||
              isAction ||
              syncableTicketRecords.length === 0
            }
            startIcon={<SyncAltIcon />}
            handleAction={handleOpenDialog}
          />
        )}
      </Box>
      <CustomTable<ITicketRecord>
        columns={columns}
        data={filteredTicketRecords}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false,
          soarEnvironment: false,
          soarCreatedAt: false,
          jiraTTD: false,
          jiraTTR: false,
          jiraFirstEvent: false,
          jiraFirstAlert: false,
          jiraCreatedAt: false
        }}
      />
      <Dialog
        fullWidth
        keepMounted
        maxWidth="sm"
        open={isShowDialog}
        onClose={handleCloseDialog}
      >
        <DialogTitle>Force Sync Ticket</DialogTitle>
        <DialogContent dividers>
          <FormControlLabel
            control={
              <Checkbox
                checked={selectedIds.size === syncableTicketRecords.length}
                indeterminate={
                  selectedIds.size > 0 &&
                  selectedIds.size < syncableTicketRecords.length
                }
                onChange={handleSelectAllIds}
              />
            }
            label={
              <Box className="font-bold">
                Select All ({selectedIds.size} / {syncableTicketRecords.length})
              </Box>
            }
          />
          <List dense sx={{ maxHeight: 400, overflow: 'auto', paddingLeft: 2 }}>
            {syncableTicketRecords.map(
              (ticketRecord: ITicketRecord): ReactElement => (
                <ListItem key={ticketRecord.id} disablePadding>
                  <FormControlLabel
                    className="w-full"
                    control={
                      <Checkbox
                        size="small"
                        checked={selectedIds.has(ticketRecord.id!)}
                        onChange={(): void => handleSelectId(ticketRecord.id!)}
                      />
                    }
                    label={
                      <ListItemText
                        primary={
                          <Box className="text-sm font-medium">
                            {ticketRecord.jiraTicketKey} |{' '}
                            {ticketRecord.jiraStatus ?? 'Unknown'}
                          </Box>
                        }
                        secondary={`[${ticketRecord.soarCaseId}] ${ticketRecord.soarCaseName}`}
                      />
                    }
                  />
                </ListItem>
              )
            )}
          </List>
        </DialogContent>
        <DialogActions className="m-3">
          <CustomButton
            label={`Sync ${selectedIds.size} record(s)`}
            color="primary"
            isLoading={isAction}
            isDisable={isAction || selectedIds.size === 0}
            startIcon={<SyncAltIcon />}
            handleAction={handleForceSyncTickets}
          />
        </DialogActions>
      </Dialog>
      <Drawer
        anchor="right"
        open={!!ticketRecordTimeline}
        onClose={(): void => setTicketRecordTimeline(null)}
        slotProps={{ paper: { sx: { width: 420, p: 3 } } }}
      >
        {ticketRecordTimeline && (
          <Box>
            <Box className="text-lg font-bold">
              {`${ticketRecordTimeline.jiraTicketKey} (${ticketRecordTimeline.jiraStatus ?? 'Unknown'})`}
            </Box>
            <Box>
              {`[${ticketRecordTimeline.soarCaseId}] ${ticketRecordTimeline.soarCaseName}`}
            </Box>
            <Box className="relative mt-8 space-y-4 border-l-2 border-gray-200 pl-6">
              {[
                {
                  label: 'First Event',
                  date: ticketRecordTimeline.jiraFirstEvent
                },
                {
                  label: 'First Alert',
                  date: ticketRecordTimeline.jiraFirstAlert
                },
                {
                  label: 'SOAR Case Created',
                  date: ticketRecordTimeline.soarCreatedAt
                },
                {
                  label: 'JIRA Ticket Created',
                  date: ticketRecordTimeline.jiraCreatedAt
                },
                {
                  label: 'Email Sent',
                  date: ticketRecordTimeline.emailSentAt
                },
                {
                  label: 'Record First Synced',
                  date: ticketRecordTimeline.createdAt
                },
                {
                  label: 'Record Last Synced',
                  date: ticketRecordTimeline.updatedAt
                }
              ]
                .filter(
                  (ticketRecordTimelineDate): Date | null | undefined =>
                    ticketRecordTimelineDate.date
                )
                .sort(
                  (
                    ticketRecordTimelineDateA,
                    ticketRecordTimelineDateB
                  ): number =>
                    new Date(ticketRecordTimelineDateA.date!).getTime() -
                    new Date(ticketRecordTimelineDateB.date!).getTime()
                )
                .map(
                  (
                    ticketRecordTimelineDate,
                    index: number,
                    ticketRecordsTimelineDate
                  ): ReactElement => {
                    const [date, interval] = convertDateTimeInterval(
                      ticketRecordTimelineDate.date!,
                      ticketRecordsTimelineDate[index - 1]?.date ?? null
                    );

                    return (
                      <Box
                        key={ticketRecordTimelineDate.label}
                        className="relative pb-2"
                      >
                        <Box
                          className={`absolute top-[5px] -left-[33px] h-4 w-4 rounded-full border border-white bg-gray-600`}
                        />
                        <Box className="font-bold">
                          {ticketRecordTimelineDate.label}
                        </Box>
                        <Box className="text-sm text-gray-500">{date}</Box>
                        {interval && (
                          <Box className="mt-0.5 text-xs text-gray-400 italic">
                            + {interval}
                          </Box>
                        )}
                      </Box>
                    );
                  }
                )}
            </Box>
          </Box>
        )}
      </Drawer>
    </Box>
  );
}
