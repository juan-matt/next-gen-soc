'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import CustomTextField from '@/components/custom/CustomTextField';
import useSession from '@/contexts/ContextSession';
import usePermission from '@/hooks/usePermission';
import useUser from '@/hooks/useUser';
import {
  IPermission,
  IPermissionGroup,
  IUser,
  IUserPermission
} from '@/interfaces/core';
import { convertDateTime } from '@/utils/datetime';
import {
  PersonAdd as AddUserIcon,
  Close as CloseIcon,
  Key as KeyIcon,
  PhonelinkErase as MfaResetIcon,
  NavigateNext as NavigateNextIcon,
  CoPresent as PermissionIcon,
  Person as PersonIcon,
  PersonOff as PersonOffIcon
} from '@mui/icons-material';
import {
  Avatar,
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
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow
} from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import {
  ChangeEvent,
  ReactElement,
  useCallback,
  useMemo,
  useState
} from 'react';

const EMPTY_NEW_USER = {
  name: '',
  email: '',
  username: '',
  password: '',
  isActive: true
};

export default function AdminUserPermissionPage(): ReactElement {
  const { session, hasPermission } = useSession();
  const canManage = hasPermission('user-permission.manage');

  const {
    permissions = [],
    isLoading: isLoadingPermission,
    isValidating: isValidatingPermission
  } = usePermission();
  const {
    users = [],
    isLoading: isLoadingUser,
    isValidating: isValidatingUser,
    isAction: isActionUser,
    handleToggleIsActive,
    handleUpdatePermissions,
    handleCreateUser,
    handleResetPassword,
    handleResetMfa
  } = useUser();

  // ===== Reset 2FA =====
  const [mfaUser, setMfaUser] = useState<IUser | null>(null);
  const [mfaReason, setMfaReason] = useState<string>('');
  const handleCloseMfaDialog = (): void => {
    setMfaUser(null);
    setMfaReason('');
  };
  const handleSaveMfaReset = async (): Promise<void> => {
    if (!mfaUser) return;
    if (await handleResetMfa(mfaUser.id!, mfaReason)) handleCloseMfaDialog();
  };

  // ===== Add user =====
  const [isOpenAddDialog, setIsOpenAddDialog] = useState<boolean>(false);
  const [newUser, setNewUser] = useState(EMPTY_NEW_USER);
  const handleChangeNewUser =
    (field: 'name' | 'email' | 'username' | 'password') =>
    (event: ChangeEvent<HTMLInputElement>): void =>
      setNewUser((prev) => ({ ...prev, [field]: event.target.value }));
  const handleCloseAddDialog = (): void => {
    setIsOpenAddDialog(false);
    setNewUser(EMPTY_NEW_USER);
  };
  const handleSaveNewUser = async (): Promise<void> => {
    const isSuccess = await handleCreateUser(newUser);
    if (isSuccess) handleCloseAddDialog();
  };

  // ===== Reset password =====
  const [passwordUser, setPasswordUser] = useState<IUser | null>(null);
  const [newPassword, setNewPassword] = useState<string>('');
  const [newUsername, setNewUsername] = useState<string>('');
  const handleOpenPasswordDialog = useCallback((user: IUser): void => {
    setPasswordUser(user);
    setNewPassword('');
    setNewUsername(user.username ?? '');
  }, []);
  const handleClosePasswordDialog = (): void => {
    setPasswordUser(null);
    setNewPassword('');
    setNewUsername('');
  };
  const handleSavePassword = async (): Promise<void> => {
    if (!passwordUser) return;
    const isSuccess = await handleResetPassword(
      passwordUser.id!,
      newPassword,
      newUsername !== (passwordUser.username ?? '') ? newUsername : undefined
    );
    if (isSuccess) handleClosePasswordDialog();
  };

  const [selectedUser, setSelectedUser] = useState<IUser | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isOpenDialog, setIsOpenDialog] = useState<boolean>(false);
  const handleOpenDialog = useCallback(
    (user: IUser): void => {
      if (!canManage) return;
      setSelectedUser(user);
      setSelectedIds(
        new Set(
          user.userPermissions
            ?.map(
              (userPermission: IUserPermission): string =>
                userPermission.permission!.id!
            )
            .filter(Boolean) ?? []
        )
      );
      setIsOpenDialog(true);
    },
    [canManage]
  );
  const handleCloseDialog = (): void => {
    setSelectedUser(null);
    setSelectedIds(new Set());
    setIsOpenDialog(false);
  };

  const generatePermissionGroup = (): IPermissionGroup[] => {
    const map = new Map<string, IPermissionGroup>();
    for (const permission of permissions!) {
      const menuName = permission.menu?.name ?? 'Other';
      if (!map.has(menuName)) map.set(menuName, { menuName });

      const group = map.get(menuName)!;
      if (permission.name?.endsWith('.view')) group.view = permission;
      else if (permission.name?.endsWith('.manage')) group.manage = permission;
    }
    return Array.from(map.values());
  };

  const allPermissionIds = permissions!.map(
    (permission: IPermission): string => permission.id!
  );
  const allViewPermissionIds = permissions!
    .filter((permission: IPermission): boolean =>
      permission.name!.endsWith('.view')
    )
    .map((permission: IPermission): string => permission.id!);

  const isAllPermissionSelected =
    allPermissionIds.length > 0 &&
    allPermissionIds.every((id: string): boolean => selectedIds.has(id));
  const isAllViewPermissionSelected =
    allViewPermissionIds.length > 0 &&
    allViewPermissionIds.every((id: string): boolean => selectedIds.has(id));

  const handleSelect = (id: string): void => {
    setSelectedIds((prevSelected: Set<string>): Set<string> => {
      const newSelected = new Set(prevSelected);
      if (newSelected.has(id)) newSelected.delete(id);
      else newSelected.add(id);
      return newSelected;
    });
  };
  const handleSelectAllPermission = (): void => {
    setSelectedIds(new Set(allPermissionIds));
  };
  const handleSelectAllViewPermission = (): void => {
    setSelectedIds((prevSelected: Set<string>): Set<string> => {
      const newSelected = new Set(prevSelected);
      for (const allViewPermissionId of allViewPermissionIds)
        newSelected.add(allViewPermissionId);
      return newSelected;
    });
  };
  const handleDeselectAllPermission = (): void => {
    setSelectedIds(new Set());
  };
  const handleDeselectAllViewPermission = (): void => {
    setSelectedIds((prevSelected: Set<string>): Set<string> => {
      const newSelected = new Set(prevSelected);
      for (const allViewPermissionId of allViewPermissionIds)
        newSelected.delete(allViewPermissionId);
      return newSelected;
    });
  };

  const handleSavePermissions = async (): Promise<void> => {
    if (!selectedUser) return;
    const isSuccess = await handleUpdatePermissions(
      selectedUser.id!,
      Array.from(selectedIds)
    );
    if (isSuccess) handleCloseDialog();
  };

  const columns = useMemo<GridColDef<IUser>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              getActions: (params: GridRowParams<IUser>): ReactElement[] => {
                return [
                  <GridActionsCellItem
                    key={1}
                    icon={<PermissionIcon />}
                    label="Change Permission"
                    title="Change Permission"
                    onClick={(): void => handleOpenDialog(params.row)}
                  />,
                  <GridActionsCellItem
                    showInMenu
                    key={4}
                    icon={<KeyIcon />}
                    label="Set Password"
                    onClick={(): void => handleOpenPasswordDialog(params.row)}
                  />,
                  ...(params.row.mfaEnabledAt && params.row.id !== session?.id
                    ? [
                        <GridActionsCellItem
                          showInMenu
                          key={5}
                          icon={<MfaResetIcon />}
                          label="Reset 2FA"
                          onClick={(): void => {
                            setMfaUser(params.row);
                            setMfaReason('');
                          }}
                        />
                      ]
                    : []),
                  ...(params.row.id !== session?.id
                    ? params.row.isActive
                      ? [
                          <GridActionsCellItem
                            showInMenu
                            key={2}
                            icon={<PersonOffIcon />}
                            label="Deactivate"
                            onClick={(): Promise<boolean> =>
                              handleToggleIsActive(params.row.id!, false)
                            }
                          />
                        ]
                      : [
                          <GridActionsCellItem
                            showInMenu
                            key={3}
                            icon={<PersonIcon />}
                            label="Activate"
                            onClick={(): Promise<boolean> =>
                              handleToggleIsActive(params.row.id!, true)
                            }
                          />
                        ]
                    : [])
                ];
              }
            }
          ] as GridColDef<IUser>[])
        : []),
      {
        type: 'string',
        field: 'image',
        headerName: 'Image',
        minWidth: 60,
        sortable: false,
        filterable: false,
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement => (
          <Avatar
            src={params.row.image ?? undefined}
            sx={{ width: 32, height: 32, fontSize: 13, marginY: 1 }}
          >
            {params.row.name?.charAt(0).toUpperCase()}
          </Avatar>
        )
      },
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'string',
        field: 'name',
        headerName: 'Name',
        minWidth: 200,
        hideable: false,
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement => (
          <Box className="font-semibold">{params.row.name ?? '-'}</Box>
        )
      },
      {
        type: 'string',
        field: 'username',
        headerName: 'Username',
        minWidth: 150,
        valueGetter: (_value: never, row: IUser): string => row.username ?? ''
      },
      {
        type: 'string',
        field: 'email',
        headerName: 'Email',
        minWidth: 280,
        hideable: false
      },
      {
        type: 'string',
        field: 'isActive',
        headerName: 'Status',
        minWidth: 120,
        valueGetter: (_value: never, row: IUser): string =>
          row.isActive ? 'Active' : 'Inactive',
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement => (
          <Chip
            label={params.row.isActive ? 'Active' : 'Inactive'}
            size="small"
            color={params.row.isActive ? 'success' : 'default'}
          />
        )
      },
      {
        type: 'string',
        field: 'mfaEnabledAt',
        headerName: '2FA',
        minWidth: 90,
        valueGetter: (_value: never, row: IUser): string =>
          row.mfaEnabledAt ? 'On' : 'Off',
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement => (
          <Chip
            label={params.row.mfaEnabledAt ? 'On' : 'Off'}
            size="small"
            variant="outlined"
            color={params.row.mfaEnabledAt ? 'success' : 'default'}
            title={
              params.row.mfaEnabledAt
                ? `Since ${convertDateTime(params.row.mfaEnabledAt)[0]}`
                : 'Not set up'
            }
          />
        )
      },
      {
        type: 'string',
        field: 'permissions',
        headerName: 'Permissions',
        minWidth: 400,
        sortable: false,
        valueGetter: (_value: never, row: IUser): string =>
          row.userPermissions
            ?.map(
              (userPermission: IUserPermission): string | null | undefined =>
                userPermission.permission?.name
            )
            .join(', ') ?? '',
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement => (
          <Box className="mb-1 flex flex-wrap">
            {params.row.userPermissions!.length > 0 ? (
              params.row.userPermissions!.map(
                (userPermission: IUserPermission): ReactElement => (
                  <Box key={userPermission.id} className="mt-1 mr-1">
                    <Chip
                      label={userPermission.permission!.name!}
                      size="small"
                      variant="outlined"
                    />
                  </Box>
                )
              )
            ) : (
              <Box className="text-sm text-gray-400">No Permission</Box>
            )}
          </Box>
        )
      },
      {
        type: 'string',
        field: 'lastLoginAt',
        headerName: 'Last Login',
        minWidth: 150,
        valueGetter: (_value: never, row: IUser): string =>
          row.lastLoginAt ? convertDateTime(row.lastLoginAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement | undefined => {
          if (!params.row.lastLoginAt) return;
          return <CustomTableDate date={params.row.lastLoginAt} />;
        }
      },
      {
        type: 'string',
        field: 'createdAt',
        headerName: 'Joined Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IUser): string =>
          row.createdAt ? convertDateTime(row.createdAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement | undefined => {
          if (!params.row.createdAt) return;
          return <CustomTableDate date={params.row.createdAt} />;
        }
      },
      {
        type: 'string',
        field: 'updatedAt',
        headerName: 'Last Updated Date',
        minWidth: 150,
        valueGetter: (_value: never, row: IUser): string =>
          row.updatedAt ? convertDateTime(row.updatedAt!)[0] : '',
        renderCell: (
          params: GridRenderCellParams<IUser, string>
        ): ReactElement | undefined => {
          if (!params.row.updatedAt) return;
          return <CustomTableDate date={params.row.updatedAt} />;
        }
      }
    ],
    [
      canManage,
      session?.id,
      handleToggleIsActive,
      handleOpenDialog,
      handleOpenPasswordDialog,
      setMfaUser
    ]
  );

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Admin</T></Box>
        <Box className="text-sm font-bold"><T>User & Permission</T></Box>
      </Breadcrumbs>
      {canManage && (
        <Box className="flex justify-end">
          <CustomButton
            label="Add User"
            fullWidth={false}
            startIcon={<AddUserIcon />}
            handleAction={(): void => setIsOpenAddDialog(true)}
          />
        </Box>
      )}
      <CustomTable<IUser>
        columns={columns}
        data={users!}
        isLoading={isLoadingUser || isValidatingUser}
        initialStateColumnVisibility={{
          id: false
        }}
      />
      {canManage && (
        <Dialog
          fullWidth
          keepMounted
          maxWidth="sm"
          open={isOpenDialog}
          onClose={(): void => {
            if (!isActionUser) handleCloseDialog();
          }}
        >
          <IconButton
            onClick={handleCloseDialog}
            sx={{ position: 'absolute', top: 8, right: 8, color: 'grey.500' }}
          >
            <CloseIcon />
          </IconButton>
          <DialogTitle>
            <Box>
              <Box className="font-bold">Edit Permissions</Box>
              {selectedUser?.name} — {selectedUser?.email}
            </Box>
          </DialogTitle>
          <DialogContent>
            <Box className="mb-3 flex flex-wrap gap-2">
              <CustomButton
                label={isAllPermissionSelected ? 'Deselect All' : 'Select All'}
                fullWidth={false}
                color="primary"
                variant="outlined"
                size="small"
                isDisable={isActionUser}
                handleAction={
                  isAllPermissionSelected
                    ? handleDeselectAllPermission
                    : handleSelectAllPermission
                }
              />
              <CustomButton
                label={
                  isAllViewPermissionSelected
                    ? 'Deselect All View'
                    : 'Select All View'
                }
                fullWidth={false}
                color="primary"
                variant="outlined"
                size="small"
                isDisable={isActionUser}
                handleAction={
                  isAllViewPermissionSelected
                    ? handleDeselectAllViewPermission
                    : handleSelectAllViewPermission
                }
              />
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 600 }}>Menu</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 600 }}>
                      View
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: 600 }}>
                      Manage
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {generatePermissionGroup().map(
                    (permissionGroup: IPermissionGroup): ReactElement => (
                      <TableRow key={permissionGroup.menuName}>
                        <TableCell>
                          <Box className="text-sm font-medium">
                            {permissionGroup.menuName}
                          </Box>
                        </TableCell>
                        <TableCell align="center">
                          {permissionGroup.view ? (
                            <Checkbox
                              size="small"
                              checked={selectedIds.has(
                                permissionGroup.view.id!
                              )}
                              disabled={isActionUser}
                              onChange={(): void =>
                                handleSelect(permissionGroup.view!.id!)
                              }
                            />
                          ) : (
                            <Box className="text-gray-300">—</Box>
                          )}
                        </TableCell>
                        <TableCell align="center">
                          {permissionGroup.manage ? (
                            <Checkbox
                              size="small"
                              checked={selectedIds.has(
                                permissionGroup.manage.id!
                              )}
                              disabled={isActionUser}
                              onChange={(): void =>
                                handleSelect(permissionGroup.manage!.id!)
                              }
                            />
                          ) : (
                            <Box className="text-gray-300">—</Box>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </DialogContent>
          <DialogActions className="mx-5 mb-5 gap-2">
            <CustomButton
              label="Cancel"
              color="inherit"
              variant="outlined"
              isLoading={isActionUser}
              isDisable={
                isLoadingUser ||
                isValidatingUser ||
                isLoadingPermission ||
                isValidatingPermission
              }
              handleAction={handleCloseDialog}
            />
            <CustomButton
              label="Save"
              isLoading={isActionUser}
              isDisable={
                isLoadingUser ||
                isValidatingUser ||
                isLoadingPermission ||
                isValidatingPermission
              }
              handleAction={handleSavePermissions}
            />
          </DialogActions>
        </Dialog>
      )}
      {canManage && (
        <Dialog
          fullWidth
          maxWidth="xs"
          open={isOpenAddDialog}
          onClose={(): void => {
            if (!isActionUser) handleCloseAddDialog();
          }}
        >
          <DialogTitle>
            <Box className="font-bold">Add User</Box>
          </DialogTitle>
          <DialogContent>
            <Box className="flex flex-col gap-3 pt-2">
              <CustomTextField
                label="Name"
                size="small"
                isRequired
                isAutoFocus
                value={newUser.name}
                handleChange={handleChangeNewUser('name')}
              />
              <CustomTextField
                label="Email"
                size="small"
                isRequired
                value={newUser.email}
                handleChange={handleChangeNewUser('email')}
              />
              <CustomTextField
                label="Username"
                size="small"
                isRequired
                helperText="Lowercase letters, numbers, dot, dash or underscore."
                value={newUser.username}
                handleChange={handleChangeNewUser('username')}
              />
              <CustomTextField
                label="Password"
                type="password"
                size="small"
                isRequired
                helperText="Minimum 8 characters."
                value={newUser.password}
                handleChange={handleChangeNewUser('password')}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={newUser.isActive}
                    onChange={(event): void =>
                      setNewUser((prev) => ({
                        ...prev,
                        isActive: event.target.checked
                      }))
                    }
                  />
                }
                label="Active"
              />
              <Box className="text-xs text-gray-500">
                After saving, use the Change Permission action to grant access.
              </Box>
            </Box>
          </DialogContent>
          <DialogActions className="mx-5 mb-5 gap-2">
            <CustomButton
              label="Cancel"
              color="inherit"
              variant="outlined"
              isDisable={isActionUser}
              handleAction={handleCloseAddDialog}
            />
            <CustomButton
              label="Save"
              isLoading={isActionUser}
              isDisable={
                !newUser.name.trim() ||
                !newUser.email.trim() ||
                !newUser.username.trim() ||
                newUser.password.length < 8
              }
              handleAction={handleSaveNewUser}
            />
          </DialogActions>
        </Dialog>
      )}
      {canManage && (
        <Dialog
          fullWidth
          maxWidth="xs"
          open={passwordUser !== null}
          onClose={(): void => {
            if (!isActionUser) handleClosePasswordDialog();
          }}
        >
          <DialogTitle>
            <Box>
              <Box className="font-bold">Set Password</Box>
              {passwordUser?.name} — {passwordUser?.email}
            </Box>
          </DialogTitle>
          <DialogContent>
            <Box className="flex flex-col gap-3 pt-2">
              <CustomTextField
                label="Username"
                size="small"
                isRequired
                value={newUsername}
                handleChange={(event): void =>
                  setNewUsername(event.target.value)
                }
              />
              <CustomTextField
                label="New Password"
                type="password"
                size="small"
                isRequired
                isAutoFocus
                helperText="Minimum 8 characters."
                value={newPassword}
                handleChange={(event): void =>
                  setNewPassword(event.target.value)
                }
              />
            </Box>
          </DialogContent>
          <DialogActions className="mx-5 mb-5 gap-2">
            <CustomButton
              label="Cancel"
              color="inherit"
              variant="outlined"
              isDisable={isActionUser}
              handleAction={handleClosePasswordDialog}
            />
            <CustomButton
              label="Save"
              isLoading={isActionUser}
              isDisable={newPassword.length < 8 || !newUsername.trim()}
              handleAction={handleSavePassword}
            />
          </DialogActions>
        </Dialog>
      )}
      {canManage && (
        <Dialog
          fullWidth
          maxWidth="xs"
          open={mfaUser !== null}
          onClose={(): void => {
            if (!isActionUser) handleCloseMfaDialog();
          }}
        >
          <DialogTitle>
            <Box>
              <Box className="font-bold">Reset 2FA</Box>
              {mfaUser?.name} — {mfaUser?.email}
            </Box>
          </DialogTitle>
          <DialogContent>
            <Box className="flex flex-col gap-3 pt-2">
              <Box className="text-sm">
                Removes this user&apos;s authenticator and recovery codes. They log in with the
                password only and can set up 2FA again in Account &gt; Security. Use it when the
                user lost their phone and their recovery codes, after checking it is really them.
              </Box>
              <CustomTextField
                label="Reason (kept for audit)"
                size="small"
                isRequired
                isAutoFocus
                value={mfaReason}
                handleChange={(event): void => setMfaReason(event.target.value)}
              />
            </Box>
          </DialogContent>
          <DialogActions className="mx-5 mb-5 gap-2">
            <CustomButton
              label="Cancel"
              color="inherit"
              variant="outlined"
              isDisable={isActionUser}
              handleAction={handleCloseMfaDialog}
            />
            <CustomButton
              label="Reset 2FA"
              color="error"
              isLoading={isActionUser}
              isDisable={!mfaReason.trim()}
              handleAction={handleSaveMfaReset}
            />
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
}
