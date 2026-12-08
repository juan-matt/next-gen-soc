'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import useSession from '@/contexts/ContextSession';
import {
  IAiProvider,
  IMcpConnector,
  useAiProvider,
  useMcpConnector
} from '@/hooks/useAiSettings';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  NavigateNext as NavigateNextIcon,
  NetworkCheck as TestIcon,
  Star as StarIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip
} from '@mui/material';
import {
  GridActionsCellItem,
  GridActionsCellItemProps,
  GridColDef,
  GridRenderCellParams,
  GridRowParams
} from '@mui/x-data-grid';
import { ReactElement, useMemo, useState } from 'react';

// ===== Shared =====

const PROVIDERS: {
  value: string;
  label: string;
  defaultModel: string;
  baseUrlHint: string;
  needsKey: boolean;
  needsUrl: boolean;
}[] = [
  {
    value: 'anthropic',
    label: 'Anthropic (Claude)',
    defaultModel: 'claude-opus-5-5',
    baseUrlHint: 'Optional. Default: https://api.anthropic.com',
    needsKey: true,
    needsUrl: false
  },
  {
    value: 'openai',
    label: 'OpenAI',
    defaultModel: '',
    baseUrlHint: 'Optional. Default: https://api.openai.com/v1',
    needsKey: true,
    needsUrl: false
  },
  {
    value: 'gemini',
    label: 'Google Gemini',
    defaultModel: '',
    baseUrlHint:
      'Optional. Default: https://generativelanguage.googleapis.com/v1beta',
    needsKey: true,
    needsUrl: false
  },
  {
    value: 'azure-openai',
    label: 'Azure OpenAI',
    defaultModel: '',
    baseUrlHint: 'Required. e.g. https://<resource>.openai.azure.com',
    needsKey: true,
    needsUrl: true
  },
  {
    value: 'openai-compatible',
    label: 'OpenAI-compatible (OpenRouter, Groq, vLLM, …)',
    defaultModel: '',
    baseUrlHint: 'Required. e.g. https://openrouter.ai/api/v1',
    needsKey: false,
    needsUrl: true
  },
  {
    value: 'ollama',
    label: 'Ollama (self-hosted)',
    defaultModel: '',
    baseUrlHint: 'Required. e.g. http://ollama:11434',
    needsKey: false,
    needsUrl: true
  }
];
const providerLabel = (value: string): string =>
  PROVIDERS.find((provider) => provider.value === value)?.label ?? value;

function TestStatus(props: {
  isSuccess: boolean | null;
  message: string | null;
}): ReactElement {
  if (props.isSuccess === null) {
    return <Chip label="Not tested" size="small" variant="outlined" />;
  }
  return (
    <Tooltip title={props.message ?? ''}>
      <Chip
        label={props.isSuccess ? 'OK' : 'Failed'}
        size="small"
        color={props.isSuccess ? 'success' : 'error'}
      />
    </Tooltip>
  );
}

function SecretField(props: {
  label: string;
  value: string;
  hint: string | null;
  isEditing: boolean;
  isClearing: boolean;
  required: boolean;
  onChange: (value: string) => void;
  onToggleClear: (clear: boolean) => void;
}): ReactElement {
  const hasExisting = props.isEditing && !!props.hint;
  return (
    <Box className="flex flex-col gap-1">
      <TextField
        size="small"
        type="password"
        autoComplete="new-password"
        label={props.label}
        required={props.required && !hasExisting}
        disabled={props.isClearing}
        value={props.value}
        placeholder={
          hasExisting ? `Saved (${props.hint}). Leave blank to keep.` : ''
        }
        slotProps={{ inputLabel: { shrink: hasExisting || undefined } }}
        onChange={(event): void => props.onChange(event.target.value)}
      />
      {hasExisting && !props.required && (
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={props.isClearing}
              onChange={(event): void =>
                props.onToggleClear(event.target.checked)
              }
            />
          }
          label={<Box className="text-xs">Remove saved secret</Box>}
        />
      )}
    </Box>
  );
}

// ===== LLM providers =====

const EMPTY_PROVIDER = {
  name: '',
  provider: 'anthropic',
  baseUrl: '',
  model: 'claude-opus-5-5',
  apiKey: '',
  clearApiKey: false,
  isDefault: false,
  isActive: true
};

function ProvidersTab({ canManage }: { canManage: boolean }): ReactElement {
  const {
    items,
    isLoading,
    isValidating,
    isAction,
    handleCreate,
    handleUpdate,
    handleDelete,
    handleTest
  } = useAiProvider();

  const [editing, setEditing] = useState<IAiProvider | null>(null);
  const [isOpenForm, setIsOpenForm] = useState<boolean>(false);
  const [form, setForm] = useState(EMPTY_PROVIDER);
  const [deleting, setDeleting] = useState<IAiProvider | null>(null);
  const [testResult, setTestResult] = useState<{
    name: string;
    message: string;
    isSuccess: boolean;
    models: string[];
  } | null>(null);

  const preset = PROVIDERS.find((p) => p.value === form.provider)!;

  const openCreate = (): void => {
    setEditing(null);
    setForm({ ...EMPTY_PROVIDER, isDefault: items.length === 0 });
    setIsOpenForm(true);
  };
  const openEdit = (row: IAiProvider): void => {
    setEditing(row);
    setForm({
      name: row.name,
      provider: row.provider,
      baseUrl: row.baseUrl ?? '',
      model: row.model,
      apiKey: '',
      clearApiKey: false,
      isDefault: row.isDefault,
      isActive: row.isActive
    });
    setIsOpenForm(true);
  };
  const closeForm = (): void => {
    setIsOpenForm(false);
    setEditing(null);
  };
  const save = async (): Promise<void> => {
    const isSuccess = editing
      ? await handleUpdate(editing.id, form)
      : await handleCreate(form);
    if (isSuccess) closeForm();
  };
  const test = async (row: IAiProvider): Promise<void> => {
    const response = await handleTest(row.id);
    setTestResult({
      name: row.name,
      message: response.message,
      isSuccess: response.isSuccess,
      models: response.data?.models ?? []
    });
  };

  const hasKey = !!form.apiKey || (!!editing?.apiKeyHint && !form.clearApiKey);
  const isFormValid =
    !!form.name.trim() &&
    !!form.model.trim() &&
    (!preset.needsUrl || !!form.baseUrl.trim()) &&
    (!preset.needsKey || hasKey);

  const columns = useMemo<GridColDef<IAiProvider>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              minWidth: 110,
              getActions: (
                params: GridRowParams<IAiProvider>
              ): ReactElement[] => [
                <GridActionsCellItem
                  key="test"
                  icon={<TestIcon />}
                  label="Test Connection"
                  title="Test Connection"
                  onClick={(): Promise<void> => test(params.row)}
                />,
                <GridActionsCellItem
                  key="edit"
                  icon={<EditIcon />}
                  label="Edit"
                  title="Edit"
                  onClick={(): void => openEdit(params.row)}
                />,
                ...(!params.row.isDefault
                  ? [
                      <GridActionsCellItem
                        showInMenu
                        key="default"
                        icon={<StarIcon />}
                        label="Set as Default"
                        onClick={(): Promise<boolean> =>
                          handleUpdate(params.row.id, { isDefault: true })
                        }
                      />
                    ]
                  : []),
                <GridActionsCellItem
                  showInMenu
                  key="delete"
                  icon={<DeleteIcon />}
                  label="Delete"
                  onClick={(): void => setDeleting(params.row)}
                />
              ]
            }
          ] as GridColDef<IAiProvider>[])
        : []),
      {
        type: 'string',
        field: 'name',
        headerName: 'Name',
        minWidth: 200,
        renderCell: (
          params: GridRenderCellParams<IAiProvider, string>
        ): ReactElement => (
          <Box className="flex items-center gap-2 font-semibold">
            {params.row.name}
            {params.row.isDefault && (
              <Chip label="Default" size="small" color="secondary" />
            )}
          </Box>
        )
      },
      {
        type: 'string',
        field: 'provider',
        headerName: 'Provider',
        minWidth: 200,
        valueGetter: (_value: never, row: IAiProvider): string =>
          providerLabel(row.provider)
      },
      { type: 'string', field: 'model', headerName: 'Model', minWidth: 200 },
      {
        type: 'string',
        field: 'apiKeyHint',
        headerName: 'API Key',
        minWidth: 110,
        valueGetter: (_value: never, row: IAiProvider): string =>
          row.apiKeyHint ?? '—'
      },
      {
        type: 'string',
        field: 'baseUrl',
        headerName: 'Base URL',
        minWidth: 220,
        valueGetter: (_value: never, row: IAiProvider): string =>
          row.baseUrl ?? 'Default'
      },
      {
        type: 'string',
        field: 'isActive',
        headerName: 'Status',
        minWidth: 100,
        valueGetter: (_value: never, row: IAiProvider): string =>
          row.isActive ? 'Active' : 'Inactive',
        renderCell: (
          params: GridRenderCellParams<IAiProvider, string>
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
        field: 'lastTestSuccess',
        headerName: 'Last Test',
        minWidth: 110,
        valueGetter: (_value: never, row: IAiProvider): string =>
          row.lastTestSuccess === null
            ? 'Not tested'
            : row.lastTestSuccess
              ? 'OK'
              : 'Failed',
        renderCell: (
          params: GridRenderCellParams<IAiProvider, string>
        ): ReactElement => (
          <TestStatus
            isSuccess={params.row.lastTestSuccess}
            message={params.row.lastTestMessage}
          />
        )
      },
      {
        type: 'string',
        field: 'lastTestedAt',
        headerName: 'Last Tested',
        minWidth: 150,
        renderCell: (
          params: GridRenderCellParams<IAiProvider, string>
        ): ReactElement | undefined =>
          params.row.lastTestedAt ? (
            <CustomTableDate date={new Date(params.row.lastTestedAt)} />
          ) : undefined
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canManage, items]
  );

  return (
    <Box className="space-y-3">
      <Box className="flex items-center justify-between gap-3">
        <Box className="text-sm text-gray-500">
          API keys for AI (LLM) providers. Keys are stored encrypted and are
          never shown again after saving.
        </Box>
        {canManage && (
          <CustomButton
            label="Add Provider"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={openCreate}
          />
        )}
      </Box>
      <CustomTable<IAiProvider>
        columns={columns}
        data={items}
        isLoading={isLoading || isValidating}
      />

      <Dialog
        fullWidth
        maxWidth="sm"
        open={isOpenForm}
        onClose={(): void => {
          if (!isAction) closeForm();
        }}
      >
        <DialogTitle>
          <Box className="font-bold">
            {editing ? 'Edit Provider' : 'Add Provider'}
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box className="flex flex-col gap-3 pt-2">
            <TextField
              size="small"
              label="Name"
              required
              autoFocus
              placeholder="e.g. Claude Production"
              value={form.name}
              onChange={(e): void => setForm({ ...form, name: e.target.value })}
            />
            <TextField
              select
              size="small"
              label="Provider"
              value={form.provider}
              onChange={(e): void => {
                const next = PROVIDERS.find((p) => p.value === e.target.value)!;
                setForm({
                  ...form,
                  provider: next.value,
                  model:
                    !form.model || form.model === preset.defaultModel
                      ? next.defaultModel
                      : form.model
                });
              }}
            >
              {PROVIDERS.map(
                (provider): ReactElement => (
                  <MenuItem key={provider.value} value={provider.value}>
                    {provider.label}
                  </MenuItem>
                )
              )}
            </TextField>
            <TextField
              size="small"
              label="Model"
              required
              helperText="Model ID exactly as the provider names it."
              value={form.model}
              onChange={(e): void => setForm({ ...form, model: e.target.value })}
            />
            <TextField
              size="small"
              label="Base URL"
              required={preset.needsUrl}
              helperText={preset.baseUrlHint}
              value={form.baseUrl}
              onChange={(e): void =>
                setForm({ ...form, baseUrl: e.target.value })
              }
            />
            <SecretField
              label="API Key"
              value={form.apiKey}
              hint={editing?.apiKeyHint ?? null}
              isEditing={!!editing}
              isClearing={form.clearApiKey}
              required={preset.needsKey}
              onChange={(value): void => setForm({ ...form, apiKey: value })}
              onToggleClear={(clear): void =>
                setForm({ ...form, clearApiKey: clear, apiKey: '' })
              }
            />
            <Box className="flex gap-4">
              <FormControlLabel
                control={
                  <Switch
                    checked={form.isActive}
                    onChange={(e): void =>
                      setForm({ ...form, isActive: e.target.checked })
                    }
                  />
                }
                label="Active"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={form.isDefault}
                    onChange={(e): void =>
                      setForm({ ...form, isDefault: e.target.checked })
                    }
                  />
                }
                label="Default provider"
              />
            </Box>
          </Box>
        </DialogContent>
        <DialogActions className="mx-5 mb-5 gap-2">
          <CustomButton
            label="Cancel"
            color="inherit"
            variant="outlined"
            isDisable={isAction}
            handleAction={closeForm}
          />
          <CustomButton
            label="Save"
            isLoading={isAction}
            isDisable={!isFormValid}
            handleAction={save}
          />
        </DialogActions>
      </Dialog>

      <TestResultDialog
        title={testResult?.name ?? ''}
        result={testResult}
        listLabel="Available models"
        items={testResult?.models ?? []}
        onClose={(): void => setTestResult(null)}
      />

      <CustomConfirmationDialog
        name={deleting?.name ?? ''}
        isOpenDialog={deleting !== null}
        isLoading={isAction}
        handleClose={(): void => setDeleting(null)}
        handleAction={async (): Promise<void> => {
          if (deleting && (await handleDelete(deleting.id))) setDeleting(null);
        }}
      />
    </Box>
  );
}

// ===== MCP connectors =====

const EMPTY_CONNECTOR = {
  name: '',
  description: '',
  url: '',
  transport: 'streamable-http',
  authType: 'none',
  authHeaderName: '',
  authToken: '',
  clearAuthToken: false,
  isActive: true
};

function ConnectorsTab({ canManage }: { canManage: boolean }): ReactElement {
  const {
    items,
    isLoading,
    isValidating,
    isAction,
    handleCreate,
    handleUpdate,
    handleDelete,
    handleTest
  } = useMcpConnector();

  const [editing, setEditing] = useState<IMcpConnector | null>(null);
  const [isOpenForm, setIsOpenForm] = useState<boolean>(false);
  const [form, setForm] = useState(EMPTY_CONNECTOR);
  const [deleting, setDeleting] = useState<IMcpConnector | null>(null);
  const [testResult, setTestResult] = useState<{
    name: string;
    message: string;
    isSuccess: boolean;
    tools: string[];
  } | null>(null);

  const openCreate = (): void => {
    setEditing(null);
    setForm(EMPTY_CONNECTOR);
    setIsOpenForm(true);
  };
  const openEdit = (row: IMcpConnector): void => {
    setEditing(row);
    setForm({
      name: row.name,
      description: row.description ?? '',
      url: row.url,
      transport: row.transport,
      authType: row.authType,
      authHeaderName: row.authHeaderName ?? '',
      authToken: '',
      clearAuthToken: false,
      isActive: row.isActive
    });
    setIsOpenForm(true);
  };
  const closeForm = (): void => {
    setIsOpenForm(false);
    setEditing(null);
  };
  const save = async (): Promise<void> => {
    const isSuccess = editing
      ? await handleUpdate(editing.id, form)
      : await handleCreate(form);
    if (isSuccess) closeForm();
  };
  const test = async (row: IMcpConnector): Promise<void> => {
    const response = await handleTest(row.id);
    setTestResult({
      name: row.name,
      message: response.message,
      isSuccess: response.isSuccess,
      tools: response.data?.tools ?? []
    });
  };

  const hasToken =
    !!form.authToken || (!!editing?.authTokenHint && !form.clearAuthToken);
  const isFormValid =
    !!form.name.trim() &&
    /^https?:\/\/.+/.test(form.url.trim()) &&
    (form.authType === 'none' || hasToken) &&
    (form.authType !== 'header' || !!form.authHeaderName.trim());

  const columns = useMemo<GridColDef<IMcpConnector>[]>(
    () => [
      ...(canManage
        ? ([
            {
              type: 'actions',
              field: 'actions',
              headerName: 'Actions',
              minWidth: 110,
              getActions: (
                params: GridRowParams<IMcpConnector>
              ): ReactElement[] => [
                <GridActionsCellItem
                  key="test"
                  icon={<TestIcon />}
                  label="Test Connection"
                  title="Test Connection"
                  onClick={(): Promise<void> => test(params.row)}
                />,
                <GridActionsCellItem
                  key="edit"
                  icon={<EditIcon />}
                  label="Edit"
                  title="Edit"
                  onClick={(): void => openEdit(params.row)}
                />,
                <GridActionsCellItem
                  showInMenu
                  key="delete"
                  icon={<DeleteIcon />}
                  label="Delete"
                  onClick={(): void => setDeleting(params.row)}
                />
              ]
            }
          ] as GridColDef<IMcpConnector>[])
        : []),
      {
        type: 'string',
        field: 'name',
        headerName: 'Name',
        minWidth: 180,
        renderCell: (
          params: GridRenderCellParams<IMcpConnector, string>
        ): ReactElement => (
          <Box className="py-1">
            <Box className="font-semibold">{params.row.name}</Box>
            {params.row.description && (
              <Box className="text-xs text-gray-500">
                {params.row.description}
              </Box>
            )}
          </Box>
        )
      },
      { type: 'string', field: 'url', headerName: 'URL', minWidth: 260 },
      {
        type: 'string',
        field: 'transport',
        headerName: 'Transport',
        minWidth: 140,
        valueGetter: (_value: never, row: IMcpConnector): string =>
          row.transport === 'sse' ? 'SSE (legacy)' : 'Streamable HTTP'
      },
      {
        type: 'string',
        field: 'authType',
        headerName: 'Auth',
        minWidth: 160,
        valueGetter: (_value: never, row: IMcpConnector): string =>
          row.authType === 'none'
            ? 'None'
            : row.authType === 'bearer'
              ? `Bearer ${row.authTokenHint ?? ''}`
              : `${row.authHeaderName} ${row.authTokenHint ?? ''}`
      },
      {
        type: 'number',
        field: 'toolCount',
        headerName: 'Tools',
        minWidth: 80,
        renderCell: (
          params: GridRenderCellParams<IMcpConnector, number>
        ): ReactElement => (
          <Tooltip title={params.row.tools.join(', ')}>
            <Box>{params.row.toolCount ?? '—'}</Box>
          </Tooltip>
        )
      },
      {
        type: 'string',
        field: 'isActive',
        headerName: 'Status',
        minWidth: 100,
        valueGetter: (_value: never, row: IMcpConnector): string =>
          row.isActive ? 'Active' : 'Inactive',
        renderCell: (
          params: GridRenderCellParams<IMcpConnector, string>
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
        field: 'lastTestSuccess',
        headerName: 'Last Test',
        minWidth: 110,
        valueGetter: (_value: never, row: IMcpConnector): string =>
          row.lastTestSuccess === null
            ? 'Not tested'
            : row.lastTestSuccess
              ? 'OK'
              : 'Failed',
        renderCell: (
          params: GridRenderCellParams<IMcpConnector, string>
        ): ReactElement => (
          <TestStatus
            isSuccess={params.row.lastTestSuccess}
            message={params.row.lastTestMessage}
          />
        )
      },
      {
        type: 'string',
        field: 'lastTestedAt',
        headerName: 'Last Tested',
        minWidth: 150,
        renderCell: (
          params: GridRenderCellParams<IMcpConnector, string>
        ): ReactElement | undefined =>
          params.row.lastTestedAt ? (
            <CustomTableDate date={new Date(params.row.lastTestedAt)} />
          ) : undefined
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canManage, items]
  );

  return (
    <Box className="space-y-3">
      <Box className="flex items-center justify-between gap-3">
        <Box className="text-sm text-gray-500">
          Remote MCP (Model Context Protocol) servers that AI features can use
          as tools. Tokens are stored encrypted.
        </Box>
        {canManage && (
          <CustomButton
            label="Add Connector"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={openCreate}
          />
        )}
      </Box>
      <CustomTable<IMcpConnector>
        columns={columns}
        data={items}
        isLoading={isLoading || isValidating}
      />
      <SecopsConnectorSection canManage={canManage} />

      <Dialog
        fullWidth
        maxWidth="sm"
        open={isOpenForm}
        onClose={(): void => {
          if (!isAction) closeForm();
        }}
      >
        <DialogTitle>
          <Box className="font-bold">
            {editing ? 'Edit MCP Connector' : 'Add MCP Connector'}
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box className="flex flex-col gap-3 pt-2">
            <TextField
              size="small"
              label="Name"
              required
              autoFocus
              placeholder="e.g. Jira MCP"
              value={form.name}
              onChange={(e): void => setForm({ ...form, name: e.target.value })}
            />
            <TextField
              size="small"
              label="Description"
              value={form.description}
              onChange={(e): void =>
                setForm({ ...form, description: e.target.value })
              }
            />
            <TextField
              size="small"
              label="Server URL"
              required
              placeholder="https://mcp.example.com/mcp"
              value={form.url}
              onChange={(e): void => setForm({ ...form, url: e.target.value })}
            />
            <TextField
              select
              size="small"
              label="Transport"
              value={form.transport}
              onChange={(e): void =>
                setForm({ ...form, transport: e.target.value })
              }
            >
              <MenuItem value="streamable-http">Streamable HTTP</MenuItem>
              <MenuItem value="sse">SSE (legacy)</MenuItem>
            </TextField>
            <TextField
              select
              size="small"
              label="Authentication"
              value={form.authType}
              onChange={(e): void =>
                setForm({ ...form, authType: e.target.value })
              }
            >
              <MenuItem value="none">None</MenuItem>
              <MenuItem value="bearer">Bearer token</MenuItem>
              <MenuItem value="header">Custom header</MenuItem>
            </TextField>
            {form.authType === 'header' && (
              <TextField
                size="small"
                label="Header name"
                required
                placeholder="X-API-Key"
                value={form.authHeaderName}
                onChange={(e): void =>
                  setForm({ ...form, authHeaderName: e.target.value })
                }
              />
            )}
            {form.authType !== 'none' && (
              <SecretField
                label="Token"
                value={form.authToken}
                hint={editing?.authTokenHint ?? null}
                isEditing={!!editing}
                isClearing={false}
                required
                onChange={(value): void =>
                  setForm({ ...form, authToken: value })
                }
                onToggleClear={(): void => undefined}
              />
            )}
            <FormControlLabel
              control={
                <Switch
                  checked={form.isActive}
                  onChange={(e): void =>
                    setForm({ ...form, isActive: e.target.checked })
                  }
                />
              }
              label="Active"
            />
          </Box>
        </DialogContent>
        <DialogActions className="mx-5 mb-5 gap-2">
          <CustomButton
            label="Cancel"
            color="inherit"
            variant="outlined"
            isDisable={isAction}
            handleAction={closeForm}
          />
          <CustomButton
            label="Save"
            isLoading={isAction}
            isDisable={!isFormValid}
            handleAction={save}
          />
        </DialogActions>
      </Dialog>

      <TestResultDialog
        title={testResult?.name ?? ''}
        result={testResult}
        listLabel="Available tools"
        items={testResult?.tools ?? []}
        onClose={(): void => setTestResult(null)}
      />

      <CustomConfirmationDialog
        name={deleting?.name ?? ''}
        isOpenDialog={deleting !== null}
        isLoading={isAction}
        handleClose={(): void => setDeleting(null)}
        handleAction={async (): Promise<void> => {
          if (deleting && (await handleDelete(deleting.id))) setDeleting(null);
        }}
      />
    </Box>
  );
}

// ===== Google SecOps MCP (one connection per customer) =====

interface ISecopsConnection {
  id: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  customerArchived: boolean;
  projectId: string;
  instanceId: string;
  region: string;
  accountEmail: string | null;
  isActive: boolean;
  lastTestedAt: string | null;
  lastTestSuccess: boolean | null;
  lastTestMessage: string | null;
  endpoint: string | null;
  toolCount: number | null;
  tools: string[];
}

interface ISecopsCustomerOption {
  id: string;
  code: string;
  name: string;
  hasConnection: boolean;
  suggested: { projectId: string; instanceId: string; region: string } | null;
}

const EMPTY_SECOPS = {
  customerId: '',
  projectId: '',
  instanceId: '',
  region: 'us',
  serviceAccount: '',
  isActive: true
};

function SecopsConnectorSection({ canManage }: { canManage: boolean }): ReactElement {
  const { data, isLoading, mutate } = useTiData<ISecopsConnection[]>('/api/mcp-connector/secops');
  const { run, isAction } = useTiAction();
  const [isOpenForm, setIsOpenForm] = useState(false);
  const [editing, setEditing] = useState<ISecopsConnection | null>(null);
  const [form, setForm] = useState(EMPTY_SECOPS);
  const [deleting, setDeleting] = useState<ISecopsConnection | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    name: string;
    message: string;
    isSuccess: boolean;
    tools: string[];
  } | null>(null);
  const { data: customers } = useTiData<ISecopsCustomerOption[]>(
    isOpenForm && !editing ? '/api/mcp-connector/secops/customers' : null
  );

  const set = (patch: Partial<typeof EMPTY_SECOPS>): void => setForm({ ...form, ...patch });
  const openCreate = (): void => {
    setEditing(null);
    setForm(EMPTY_SECOPS);
    setIsOpenForm(true);
  };
  const openEdit = (row: ISecopsConnection): void => {
    setEditing(row);
    setForm({
      customerId: row.customerId,
      projectId: row.projectId,
      instanceId: row.instanceId,
      region: row.region,
      serviceAccount: '',
      isActive: row.isActive
    });
    setIsOpenForm(true);
  };
  const pickCustomer = (id: string): void => {
    const option = (customers ?? []).find((c) => c.id === id);
    setForm({
      ...form,
      customerId: id,
      // Prefill from the customer's Chronicle settings, but only empty fields.
      projectId: form.projectId || option?.suggested?.projectId || '',
      instanceId: form.instanceId || option?.suggested?.instanceId || '',
      region: option?.suggested?.region || form.region
    });
  };
  const readKeyFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const text = await file.text();
    let projectId = form.projectId;
    try {
      projectId = projectId || (JSON.parse(text).project_id as string) || '';
    } catch {}
    setForm({ ...form, serviceAccount: text, projectId });
  };
  const save = async (): Promise<void> => {
    const response = editing
      ? await run('put', `/api/mcp-connector/secops/${editing.id}`, form, 'Saving...')
      : await run('post', '/api/mcp-connector/secops', form, 'Saving...');
    if (response.isSuccess) {
      setIsOpenForm(false);
      setEditing(null);
      await mutate();
    }
  };
  const test = async (row: ISecopsConnection): Promise<void> => {
    setTesting(row.id);
    const response = await run<{ tools: string[] }>(
      'post',
      `/api/mcp-connector/secops/test/${row.id}`,
      {},
      '',
      { silent: true }
    );
    setTesting(null);
    setTestResult({
      name: `Google SecOps - ${row.customerName}`,
      message: response.message,
      isSuccess: response.isSuccess,
      tools: response.data?.tools ?? []
    });
    await mutate();
  };

  const keyLooksValid = /"type"\s*:\s*"service_account"/.test(form.serviceAccount);
  const isFormValid =
    !!form.customerId &&
    !!form.projectId.trim() &&
    !!form.instanceId.trim() &&
    !!form.region.trim() &&
    (editing ? !form.serviceAccount || keyLooksValid : keyLooksValid);

  const columns: GridColDef<ISecopsConnection>[] = [
    ...(canManage
      ? ([
          {
            field: 'actions',
            type: 'actions',
            headerName: 'Actions',
            width: 90,
            getActions: (
              params: GridRowParams<ISecopsConnection>
            ): ReactElement<GridActionsCellItemProps>[] => [
              <GridActionsCellItem
                key="test"
                icon={testing === params.row.id ? <CircularProgress size={16} /> : <TestIcon />}
                label="Test connection"
                title="Test connection"
                disabled={!!testing}
                onClick={(): Promise<void> => test(params.row)}
              />,
              <GridActionsCellItem
                key="edit"
                showInMenu
                icon={<EditIcon />}
                label="Edit"
                onClick={(): void => openEdit(params.row)}
              />,
              <GridActionsCellItem
                key="delete"
                showInMenu
                icon={<DeleteIcon />}
                label="Delete"
                onClick={(): void => setDeleting(params.row)}
              />
            ]
          }
        ] as GridColDef<ISecopsConnection>[])
      : []),
    {
      field: 'customerName',
      headerName: 'Customer',
      flex: 1,
      minWidth: 180,
      renderCell: (params: GridRenderCellParams<ISecopsConnection, string>): ReactElement => (
        <Box className="flex items-center gap-1">
          {params.value}
          {params.row.customerArchived ? <Chip size="small" label="archived" /> : null}
        </Box>
      )
    },
    {
      field: 'isActive',
      headerName: 'Active',
      width: 90,
      valueGetter: (_value: never, row: ISecopsConnection): string => (row.isActive ? 'Yes' : 'No')
    },
    { field: 'projectId', headerName: 'Project', width: 150 },
    { field: 'instanceId', headerName: 'SecOps customer ID', width: 180 },
    { field: 'region', headerName: 'Region', width: 100 },
    { field: 'accountEmail', headerName: 'Service account', flex: 1, minWidth: 220 },
    {
      field: 'lastTestSuccess',
      headerName: 'Status',
      width: 110,
      valueGetter: (_value: never, row: ISecopsConnection): string =>
        row.lastTestSuccess === null ? 'Not tested' : row.lastTestSuccess ? 'OK' : 'Failed',
      renderCell: (params: GridRenderCellParams<ISecopsConnection, string>): ReactElement => (
        <TestStatus isSuccess={params.row.lastTestSuccess} message={params.row.lastTestMessage} />
      )
    },
    { field: 'toolCount', headerName: 'Tools', width: 80 },
    {
      field: 'lastTestedAt',
      headerName: 'Last tested',
      width: 170,
      valueGetter: (_value: never, row: ISecopsConnection): string =>
        row.lastTestedAt ? new Date(row.lastTestedAt).toLocaleString() : '-'
    }
  ];

  const usedIds = (data ?? []).map((row) => row.customerId);
  const options = (customers ?? []).filter((c) => !usedIds.includes(c.id));

  return (
    <Box className="space-y-2 pt-4">
      <Box className="flex items-center justify-between gap-3">
        <Box className="flex items-center gap-2">
          <Box className="font-bold">Google SecOps</Box>
          <Chip size="small" label="Built-in" color="secondary" variant="outlined" />
          <Chip size="small" label="Read-only" variant="outlined" />
        </Box>
        {canManage && (
          <CustomButton
            label="Add Customer"
            fullWidth={false}
            startIcon={<AddIcon />}
            handleAction={openCreate}
          />
        )}
      </Box>
      <Box className="text-sm text-gray-500">
        Google&apos;s hosted SecOps MCP server (cases, alerts, UDM search), used by Threat Intel
        &gt; SecOps Cases &amp; Alerts and by &quot;Run in SecOps&quot; on hunts. Each customer
        connects with its own service account set here, separate from the customer&apos;s SecOps
        settings in Manage &gt; Customer. Keys are stored encrypted. AgenticSOC never changes, comments
        on or closes cases and alerts.
      </Box>
      <CustomTable<ISecopsConnection> columns={columns} data={data ?? []} isLoading={isLoading} />

      <Dialog
        fullWidth
        maxWidth="sm"
        open={isOpenForm}
        onClose={(): void => {
          if (!isAction) setIsOpenForm(false);
        }}
      >
        <DialogTitle>
          <Box className="font-bold">
            {editing ? `Edit SecOps MCP - ${editing.customerName}` : 'Add SecOps MCP Customer'}
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box className="flex flex-col gap-3 pt-2">
            {editing ? null : (
              <TextField
                select
                size="small"
                label="Customer"
                required
                value={form.customerId}
                onChange={(event): void => pickCustomer(event.target.value)}
                helperText={
                  customers && options.length === 0
                    ? 'Every customer already has a connection. Add customers in Manage > Customer.'
                    : 'Project, customer ID and region are prefilled from the customer\'s SecOps settings when available.'
                }
              >
                {options.map((option) => (
                  <MenuItem key={option.id} value={option.id}>
                    {option.name} ({option.code})
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              size="small"
              label="Google Cloud project ID"
              required
              value={form.projectId}
              onChange={(event): void => set({ projectId: event.target.value })}
              helperText="The project linked to the SecOps instance (ID or number)."
            />
            <TextField
              size="small"
              label="SecOps customer ID"
              required
              value={form.instanceId}
              onChange={(event): void => set({ instanceId: event.target.value })}
              helperText="SecOps > Settings > SIEM Settings > Profile (a UUID)."
            />
            <TextField
              size="small"
              label="Region"
              required
              value={form.region}
              onChange={(event): void => set({ region: event.target.value })}
              helperText="e.g. us, europe, asia-southeast1"
            />
            <Box className="flex flex-col gap-1">
              <Box className="flex items-center gap-2">
                <CustomButton
                  label="Upload JSON key"
                  variant="outlined"
                  fullWidth={false}
                  handleAction={(): void => document.getElementById('secops-sa-file')?.click()}
                />
                <input
                  id="secops-sa-file"
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(event): void => {
                    void readKeyFile(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
                {form.serviceAccount ? (
                  <Chip
                    size="small"
                    color={keyLooksValid ? 'success' : 'error'}
                    label={keyLooksValid ? 'Key loaded' : 'Not a service account key'}
                    onDelete={(): void => set({ serviceAccount: '' })}
                  />
                ) : null}
              </Box>
              <TextField
                size="small"
                multiline
                minRows={3}
                maxRows={6}
                label="Service account JSON key"
                required={!editing}
                value={form.serviceAccount}
                placeholder={
                  editing?.accountEmail
                    ? `Saved (${editing.accountEmail}). Leave blank to keep.`
                    : '{"type": "service_account", ...}'
                }
                slotProps={{ inputLabel: { shrink: editing ? true : undefined } }}
                onChange={(event): void => set({ serviceAccount: event.target.value })}
                sx={{ '& textarea': { fontFamily: 'monospace', fontSize: 11 } }}
                helperText="Needs roles/mcp.toolUser and Chronicle viewer roles (plus a SOAR role for cases) in the customer's project."
              />
            </Box>
            <FormControlLabel
              control={
                <Switch
                  checked={form.isActive}
                  onChange={(event): void => set({ isActive: event.target.checked })}
                />
              }
              label="Active"
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <CustomButton
            label="Cancel"
            variant="text"
            fullWidth={false}
            isDisable={isAction}
            handleAction={(): void => setIsOpenForm(false)}
          />
          <CustomButton
            label="Save"
            fullWidth={false}
            isLoading={isAction}
            isDisable={!isFormValid}
            handleAction={save}
          />
        </DialogActions>
      </Dialog>

      <CustomConfirmationDialog
        name={deleting ? `the SecOps MCP connection of ${deleting.customerName}` : ''}
        isOpenDialog={deleting !== null}
        isLoading={isAction}
        handleClose={(): void => setDeleting(null)}
        handleAction={async (): Promise<void> => {
          if (!deleting) return;
          const response = await run('delete', `/api/mcp-connector/secops/${deleting.id}`, undefined, 'Deleting...');
          if (response.isSuccess) {
            setDeleting(null);
            await mutate();
          }
        }}
      />
      <TestResultDialog
        title={testResult?.name ?? ''}
        result={testResult}
        listLabel="Available tools"
        items={testResult?.tools ?? []}
        onClose={(): void => setTestResult(null)}
      />
    </Box>
  );
}

function TestResultDialog(props: {
  title: string;
  result: { message: string; isSuccess: boolean } | null;
  listLabel: string;
  items: string[];
  onClose: () => void;
}): ReactElement {
  return (
    <Dialog
      fullWidth
      maxWidth="sm"
      open={props.result !== null}
      onClose={props.onClose}
    >
      <DialogTitle>
        <Box className="font-bold">Connection Test — {props.title}</Box>
      </DialogTitle>
      <DialogContent>
        <Box className="flex flex-col gap-3">
          <Box className="flex items-start gap-2">
            <Chip
              size="small"
              label={props.result?.isSuccess ? 'OK' : 'Failed'}
              color={props.result?.isSuccess ? 'success' : 'error'}
            />
            <Box className="text-sm">{props.result?.message}</Box>
          </Box>
          {props.items.length > 0 && (
            <Box>
              <Box className="mb-1 text-sm font-semibold">
                {props.listLabel} ({props.items.length})
              </Box>
              <Box className="flex max-h-64 flex-wrap gap-1 overflow-auto">
                {props.items.map(
                  (item: string): ReactElement => (
                    <Chip key={item} label={item} size="small" variant="outlined" />
                  )
                )}
              </Box>
            </Box>
          )}
        </Box>
      </DialogContent>
      <DialogActions className="mx-5 mb-5">
        <CustomButton
          label="Close"
          fullWidth={false}
          handleAction={props.onClose}
        />
      </DialogActions>
    </Dialog>
  );
}

// ===== Page =====

export default function AdminAiProviderPage(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('ai-provider.manage');
  const [tab, setTab] = useState<number>(0);

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Admin</T></Box>
        <Box className="text-sm font-bold"><T>AI Provider</T></Box>
      </Breadcrumbs>
      <Tabs
        value={tab}
        onChange={(_event, value: number): void => setTab(value)}
        textColor="secondary"
        indicatorColor="secondary"
      >
        <Tab label="LLM Providers" />
        <Tab label="MCP Connectors" />
      </Tabs>
      {tab === 0 ? (
        <ProvidersTab canManage={canManage} />
      ) : (
        <ConnectorsTab canManage={canManage} />
      )}
    </Box>
  );
}
