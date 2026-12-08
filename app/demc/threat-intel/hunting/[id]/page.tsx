'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomConfirmationDialog from '@/components/custom/CustomConfirmationDialog';
import { HuntCard, HuntLogTable, NewHuntDialog } from '@/components/threat-intel/HuntPanel';
import {
  ChipList,
  copyText,
  fmtDate,
  FilterBar,
  FilterSelect,
  KEYWORD_TYPE_LABEL,
  ORIGIN_LABEL,
  PriorityChip,
  SearchField,
  Section,
  TiBreadcrumbs,
  TiLink
} from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import {
  IAiCapabilities,
  ITiArticleDetail,
  ITiClientOption,
  ITiHuntLog,
  ITiIoc,
  LOG_RUNNING,
  useTiAction,
  useTiData
} from '@/hooks/useThreatIntel';
import {
  Add as AddIcon,
  AutoAwesome as AiIcon,
  ContentCopy as CopyIcon,
  Delete as DeleteIcon,
  OpenInNew as OpenIcon,
  TravelExplore as ReputationIcon
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip
} from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ReactElement, useMemo, useState } from 'react';

const IOC_TYPES = ['ip', 'domain', 'url', 'md5', 'sha1', 'sha256', 'email', 'filename', 'other'];

function SummaryField(props: { label: string; text: string | undefined }) {
  return (
    <Box>
      <Box className="text-xs font-bold uppercase" sx={{ color: 'text.secondary' }}>
        {props.label}
      </Box>
      <Box className="text-sm whitespace-pre-wrap">{props.text || '-'}</Box>
    </Box>
  );
}

function AddIocDialog(props: {
  articleId: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}): ReactElement {
  const { run, isAction } = useTiAction();
  const [type, setType] = useState('ip');
  const [values, setValues] = useState('');
  const [note, setNote] = useState('');
  const submit = async (): Promise<void> => {
    const response = await run('post', '/api/threat-hunting/ioc', {
      articleId: props.articleId,
      type,
      values,
      note
    });
    if (response.isSuccess) {
      setValues('');
      setNote('');
      props.onSaved();
    }
  };
  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Add IOCs</DialogTitle>
      <DialogContent>
        <Box className="space-y-4 pt-2">
          <TextField select fullWidth label="Type" value={type} onChange={(event): void => setType(event.target.value)}>
            {IOC_TYPES.map((t) => (
              <MenuItem key={t} value={t}>
                {t}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            fullWidth
            multiline
            minRows={5}
            label="Values"
            value={values}
            onChange={(event): void => setValues(event.target.value)}
            helperText="One per line (or comma separated). Defanged values such as hxxp:// and [.] are re-fanged."
            sx={{ '& textarea': { fontFamily: 'monospace', fontSize: 12 } }}
          />
          <TextField fullWidth label="Note (optional)" value={note} onChange={(event): void => setNote(event.target.value)} />
        </Box>
      </DialogContent>
      <DialogActions>
        <CustomButton label="Cancel" variant="text" fullWidth={false} handleAction={props.onClose} />
        <CustomButton label="Add" fullWidth={false} isLoading={isAction} isDisable={!values.trim()} handleAction={submit} />
      </DialogActions>
    </Dialog>
  );
}

// MISP events and AbuseIPDB score of one IOC, or "-" when not checked.
function Reputation({ ioc }: { ioc: ITiIoc }): ReactElement {
  const e = ioc.enrichment;
  if (!e) return <Box sx={{ color: 'text.secondary' }}>-</Box>;
  const abuse = e.abuseipdb;
  const misp = e.misp;
  const abuseColor = !abuse ? 'default' : abuse.score >= 75 ? 'error' : abuse.score >= 25 ? 'warning' : 'success';
  return (
    <Box className="space-y-1">
      {misp ? (
        misp.events.length ? (
          <Tooltip
            title={
              <Box>
                {misp.events.map((ev) => (
                  <Box key={ev.id}>#{ev.id} {ev.info}</Box>
                ))}
                {misp.lastSeen ? <Box className="mt-1">Last seen {new Date(misp.lastSeen).toLocaleDateString()}</Box> : null}
              </Box>
            }
          >
            <a href={misp.events[0].url} target="_blank" rel="noopener noreferrer">
              <Chip
                size="small"
                color="error"
                variant="outlined"
                label={`MISP: ${misp.events.length} event${misp.events.length === 1 ? '' : 's'}${misp.toIds ? ' (IDS)' : ''}`}
                className="cursor-pointer"
              />
            </a>
          </Tooltip>
        ) : (
          <Chip size="small" variant="outlined" label="MISP: not found" />
        )
      ) : null}
      {misp?.tags.length ? <Box sx={{ color: 'text.secondary' }}>{misp.tags.slice(0, 5).join(', ')}</Box> : null}
      {abuse ? (
        <Tooltip
          title={`${abuse.totalReports} report(s) from ${abuse.distinctUsers} user(s)${abuse.lastReportedAt ? `, last ${new Date(abuse.lastReportedAt).toLocaleDateString()}` : ''} · ${[abuse.country, abuse.isp, abuse.usageType].filter(Boolean).join(' · ')}${abuse.isTor ? ' · Tor exit node' : ''}${abuse.isWhitelisted ? ' · whitelisted' : ''}`}
        >
          <a href={abuse.url} target="_blank" rel="noopener noreferrer">
            <Chip size="small" color={abuseColor} variant="outlined" label={`AbuseIPDB: ${abuse.score}%`} className="cursor-pointer" />
          </a>
        </Tooltip>
      ) : null}
    </Box>
  );
}

export default function ArticleDetailPage(): ReactElement {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const router = useRouter();
  const { hasPermission } = useSession();
  const canManage = hasPermission('threat-hunting.manage');
  const clients =
    useTiData<ITiClientOption[]>('/api/threat-hunting/client').data ?? [];
  const { data: article, isLoading, mutate } = useTiData<ITiArticleDetail>(
    id ? `/api/threat-hunting/article/${id}` : null,
    (latest) =>
      latest?.analysisStatus === 'running' ||
      latest?.hunts.some(
        (hunt) =>
          hunt.queryStatus === 'running' ||
          hunt.logs.some((log) => LOG_RUNNING.includes(log.status ?? ''))
      )
        ? 4000
        : 0
  );
  const { run, isAction } = useTiAction();
  const enrichment = useTiData<IAiCapabilities>('/api/threat-hunting/capability').data?.enrichment;
  const canEnrich = !!enrichment && (enrichment.misp || enrichment.abuseipdb);
  const [checking, setChecking] = useState(false);
  const [dialog, setDialog] = useState<'ioc' | 'hunt-ioc' | 'hunt-hyp' | 'delete' | null>(null);
  const [iocType, setIocType] = useState('');
  const [iocSource, setIocSource] = useState('');
  const [iocSearch, setIocSearch] = useState('');
  const [logClient, setLogClient] = useState('');
  const [logResult, setLogResult] = useState('');

  const iocs = useMemo(
    () =>
      (article?.iocs ?? []).filter(
        (ioc) =>
          (!iocType || ioc.type === iocType) &&
          (!iocSource || ioc.source === iocSource) &&
          (!iocSearch ||
            ioc.value.toLowerCase().includes(iocSearch.toLowerCase()) ||
            ioc.note?.toLowerCase().includes(iocSearch.toLowerCase()))
      ),
    [article, iocType, iocSource, iocSearch]
  );
  const allLogs: ITiHuntLog[] = useMemo(
    () =>
      (article?.hunts ?? [])
        .flatMap((hunt) =>
          hunt.logs.map((log) => ({
            ...log,
            hunt: { id: hunt.id, title: hunt.title, type: hunt.type, article: null }
          }))
        )
        .filter(
          (log) =>
            (!logClient || log.customerId === logClient) &&
            (!logResult || log.result === logResult)
        )
        .sort((a, b) => new Date(b.ranAt).getTime() - new Date(a.ranAt).getTime()),
    [article, logClient, logResult]
  );

  if (isLoading && !article) {
    return (
      <Box className="flex justify-center p-10">
        <CircularProgress />
      </Box>
    );
  }
  if (!article) {
    return (
      <Box className="space-y-3">
        <TiBreadcrumbs items={[<TiLink key="h" href="/demc/threat-intel/hunting">Threat Hunting</TiLink>, 'Article']} />
        <Alert severity="warning">Article not found.</Alert>
      </Box>
    );
  }

  const analysis = article.analysis;
  const running = article.analysisStatus === 'running';
  const analyze = async (): Promise<void> => {
    await run('post', `/api/threat-hunting/analyze/${article.id}`, {}, 'Starting AI analysis...');
    await mutate();
  };
  const refresh = (): void => void mutate();

  return (
    <Box className="space-y-4">
      <TiBreadcrumbs
        items={[
          <TiLink key="h" href="/demc/threat-intel/hunting">
            Threat Hunting
          </TiLink>,
          'Article'
        ]}
      />

      {/* Header */}
      <Section
        title={article.title}
        action={
          <Box className="flex gap-2">
            <a href={article.link} target="_blank" rel="noopener noreferrer">
              <CustomButton label="Original" variant="outlined" fullWidth={false} startIcon={<OpenIcon />} />
            </a>
            {canManage ? (
              <>
                <CustomButton
                  label={analysis ? 'Re-analyse' : 'Analyse with AI'}
                  fullWidth={false}
                  startIcon={<AiIcon />}
                  isLoading={isAction || running}
                  handleAction={analyze}
                />
                <CustomButton
                  label=""
                  color="error"
                  variant="outlined"
                  fullWidth={false}
                  startIcon={<DeleteIcon />}
                  handleAction={(): void => setDialog('delete')}
                />
              </>
            ) : null}
          </Box>
        }
      >
        <Box className="space-y-2">
          <Box className="flex flex-wrap items-center gap-2 text-sm" sx={{ color: 'text.secondary' }}>
            <PriorityChip priority={article.priority} />
            <span>{article.source}</span>·<span>{ORIGIN_LABEL[article.origin] ?? article.origin}</span>·
            <span>Published {fmtDate(article.publishedAt)}</span>
            {article.analyzedAt ? <>·<span>Analysed {fmtDate(article.analyzedAt)}</span></> : null}
          </Box>
          {article.summary ? <Box className="text-sm">{article.summary}</Box> : null}
          <Box className="flex flex-wrap items-center gap-1 text-sm">
            <b className="mr-1">Clients:</b>
            {article.matchedClients.length ? (
              article.matchedClients.map((client) => (
                <Chip key={client.id} size="small" color="secondary" label={client.name} />
              ))
            ) : (
              <span>none matched</span>
            )}
          </Box>
          <Box className="flex flex-wrap items-center gap-1 text-sm">
            <b className="mr-1">Keywords:</b>
            {article.matchedKeywords.length ? (
              article.matchedKeywords.map((keyword) => (
                <Tooltip key={`${keyword.type}:${keyword.value}`} title={KEYWORD_TYPE_LABEL[keyword.type] ?? keyword.type}>
                  <Chip size="small" variant="outlined" label={keyword.value} />
                </Tooltip>
              ))
            ) : (
              <span>none</span>
            )}
          </Box>
          {running ? (
            <Alert severity="info" icon={<CircularProgress size={18} />}>
              AI is reading the article and extracting IOCs. This page updates by itself.
            </Alert>
          ) : null}
          {article.analysisStatus === 'failed' && article.analysisError ? (
            <Alert severity="error">AI analysis failed: {article.analysisError}</Alert>
          ) : null}
          {article.analysisStatus === 'pending' && !running ? (
            <Alert severity="info">
              Not analysed yet.{canManage ? ' Click "Analyse with AI" to summarise it and extract IOCs.' : ''}
            </Alert>
          ) : null}
        </Box>
      </Section>

      {/* Summary */}
      <Section title="Summary">
        {analysis ? (
          <Box className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SummaryField label="What happened" text={analysis.summary.whatHappened} />
            <SummaryField label="Who is at risk" text={analysis.summary.whoIsAtRisk} />
            <SummaryField label="What to check or patch" text={analysis.summary.whatToCheck} />
            <Box>
              <Box className="text-xs font-bold uppercase" sx={{ color: 'text.secondary' }}>
                Priority
              </Box>
              <Box className="flex items-start gap-2 text-sm">
                <PriorityChip priority={analysis.summary.priority} />
                <span>{analysis.summary.priorityReason}</span>
              </Box>
            </Box>
          </Box>
        ) : (
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            Available after the AI analysis.
          </Box>
        )}
      </Section>

      <Box className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Tools & techniques */}
        <Section title="Tools and Techniques">
          {analysis ? (
            <Box className="space-y-3">
              <Box>
                <Box className="text-xs font-bold uppercase" sx={{ color: 'text.secondary' }}>
                  Tools / malware
                </Box>
                {analysis.tools.length ? <ChipList items={analysis.tools} /> : <Box className="text-sm">-</Box>}
              </Box>
              <Box>
                <Box className="text-xs font-bold uppercase" sx={{ color: 'text.secondary' }}>
                  MITRE ATT&amp;CK
                </Box>
                {analysis.techniques.length ? (
                  <Box className="flex flex-wrap gap-1 py-1">
                    {analysis.techniques.map((technique) => (
                      <a
                        key={technique.id}
                        href={`https://attack.mitre.org/techniques/${technique.id.replace('.', '/')}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Chip size="small" clickable label={`${technique.id} ${technique.name}`} />
                      </a>
                    ))}
                  </Box>
                ) : (
                  <Box className="text-sm">-</Box>
                )}
              </Box>
            </Box>
          ) : (
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              Available after the AI analysis.
            </Box>
          )}
        </Section>

        {/* Products & CVEs */}
        <Section title="Affected Products and CVEs">
          {analysis ? (
            <Box className="space-y-3">
              {analysis.products.length ? (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Vendor</TableCell>
                      <TableCell>Product</TableCell>
                      <TableCell>Versions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {analysis.products.map((product, index) => (
                      <TableRow key={index}>
                        <TableCell>{product.vendor}</TableCell>
                        <TableCell>{product.product}</TableCell>
                        <TableCell>{product.versions}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <Box className="text-sm">No specific products.</Box>
              )}
              <Box className="flex flex-wrap gap-1">
                {analysis.cves.map((cve) => (
                  <a key={cve} href={`https://nvd.nist.gov/vuln/detail/${cve}`} target="_blank" rel="noopener noreferrer">
                    <Chip size="small" color="error" variant="outlined" clickable label={cve} />
                  </a>
                ))}
              </Box>
            </Box>
          ) : (
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              Available after the AI analysis.
            </Box>
          )}
        </Section>
      </Box>

      {/* IOCs */}
      <Section
        title={`IOC List (${article.iocs.length})`}
        action={
          <Box className="flex gap-2">
            {article.iocs.length ? (
              <CustomButton
                label="Copy"
                variant="outlined"
                fullWidth={false}
                startIcon={<CopyIcon />}
                handleAction={(): Promise<void> => copyText(iocs.map((ioc) => ioc.value).join('\n'))}
              />
            ) : null}
            {canEnrich && article.iocs.length ? (
              <CustomButton
                label={`Check in ${[enrichment?.misp ? 'MISP' : '', enrichment?.abuseipdb ? 'AbuseIPDB' : ''].filter(Boolean).join(' & ')}`}
                variant="outlined"
                fullWidth={false}
                startIcon={<ReputationIcon />}
                isLoading={checking}
                handleAction={async (): Promise<void> => {
                  setChecking(true);
                  await run('post', '/api/threat-hunting/ioc/enrich', { articleId: article.id, force: true }, 'Checking IOCs...');
                  setChecking(false);
                  refresh();
                }}
              />
            ) : null}
            {canManage ? (
              <CustomButton label="Add IOC" fullWidth={false} startIcon={<AddIcon />} handleAction={(): void => setDialog('ioc')} />
            ) : null}
          </Box>
        }
      >
        <Box className="space-y-2">
          <FilterBar>
            <SearchField value={iocSearch} onChange={setIocSearch} placeholder="Value or note" />
            <FilterSelect
              label="Type"
              value={iocType}
              onChange={setIocType}
              width={130}
              options={IOC_TYPES.map((t) => ({ value: t, label: t }))}
            />
            <FilterSelect
              label="Source"
              value={iocSource}
              onChange={setIocSource}
              width={130}
              options={[
                { value: 'ai', label: 'AI' },
                { value: 'regex', label: 'Pattern match' },
                { value: 'manual', label: 'Manual' },
                { value: 'misp', label: 'MISP' }
              ]}
            />
          </FilterBar>
          {iocs.length ? (
            <Box className="max-h-[480px] overflow-auto">
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Type</TableCell>
                    <TableCell>Value</TableCell>
                    <TableCell>Source</TableCell>
                    <TableCell>Context</TableCell>
                    <TableCell>Reputation</TableCell>
                    {canManage ? <TableCell /> : null}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {iocs.map((ioc) => (
                    <TableRow key={ioc.id}>
                      <TableCell>
                        <Chip size="small" label={ioc.type} />
                      </TableCell>
                      <TableCell className="font-mono text-xs break-all">{ioc.value}</TableCell>
                      <TableCell className="text-xs">{ioc.source}</TableCell>
                      <TableCell className="text-xs">{ioc.note}</TableCell>
                      <TableCell className="text-xs" sx={{ minWidth: 200 }}>
                        <Reputation ioc={ioc} />
                      </TableCell>
                      {canManage ? (
                        <TableCell>
                          <IconButton
                            size="small"
                            title="Remove IOC"
                            onClick={async (): Promise<void> => {
                              const response = await run('delete', `/api/threat-hunting/ioc/${ioc.id}`, undefined, 'Removing...');
                              if (response.isSuccess) refresh();
                            }}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          ) : (
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              {article.iocs.length ? 'No IOC matches the filter.' : 'No IOCs yet.'}
            </Box>
          )}
        </Box>
      </Section>

      {/* Hunts */}
      <Section
        title="IOC Hunt Queries"
        action={
          canManage ? (
            <Box className="flex gap-2">
              <CustomButton
                label="IOC Hunt"
                fullWidth={false}
                startIcon={<AddIcon />}
                isDisable={!article.iocs.length}
                handleAction={(): void => setDialog('hunt-ioc')}
              />
              <CustomButton
                label="Hypothesis Hunt"
                variant="outlined"
                fullWidth={false}
                startIcon={<AiIcon />}
                handleAction={(): void => setDialog('hunt-hyp')}
              />
            </Box>
          ) : null
        }
      >
        <Box className="space-y-3">
          <Box className="text-xs" sx={{ color: 'text.secondary' }}>
            Queries for Google SecOps (UDM search) and Microsoft Sentinel (KQL). IOC hunts are
            built from the IOC list; AI can also write behaviour-based queries from the article.
          </Box>
          {article.hunts.length ? (
            article.hunts.map((hunt) => (
              <HuntCard key={hunt.id} hunt={hunt} clients={clients} canManage={canManage} onChanged={refresh} inArticle />
            ))
          ) : (
            <Box className="text-sm" sx={{ color: 'text.secondary' }}>
              No hunts yet.
            </Box>
          )}
        </Box>
      </Section>

      {/* Hunt log */}
      <Section title="Hunt Log">
        <Box className="space-y-2">
          <FilterBar>
            <FilterSelect
              label="Client"
              value={logClient}
              onChange={setLogClient}
              options={clients.map((c) => ({ value: c.id, label: c.name }))}
            />
            <FilterSelect
              label="Result"
              value={logResult}
              onChange={setLogResult}
              width={150}
              options={[
                { value: 'no_hits', label: 'No hits' },
                { value: 'hits', label: 'Hits found' },
                { value: 'inconclusive', label: 'Inconclusive' },
                { value: 'error', label: 'Error' }
              ]}
            />
          </FilterBar>
          <HuntLogTable logs={allLogs} canManage={canManage} onChanged={refresh} showHunt />
        </Box>
      </Section>

      {dialog === 'ioc' ? (
        <AddIocDialog
          articleId={article.id}
          open
          onClose={(): void => setDialog(null)}
          onSaved={(): void => {
            setDialog(null);
            refresh();
          }}
        />
      ) : null}
      <NewHuntDialog
        key={dialog ?? 'none'}
        open={dialog === 'hunt-ioc' || dialog === 'hunt-hyp'}
        defaultType={dialog === 'hunt-ioc' ? 'ioc' : 'hypothesis'}
        clients={clients.filter(
          (client) =>
            article.matchedClients.length === 0 ||
            article.matchedClients.some((matched) => matched.id === client.id)
        )}
        articleId={article.id}
        articleTitle={article.title}
        iocCount={article.iocs.length}
        onClose={(): void => setDialog(null)}
        onCreated={(): void => {
          setDialog(null);
          refresh();
        }}
      />
      <CustomConfirmationDialog
        name={`article "${article.title}"`}
        isOpenDialog={dialog === 'delete'}
        isLoading={isAction}
        handleClose={(): void => setDialog(null)}
        handleAction={async (): Promise<void> => {
          const response = await run('delete', `/api/threat-hunting/article/${article.id}`, undefined, 'Removing...');
          if (response.isSuccess) router.push('/demc/threat-intel/hunting');
        }}
      />
    </Box>
  );
}
