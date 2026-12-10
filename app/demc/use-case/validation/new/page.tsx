'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import { ChipList, FilterBar, FilterSelect, SearchField, Section } from '@/components/threat-intel/TiShared';
import {
  BAS_CLOUD_PLATFORMS,
  BAS_PLATFORM_LABEL,
  BAS_RESULT_COLOR,
  basTargetLabel,
  BAS_RESULT_LABEL,
  IAtomicTechnique,
  IAtomicTechniqueTests
} from '@/hooks/useDetectionValidation';
import { useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { T, useI18n } from '@/i18n';
import { Close as CloseIcon, NavigateNext as NavigateNextIcon, PlaylistAdd as PickIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  TextField,
  Tooltip
} from '@mui/material';
import { GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ReactElement, useMemo, useState } from 'react';

interface IClient {
  id: string;
  code: string;
  name: string;
  secopsConnected: boolean;
}

interface IPicked {
  techniqueCode: string;
  techniqueName: string;
  atomicGuid: string;
  atomicName: string;
  warnings: string[];
}

export default function NewValidationRunPage(): ReactElement {
  const { t } = useI18n();
  const router = useRouter();
  const { run } = useTiAction();
  const { data: options } = useTiData<{ clients: IClient[] }>('/api/detection-validation/catalog?options=1');
  const [form, setForm] = useState({ name: '', customerId: '', platform: 'windows', hostName: '', windowMinutes: '60', notes: '' });
  const [authorized, setAuthorized] = useState(false);
  const [testTenant, setTestTenant] = useState(false);
  const isCloud = BAS_CLOUD_PLATFORMS.includes(form.platform);
  const [picked, setPicked] = useState<IPicked[]>([]);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('covered');
  const [tactic, setTactic] = useState('');
  const [openCode, setOpenCode] = useState<string | null>(null);

  const catalogKey = `/api/detection-validation/catalog?platform=${form.platform}${form.customerId ? `&customerId=${form.customerId}` : ''}`;
  const { data: catalog, isLoading } = useTiData<IAtomicTechnique[]>(catalogKey, undefined, { keepPreviousData: true });
  const client = options?.clients.find((c) => c.id === form.customerId);

  const tactics = useMemo(() => [...new Set((catalog ?? []).flatMap((row) => row.tactics))].sort(), [catalog]);
  const rows = (catalog ?? []).filter(
    (row) =>
      (!tactic || row.tactics.includes(tactic)) &&
      (show === '' ||
        (show === 'covered' && row.ruleCount > 0) ||
        (show === 'uncovered' && row.ruleCount === 0) ||
        (show === 'untested' && row.ruleCount > 0 && !row.latest) ||
        (show === 'failed' && (row.latest?.result === 'missed' || row.latest?.result === 'gap')) ||
        (show === 'network' && row.network)) &&
      (!search || `${row.code} ${row.name}`.toLowerCase().includes(search.toLowerCase()))
  );
  const pickedCount = (code: string): number => picked.filter((p) => p.techniqueCode === code).length;

  const setField = (key: keyof typeof form) => (event: { target: { value: string } }): void =>
    setForm((f) => ({ ...f, [key]: event.target.value }));
  const changePlatform = (event: { target: { value: string } }): void => {
    setForm((f) => ({ ...f, platform: event.target.value }));
    setPicked([]);
    setTestTenant(false);
  };

  const create = async (): Promise<void> => {
    setSaving(true);
    const response = await run<{ id: string }>(
      'post',
      '/api/detection-validation',
      {
        ...form,
        windowMinutes: Number(form.windowMinutes),
        authorized,
        testTenant,
        tests: picked.map((p) => ({ techniqueCode: p.techniqueCode, atomicGuid: p.atomicGuid }))
      },
      'Building the test plan...'
    );
    setSaving(false);
    if (response.isSuccess && response.data) router.push(`/demc/use-case/validation/${response.data.id}`);
  };

  const columns: GridColDef<IAtomicTechnique>[] = [
    {
      field: 'code',
      headerName: 'Technique',
      flex: 2,
      minWidth: 280,
      renderCell: (params: GridRenderCellParams<IAtomicTechnique>) => (
        <Box className="py-2">
          <Box className="font-bold">
            <span className="font-mono">{params.row.code}</span> {params.row.name}
          </Box>
          <Box className="flex flex-wrap items-center gap-1 text-xs" sx={{ color: 'text.secondary' }}>
            {params.row.tactics.join(', ')}
            {params.row.network ? (
              <Tooltip title={t('Seen on the network: firewall, proxy, DNS or NDR rules should catch it.')}>
                <Chip size="small" variant="outlined" label={t('Network')} sx={{ height: 18, fontSize: 10 }} />
              </Tooltip>
            ) : null}
          </Box>
        </Box>
      )
    },
    { field: 'testCount', headerName: 'Atomic tests', width: 110 },
    {
      field: 'ruleCount',
      headerName: 'Client rules',
      width: 110,
      renderCell: (params: GridRenderCellParams<IAtomicTechnique>) =>
        form.customerId ? (
          <Chip
            size="small"
            variant="outlined"
            color={params.row.ruleCount ? 'success' : 'warning'}
            label={params.row.ruleCount || t('None')}
          />
        ) : (
          <Box sx={{ color: 'text.secondary' }}>-</Box>
        )
    },
    {
      field: 'latest',
      headerName: 'Last result',
      width: 170,
      valueGetter: (_v, row) => row.latest?.result ?? '',
      renderCell: (params: GridRenderCellParams<IAtomicTechnique>) =>
        params.row.latest ? (
          <Chip
            size="small"
            color={BAS_RESULT_COLOR[params.row.latest.result]}
            label={t(BAS_RESULT_LABEL[params.row.latest.result])}
          />
        ) : (
          <Box sx={{ color: 'text.secondary' }}>-</Box>
        )
    },
    {
      field: 'actions',
      headerName: '',
      width: 150,
      sortable: false,
      renderCell: (params: GridRenderCellParams<IAtomicTechnique>) =>
        params.row.blocked ? (
          <Tooltip title={t('Blocked: it destroys data, stops systems or locks people out.')}>
            <Chip size="small" label={t('Blocked')} />
          </Tooltip>
        ) : (
          <Button size="small" startIcon={<PickIcon />} onClick={(): void => setOpenCode(params.row.code)}>
            {pickedCount(params.row.code) ? t('{count} chosen', { count: pickedCount(params.row.code) }) : t('Choose tests')}
          </Button>
        )
    }
  ];

  return (
    <Box className="space-y-3">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm">
          <T>Use Case</T>
        </Box>
        <Link href="/demc/use-case/validation" className="text-sm hover:underline">
          <T>Detection Validation</T>
        </Link>
        <Box className="text-sm font-bold">
          <T>New run</T>
        </Box>
      </Breadcrumbs>

      <Section title={t('1. Run details')}>
        <Box className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <TextField size="small" label={t('Run name')} value={form.name} onChange={setField('name')} placeholder="Q4 endpoint validation" />
          <TextField size="small" select label={t('Client')} value={form.customerId} onChange={setField('customerId')}>
            {(options?.clients ?? []).map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField size="small" select label={t('Platform')} value={form.platform} onChange={changePlatform}>
            {Object.entries(BAS_PLATFORM_LABEL).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label={t(basTargetLabel(form.platform))}
            value={form.hostName}
            onChange={setField('hostName')}
            helperText={
              isCloud
                ? t('Account ID, tenant, project or cluster name as it appears in the logs. Used to tie alerts to the test.')
                : t('Used to tie alerts to this host. Leave empty if unknown.')
            }
          />
          <TextField
            size="small"
            type="number"
            label={t('Alert window (minutes)')}
            value={form.windowMinutes}
            onChange={setField('windowMinutes')}
            helperText={t('How long after a test an alert still counts (5 to 1440).')}
          />
          <TextField size="small" label={t('Notes')} value={form.notes} onChange={setField('notes')} />
        </Box>
        {client && !client.secopsConnected ? (
          <Alert severity="warning" className="mt-3">
            {t(
              '{name} has no Google SecOps MCP connection, so results cannot be checked automatically. You can still set them by hand, or add the connection in Admin > AI Provider > MCP Connectors.',
              { name: client.name }
            )}
          </Alert>
        ) : null}
      </Section>

      <Section title={t('2. Choose techniques and tests')}>
        <Box className="mb-3 text-sm" sx={{ color: 'text.secondary' }}>
          {t(
            'Tests come from Atomic Red Team (MIT licence, updated by the community). "Client rules" counts the rules deployed for the client that map to the technique. Impact techniques that destroy data or stop systems are blocked.'
          )}
        </Box>
        {isCloud ? (
          <Alert severity="warning" className="mb-3">
            {t(
              'Cloud and SaaS tests really change the tenant: they create users, keys or roles and change settings. Run them only in a test tenant or account with its logs sent to SecOps, never in the client\'s production, and always run the cleanup.'
            )}
          </Alert>
        ) : null}
        {form.platform === 'windows' || form.platform === 'linux' || form.platform === 'macos' ? (
          <Box className="mb-3 text-xs" sx={{ color: 'text.secondary' }}>
            {t('EDR is covered by these endpoint tests: alerts from the EDR on the test host (sent to SecOps) are matched too. For network detections use the Network filter.')}
          </Box>
        ) : null}
        <FilterBar>
          <SearchField value={search} onChange={setSearch} placeholder="T1059, PowerShell" />
          <FilterSelect
            label="Show"
            value={show}
            onChange={setShow}
            width={220}
            options={[
              { value: 'covered', label: t('Covered by client rules') },
              { value: 'untested', label: t('Covered, never validated') },
              { value: 'failed', label: t('Last result Missed or Gap') },
              { value: 'network', label: t('Network (firewall, proxy, DNS)') },
              { value: 'uncovered', label: t('No client rule') }
            ]}
          />
          <FilterSelect label="Tactic" value={tactic} onChange={setTactic} width={190} options={tactics.map((v) => ({ value: v, label: v }))} />
        </FilterBar>
        {!form.customerId && show !== '' ? (
          <Alert severity="info" className="mt-3">
            {t('Choose the client first to see which techniques its rules cover.')}
          </Alert>
        ) : null}
        <Box className="mt-3">
          <CustomTable columns={columns} data={rows.map((row) => ({ ...row, id: row.code }))} isLoading={isLoading} />
        </Box>
      </Section>

      <Section title={t('3. Review and create')}>
        {picked.length ? (
          <Box className="space-y-1">
            {picked.map((p) => (
              <Box key={p.atomicGuid} className="flex items-center gap-2 text-sm">
                <span className="font-mono">{p.techniqueCode}</span>
                <span className="flex-1">{p.atomicName}</span>
                {p.warnings.length ? (
                  <Tooltip title={p.warnings.join('\n')}>
                    <Chip size="small" color="warning" variant="outlined" label={t('{count} warning(s)', { count: p.warnings.length })} />
                  </Tooltip>
                ) : null}
                <IconButton size="small" onClick={(): void => setPicked((list) => list.filter((x) => x.atomicGuid !== p.atomicGuid))}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>
            ))}
          </Box>
        ) : (
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            {t('No tests chosen yet.')}
          </Box>
        )}
        <FormControlLabel
          className="mt-3"
          control={<Checkbox checked={authorized} onChange={(event): void => setAuthorized(event.target.checked)} />}
          label={t(
            'I am authorized to run these tests on the host, it is a test or lab machine, and the SOC team knows the alerts are a simulation.'
          )}
        />
        {isCloud ? (
          <FormControlLabel
            className="mt-1"
            control={<Checkbox checked={testTenant} onChange={(event): void => setTestTenant(event.target.checked)} />}
            label={t(
              'This is a TEST tenant / account, not the client\'s production. I will run the cleanup after each test.'
            )}
          />
        ) : null}
        <Box className="mt-3 flex justify-end">
          <CustomButton
            label="Create run"
            fullWidth={false}
            isLoading={saving}
            isDisable={!authorized || (isCloud && !testTenant) || !picked.length || !form.customerId || form.name.trim().length < 3}
            handleAction={create}
          />
        </Box>
      </Section>

      <PickTestsDialog
        code={openCode}
        platform={form.platform}
        customerId={form.customerId}
        picked={picked}
        onClose={(): void => setOpenCode(null)}
        onSave={(code, chosen): void => {
          setPicked((list) => [...list.filter((p) => p.techniqueCode !== code), ...chosen]);
          setOpenCode(null);
        }}
      />
    </Box>
  );
}

function PickTestsDialog(props: {
  code: string | null;
  platform: string;
  customerId: string;
  picked: IPicked[];
  onClose: () => void;
  onSave: (code: string, chosen: IPicked[]) => void;
}): ReactElement {
  const { t } = useI18n();
  const key = props.code
    ? `/api/detection-validation/atomics?technique=${props.code}&platform=${props.platform}${props.customerId ? `&customerId=${props.customerId}` : ''}`
    : null;
  const { data, isLoading } = useTiData<IAtomicTechniqueTests>(key);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const current = chosen ?? props.picked.filter((p) => p.techniqueCode === props.code).map((p) => p.atomicGuid);

  const close = (): void => {
    setChosen(null);
    props.onClose();
  };
  const save = (): void => {
    if (!props.code || !data) return;
    props.onSave(
      props.code,
      data.tests
        .filter((test) => current.includes(test.guid))
        .map((test) => ({
          techniqueCode: data.code,
          techniqueName: data.name,
          atomicGuid: test.guid,
          atomicName: test.name,
          warnings: test.warnings
        }))
    );
    setChosen(null);
  };

  return (
    <Dialog open={!!props.code} onClose={close} maxWidth="md" fullWidth>
      <DialogTitle>
        {props.code} {data?.name ?? ''}
      </DialogTitle>
      <DialogContent dividers className="space-y-3">
        {isLoading ? (
          <Box className="flex justify-center p-6">
            <CircularProgress size={28} />
          </Box>
        ) : !data ? (
          <Alert severity="error">{t('Could not load the tests.')}</Alert>
        ) : (
          <>
            {props.customerId ? (
              data.expectedRules.length ? (
                <Box>
                  <Box className="text-sm font-bold">{t('Rules expected to fire')}</Box>
                  <ChipList items={data.expectedRules.map((rule) => rule.ruleName ?? rule.useCaseName)} />
                </Box>
              ) : (
                <Alert severity="warning">{t('The client has no rule for this technique. The test will show the gap.')}</Alert>
              )
            ) : null}
            {!data.tests.length ? <Alert severity="info">{t('No tests for this platform.')}</Alert> : null}
            {data.tests.map((test) => (
              <Box key={test.guid} className="rounded border p-3" sx={{ borderColor: 'divider' }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={current.includes(test.guid)}
                      onChange={(event): void =>
                        setChosen(event.target.checked ? [...current, test.guid] : current.filter((g) => g !== test.guid))
                      }
                    />
                  }
                  label={<Box className="font-bold">{test.name}</Box>}
                />
                <Box className="text-xs" sx={{ color: 'text.secondary' }}>
                  {test.executor}
                  {test.elevationRequired ? ` · ${t('admin / root')}` : ''}
                  {test.platforms.length ? ` · ${test.platforms.join(', ')}` : ''}
                </Box>
                {test.description ? (
                  <Box className="mt-1 text-sm whitespace-pre-wrap">{test.description}</Box>
                ) : null}
                {test.warnings.length ? (
                  <Box className="mt-2 flex flex-wrap gap-1">
                    {test.warnings.map((warning) => (
                      <Chip key={warning} size="small" color="warning" variant="outlined" label={t(warning)} />
                    ))}
                  </Box>
                ) : null}
                <Box
                  component="pre"
                  className="mt-2 max-h-40 overflow-auto rounded p-2 text-xs whitespace-pre-wrap break-all"
                  sx={{ bgcolor: 'action.hover', fontFamily: 'monospace' }}
                >
                  {test.command}
                </Box>
              </Box>
            ))}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('Cancel')}</Button>
        <Button variant="contained" color="secondary" disabled={!data} onClick={save}>
          {t('Use {count} test(s)', { count: current.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
