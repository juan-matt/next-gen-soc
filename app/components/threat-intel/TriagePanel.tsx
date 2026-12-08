'use client';

import { labelCase } from '@/utils/label-case';
import CustomButton from '@/components/custom/CustomButton';
import { UdmEventsTable } from '@/components/threat-intel/HuntPanel';
import { copyText, fmtDate, QueryBlock, Section } from '@/components/threat-intel/TiShared';
import useSession from '@/contexts/ContextSession';
import { ISecopsAnalysis, ITriageEvidence, ITriageSettings, useTiAction, useTiData } from '@/hooks/useThreatIntel';
import { ContentCopy as CopyIcon, Save as SaveIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Link as MuiLink,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField
} from '@mui/material';
import Link from 'next/link';
import { Fragment, ReactElement, ReactNode, useEffect, useState } from 'react';

export const STAGE_TEXT: Record<string, string> = {
  queued: 'Waiting for other triages to finish...',
  fetching: 'Reading the case and alerts from Google SecOps...',
  pivoting: 'Looking up raw events and other events of each entity in SecOps...',
  enriching: 'Checking reputation in MISP, AbuseIPDB and AgenticSOC threat intel...',
  analysing: 'AI is reading the evidence and writing the triage...'
};

const scoreColor = (score: number): 'error' | 'warning' | 'success' =>
  score >= 75 ? 'error' : score >= 25 ? 'warning' : 'success';

// What AgenticSOC collected before the AI wrote the triage.
export function TriageEvidenceView(props: { evidence: ITriageEvidence }): ReactElement {
  const e = props.evidence;
  const [open, setOpen] = useState<string | null>(null);
  const pivotOf = (type: string, value: string) => e.pivots.find((p) => p.type === type && p.value === value);
  const repOf = (type: string, value: string) => e.reputation.find((r) => r.type === type && r.value === value);
  const shown = open ? e.pivots.find((p) => `${p.type}:${p.value}` === open) : null;

  return (
    <Section title="Evidence collected">
      <Box className="space-y-3 text-sm">
        <Box sx={{ color: 'text.secondary' }}>
          Window searched: {fmtDate(e.window.start)} to {fmtDate(e.window.end)} ({e.window.hours} h before and after the alert).{' '}
          {e.secops.connected
            ? `Read from SecOps: ${e.secops.fetched.join(', ') || 'nothing'}.`
            : 'SecOps was not searched (no SecOps MCP connection for this client).'}
        </Box>
        {e.notes.length ? (
          <Alert severity="info">
            <Box component="ul" className="list-disc pl-4">
              {e.notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </Box>
          </Alert>
        ) : null}

        {e.entities.length ? (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Entity</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Other events around the alert</TableCell>
                <TableCell>Reputation</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {e.entities.map((entity) => {
                const pivot = pivotOf(entity.type, entity.value);
                const rep = repOf(entity.type, entity.value);
                const key = `${entity.type}:${entity.value}`;
                return (
                  <TableRow key={key}>
                    <TableCell className="font-mono text-xs break-all">
                      {entity.value}
                      {entity.from === 'playbook' ? (
                        <Chip size="small" variant="outlined" label="from playbook" className="ml-1" sx={{ height: 18, fontSize: 10 }} />
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">{entity.type}</TableCell>
                    <TableCell className="text-xs">
                      {!pivot ? (
                        '-'
                      ) : pivot.error ? (
                        <Box sx={{ color: 'error.main' }}>{pivot.error}</Box>
                      ) : (
                        <Box>
                          <Box
                            component="span"
                            className={pivot.hitCount ? 'cursor-pointer font-semibold hover:underline' : ''}
                            sx={pivot.hitCount ? { color: 'secondary.main' } : undefined}
                            onClick={(): void => {
                              if (pivot.hitCount) setOpen(open === key ? null : key);
                            }}
                          >
                            {pivot.hitCount}
                            {pivot.moreAvailable ? '+' : ''} event(s)
                          </Box>
                          {pivot.byEventType.length ? (
                            <Box sx={{ color: 'text.secondary' }}>
                              {pivot.byEventType
                                .slice(0, 4)
                                .map((t) => `${t.name} ${t.count}`)
                                .join(', ')}
                            </Box>
                          ) : null}
                        </Box>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <Box className="flex flex-wrap gap-1">
                        {rep?.abuseipdb ? (
                          <MuiLink href={rep.abuseipdb.url} target="_blank" rel="noreferrer" underline="none">
                            <Chip
                              size="small"
                              color={scoreColor(rep.abuseipdb.score)}
                              variant="outlined"
                              label={`AbuseIPDB ${rep.abuseipdb.score}/100${rep.abuseipdb.isTor ? ' · Tor' : ''}`}
                            />
                          </MuiLink>
                        ) : null}
                        {rep?.misp ? (
                          rep.misp.events.length ? (
                            <MuiLink href={rep.misp.events[0].url} target="_blank" rel="noreferrer" underline="none">
                              <Chip size="small" color="error" variant="outlined" label={`MISP: ${rep.misp.events.length} event(s)`} />
                            </MuiLink>
                          ) : (
                            <Chip size="small" variant="outlined" label="MISP: not found" />
                          )
                        ) : null}
                        {rep?.demcIntel.length ? (
                          <MuiLink href={`/demc/threat-intel/hunting/${rep.demcIntel[0].articleId}`} target="_blank" underline="none">
                            <Chip size="small" color="warning" variant="outlined" label={`AgenticSOC intel: ${rep.demcIntel.length}`} />
                          </MuiLink>
                        ) : null}
                        {!rep ? <Box sx={{ color: 'text.secondary' }}>-</Box> : null}
                      </Box>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : null}

        {shown ? (
          <Box className="space-y-2">
            <QueryBlock title={`UDM search for ${shown.value}`} query={shown.query} />
            <UdmEventsTable events={shown.sample} />
          </Box>
        ) : null}

        {e.rawEvents.events.length || e.rawEvents.raw.length ? (
          <Box className="space-y-1">
            <Box className="font-bold">Raw events ({e.rawEvents.source})</Box>
            <UdmEventsTable events={e.rawEvents.events} raw={e.rawEvents.raw} />
          </Box>
        ) : null}
      </Box>
    </Section>
  );
}

// ===== The AI triage result (the JSON reply of the triage instructions) =====

export const VERDICT_LABEL: Record<string, string> = { escalate: 'Escalate', investigate: 'Investigate', close: 'Close' };
export const VERDICT_COLOR: Record<string, 'error' | 'warning' | 'success'> = {
  escalate: 'error',
  investigate: 'warning',
  close: 'success'
};
const LEVEL_COLOR: Record<string, 'error' | 'warning' | 'success' | 'default'> = {
  high: 'error',
  medium: 'warning',
  low: 'success'
};
const OUTCOME_COLOR: Record<string, 'error' | 'warning' | 'success' | 'default' | 'info'> = {
  succeeded: 'error',
  allowed: 'error',
  partial: 'warning',
  unknown: 'default',
  failed: 'success',
  blocked: 'success'
};

// "**Label:** text `code`" -> bold label and code.
export function RichText(props: { text: string }): ReactElement {
  const parts = props.text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <b key={i}>{part.slice(2, -2)}</b>
        ) : part.startsWith('`') && part.endsWith('`') ? (
          <Box key={i} component="code" sx={{ fontFamily: 'monospace', fontSize: 12, bgcolor: 'action.hover', px: 0.5, borderRadius: 0.5 }}>
            {part.slice(1, -1)}
          </Box>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}

function Bullets(props: { items: string[]; ordered?: boolean; copy?: boolean }): ReactElement | null {
  if (!props.items.length) return null;
  const Tag = props.ordered ? 'ol' : 'ul';
  return (
    <Box component={Tag} className={`${props.ordered ? 'list-decimal' : 'list-disc'} space-y-1 pl-5 text-sm`}>
      {props.items.map((item, i) => (
        <li key={i}>
          <RichText text={item} />
          {props.copy ? (
            <Box
              component="span"
              className="ml-1 cursor-pointer text-xs hover:underline"
              sx={{ color: 'secondary.main' }}
              onClick={(): void => void copyText(item.replace(/\*\*/g, ''))}
            >
              copy
            </Box>
          ) : null}
        </li>
      ))}
    </Box>
  );
}

function Block(props: { title: string; children: ReactNode; copy?: string }): ReactElement {
  return (
    <Box className="space-y-1">
      <Box className="flex items-center gap-2 text-sm font-bold">
        {props.title}
        {props.copy ? (
          <Box
            component="span"
            className="cursor-pointer text-xs font-normal hover:underline"
            sx={{ color: 'secondary.main' }}
            onClick={(): void => void copyText(props.copy!)}
          >
            copy
          </Box>
        ) : null}
      </Box>
      {props.children}
    </Box>
  );
}

const jiraText = (j: NonNullable<ISecopsAnalysis['result']>['jira']): string =>
  `Analyst verdict:\n${j.analyst_verdict}\n\n${j.verdict_explanation}\n\nDescription:\n${j.description}\n\nRecommended actions:\n${j.recommended_actions.map((a, i) => `${i + 1}. ${a}`).join('\n')}`;

export function TriageResultView(props: { analysis: ISecopsAnalysis }): ReactElement | null {
  const { analysis } = props;
  const r = analysis.result;
  const [tab, setTab] = useState(0);
  if (!r?.assessment) return <Alert severity="warning">This analysis was made in an older format. Run it again.</Alert>;
  const a = r.assessment;
  const t = r.triage;
  const triageFields = [
    ['Rule', t.rule],
    ['Severity', t.severity],
    ['Time', t.timestamp],
    ['Log type', t.log_type],
    ['Host', t.host_name],
    ['Host IP', t.host_ip],
    ['User', t.user],
    ['Process', t.process],
    ['Source IP', t.source_ip],
    ['Destination', [t.destination_ip, t.destination_port].filter(Boolean).join(':')],
    ['Event id', t.event_id],
    ['External IOCs', t.external_iocs.join(', ')],
    ['Asset role', r.context.asset_role],
    ['Asset criticality', r.context.asset_criticality],
    ['Identity', r.context.identity]
  ].filter(([, v]) => v && v !== 'not available');

  return (
    <Box className="space-y-3">
      <Box className="flex flex-wrap items-center gap-2">
        <Chip color={VERDICT_COLOR[a.verdict] ?? 'default'} label={VERDICT_LABEL[a.verdict] ?? a.verdict} />
        <Chip variant="outlined" color={LEVEL_COLOR[a.true_positive_likelihood] ?? 'default'} label={`TP likelihood: ${a.true_positive_likelihood}`} />
        <Chip variant="outlined" label={`Confidence: ${a.confidence}`} />
        {a.confirmed_intrusion ? <Chip color="error" label="Confirmed intrusion" /> : null}
        <Chip variant="outlined" label={a.kill_chain_stage} />
        {analysis.source === 'playbook' ? <Chip size="small" color="secondary" variant="outlined" label="From playbook" /> : null}
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {analysis.provider} · {fmtDate(analysis.finishedAt)}
        </Box>
      </Box>
      <Alert severity={VERDICT_COLOR[a.verdict] === 'success' ? 'success' : VERDICT_COLOR[a.verdict] === 'error' ? 'error' : 'warning'}>
        <Box className="text-sm whitespace-pre-wrap">{a.summary}</Box>
        {a.decisive_question ? (
          <Box className="mt-1 text-sm">
            <b>Decisive question:</b> {a.decisive_question}
          </Box>
        ) : null}
      </Alert>

      <Tabs value={tab} onChange={(_e, v: number): void => setTab(v)} variant="scrollable" textColor="secondary" indicatorColor="secondary">
        <Tab label="Assessment" />
        <Tab label="Activities & timeline" />
        <Tab label="Customer (Jira)" />
        <Tab label="Report" />
        <Tab label="Evidence collected" />
        <Tab label="Data sent to AI" />
      </Tabs>

      {tab === 0 ? (
        <Box className="space-y-3">
          <Block title="Rationale">
            <Bullets items={a.rationale} />
          </Block>
          <Block title="Evidence">
            <Bullets items={a.evidence_for_escalating} />
          </Block>
          <Block title="Recommended next checks">
            <Bullets items={a.recommended_next_checks} ordered copy />
          </Block>
          {a.data_gaps.length ? (
            <Block title="Data gaps">
              <Bullets items={a.data_gaps} />
            </Block>
          ) : null}
          <Block title="Kill chain and MITRE ATT&CK">
            <Box className="text-sm">
              <b>{a.mitre_tactic}</b> · {a.mitre_technique}
            </Box>
            <Box className="text-sm">{a.kill_chain_detail}</Box>
            {r.mitre.length ? (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Tactic</TableCell>
                    <TableCell>Technique</TableCell>
                    <TableCell>Activity</TableCell>
                    <TableCell>Evidence</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {r.mitre.map((m, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-xs">{m.tactic}</TableCell>
                      <TableCell className="text-xs">{m.technique}</TableCell>
                      <TableCell className="text-xs">{m.activity}</TableCell>
                      <TableCell className="text-xs">{m.evidence}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </Block>
          {r.indicators.length ? (
            <Block title="Indicators" copy={r.indicators.map((i) => i.value).join('\n')}>
              <Table size="small">
                <TableBody>
                  {r.indicators.map((i, n) => (
                    <TableRow key={n}>
                      <TableCell className="font-mono text-xs break-all">{i.value}</TableCell>
                      <TableCell className="text-xs">{i.type}</TableCell>
                      <TableCell className="text-xs">{i.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Block>
          ) : null}
          {r.context.threat_intel.length ? (
            <Block title="Threat intel">
              <Table size="small">
                <TableBody>
                  {r.context.threat_intel.map((ti, n) => (
                    <TableRow key={n}>
                      <TableCell className="font-mono text-xs">{ti.ip}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          variant="outlined"
                          color={ti.verdict === 'malicious' ? 'error' : ti.verdict === 'suspicious' ? 'warning' : ti.verdict === 'clean' ? 'success' : 'default'}
                          label={labelCase(ti.verdict)}
                        />
                      </TableCell>
                      <TableCell className="text-xs">{ti.detail}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Block>
          ) : null}
          <Block title="Correlation">
            <Box className="text-sm">
              {r.correlation.related_count} related activit{r.correlation.related_count === 1 ? 'y' : 'ies'}
              {r.correlation.across_sources ? ', across log sources' : ''}
              {r.correlation.sources.length ? ` (${r.correlation.sources.join(', ')})` : ''}. {r.correlation.narrative}
            </Box>
          </Block>
          {triageFields.length ? (
            <Block title="Deciding activity">
              <Table size="small">
                <TableBody>
                  {triageFields.map(([k, v]) => (
                    <TableRow key={k}>
                      <TableCell className="w-44 text-xs font-bold">{k}</TableCell>
                      <TableCell className="font-mono text-xs break-all">{v}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Block>
          ) : null}
        </Box>
      ) : null}

      {tab === 1 ? (
        <Box className="space-y-3">
          <Box className="text-sm">{r.incident_narrative}</Box>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Activity</TableCell>
                <TableCell>Alerts</TableCell>
                <TableCell>Window</TableCell>
                <TableCell>Outcome</TableCell>
                <TableCell>What happened</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {r.activities.map((act, i) => (
                <TableRow key={i}>
                  <TableCell className="text-xs font-bold">
                    {act.detection}
                    <Box className="font-normal">{act.mitre_technique}</Box>
                  </TableCell>
                  <TableCell className="text-xs">{act.alert_count}</TableCell>
                  <TableCell className="text-xs whitespace-nowrap">{act.window}</TableCell>
                  <TableCell>
                    <Chip size="small" variant="outlined" color={OUTCOME_COLOR[act.outcome] ?? 'default'} label={act.outcome} />
                  </TableCell>
                  <TableCell className="text-xs">
                    {act.what_happened}
                    <Box sx={{ color: 'text.secondary' }}>{act.assessment}</Box>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Block title="Timeline (UTC)">
            <Table size="small">
              <TableBody>
                {r.timeline.map((e, i) => (
                  <TableRow key={i}>
                    <TableCell className="text-xs whitespace-nowrap">{e.timestamp}</TableCell>
                    <TableCell className="text-xs">{e.source}</TableCell>
                    <TableCell className="text-xs">{e.event}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Block>
        </Box>
      ) : null}

      {tab === 2 ? (
        <Box className="space-y-3">
          <Box className="flex justify-end">
            <CustomButton label="Copy all" variant="text" fullWidth={false} startIcon={<CopyIcon />} handleAction={(): Promise<void> => copyText(jiraText(r.jira))} />
          </Box>
          <Block title="Analyst verdict" copy={r.jira.analyst_verdict}>
            <Box className="text-sm">{r.jira.analyst_verdict}</Box>
          </Block>
          <Block title="Verdict explanation" copy={r.jira.verdict_explanation}>
            <Box className="text-sm whitespace-pre-wrap">{r.jira.verdict_explanation}</Box>
          </Block>
          <Block title="Description" copy={r.jira.description}>
            <Box className="text-sm">{r.jira.description}</Box>
          </Block>
          <Block title="Recommended actions" copy={r.jira.recommended_actions.map((x, i) => `${i + 1}. ${x}`).join('\n')}>
            <Bullets items={r.jira.recommended_actions} ordered />
          </Block>
        </Box>
      ) : null}

      {tab === 3 ? (
        <Box className="space-y-2">
          <Box className="flex justify-end">
            <CustomButton
              label="Copy Markdown"
              variant="text"
              fullWidth={false}
              startIcon={<CopyIcon />}
              handleAction={(): Promise<void> => copyText(r.report_markdown)}
            />
          </Box>
          {analysis.reportHtml ? (
            <Box className="ai-markdown text-sm" sx={{ '& h2': { fontWeight: 700, fontSize: 16, mt: 2, mb: 1 }, '& ul': { listStyle: 'disc', pl: 3 }, '& ol': { listStyle: 'decimal', pl: 3 }, '& code': { fontFamily: 'monospace', bgcolor: 'action.hover', px: 0.5 } }} dangerouslySetInnerHTML={{ __html: analysis.reportHtml }} />
          ) : (
            <Box className="text-sm whitespace-pre-wrap">{r.report_markdown}</Box>
          )}
        </Box>
      ) : null}

      {tab === 4 ? (
        analysis.evidence ? <TriageEvidenceView evidence={analysis.evidence} /> : <Box className="text-sm">-</Box>
      ) : null}

      {tab === 5 ? (
        <Box className="space-y-2">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            CASE_DATA appended to the triage instructions ({analysis.evidence?.promptChars?.toLocaleString() ?? '?'} characters in total). The AI saw only this data.
          </Box>
          <QueryBlock title="CASE_DATA" query={JSON.stringify(analysis.evidence?.caseData ?? null, null, 2)} />
        </Box>
      ) : null}
    </Box>
  );
}

// ===== Playbook tab: settings and how to call AgenticSOC from a SOAR playbook =====

const EXAMPLE_BODY = `{
  "customerId": "DYN",
  "caseId": "[Case.Id]",
  "alertId": "[Alert.Identifier]",
  "alertName": "[Alert.Name]",
  "additionalContext": "[Google Chronicle_Get Case Summary.JsonResult]",
  "threatIntel": "VirusTotal=[VirusTotalV3_Enrich IP.JsonResult]"
}`;

const IDE_SCRIPT = `import json, requests
from ScriptResult import EXECUTION_STATE_COMPLETED, EXECUTION_STATE_FAILED
from SiemplifyAction import SiemplifyAction
from SiemplifyUtils import output_handler

AgenticSOC = "https://YOUR-AgenticSOC-HOST"      # AgenticSOC address
API_KEY = "demc_..."                  # key with the "AI alert triage" scope
CLIENT = "DYN"                        # AgenticSOC client code

def entity_json(e):
    return {"identifier": e.identifier, "entity_type": e.entity_type,
            "is_internal": bool(getattr(e, "is_internal", False)),
            "is_suspicious": bool(getattr(e, "is_suspicious", False)),
            "is_enriched": bool(getattr(e, "is_enriched", False)),
            "additional_properties": getattr(e, "additional_properties", None) or {}}

def alert_json(a):
    return {"identifier": a.identifier, "name": a.name,
            "additional_properties": getattr(a, "additional_properties", None) or {},
            "entities": [entity_json(e) for e in getattr(a, "entities", None) or []],
            "security_events": [{"additional_properties": getattr(ev, "additional_properties", None) or {}}
                                for ev in getattr(a, "security_events", None) or []][:50]}

@output_handler
def main():
    siemplify = SiemplifyAction()
    alert = siemplify.current_alert
    body = {
        "customerId": CLIENT,
        "caseId": str(siemplify.case_id),
        "alertId": alert.identifier,
        "alertName": alert.name,
        "alerts": [alert_json(a) for a in list(siemplify.case.alerts or [])[:50]],
        "additionalContext": siemplify.extract_action_param("Additional Context", default_value="") or "",
        "threatIntel": siemplify.extract_action_param("Threat Intel Results", default_value="") or "",
    }
    headers = {"Authorization": "Bearer " + API_KEY}
    triage = requests.post(AgenticSOC + "/api/v1/triage", json=body, headers=headers, timeout=60).json()["data"]
    for _ in range(4):                    # up to about 6 minutes
        if triage["status"] != "running":
            break
        triage = requests.get(AgenticSOC + "/api/v1/triage/" + triage["id"] + "?wait=90",
                              headers=headers, timeout=100).json()["data"]
    if triage["status"] != "done":
        siemplify.end("AgenticSOC triage not finished: " + str(triage.get("error") or triage["status"]), "", EXECUTION_STATE_FAILED)
        return
    result = triage["result"]
    jira = result["jira"]
    siemplify.add_comment(jira["analyst_verdict"] + "\\n\\n" + jira["verdict_explanation"])
    siemplify.result.add_result_json(result)
    siemplify.end("AgenticSOC triage: " + result["assessment"]["verdict"], json.dumps(result), EXECUTION_STATE_COMPLETED)

if __name__ == "__main__":
    main()`;

export function PlaybookTab(): ReactElement {
  const { hasPermission } = useSession();
  const canManage = hasPermission('secops.manage');
  const { run } = useTiAction();
  const { data, mutate } = useTiData<ITriageSettings>('/api/secops/triage-settings');
  const [form, setForm] = useState<Omit<ITriageSettings, 'defaultInstructions'> | null>(null);
  const [saving, setSaving] = useState(false);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    if (data) setForm({ instructions: data.instructions, windowHours: data.windowHours, maxEntities: data.maxEntities });
  }, [data]);

  if (!form || !data) return <CircularProgress size={24} />;
  const save = async (): Promise<void> => {
    setSaving(true);
    await run('put', '/api/secops/triage-settings', form, 'Saving...');
    setSaving(false);
    await mutate();
  };

  return (
    <Box className="space-y-3">
      <Alert severity="info">
        This tab is the setup for the SOAR playbook: the triage prompt and settings below are saved and used by every AI triage. For a guide to
        every AgenticSOC menu, open{' '}
        <Link href="/demc/guidance#guide-ti-secops" className="font-semibold underline">
          Guidance
        </Link>
        .
      </Alert>
      <Section title="How it works">
        <Box component="ol" className="list-decimal space-y-1 pl-5 text-sm">
          <li>The SecOps SOAR playbook sends the case / alert to AgenticSOC (POST /api/v1/triage).</li>
          <li>AgenticSOC reads the case, its alerts and comments from Google SecOps (read-only, through the client&apos;s SecOps MCP connection).</li>
          <li>It builds the activities: alerts grouped by detection rule, duplicate alerts and events merged, with the recorded security actions.</li>
          <li>It finds the raw events (by event id, and the UDM events of the alert) and the entities (IP, user, email, host, domain, URL, hash).</li>
          <li>
            It searches SecOps for other events of each entity from {form.windowHours} h before to {form.windowHours} h after the alert
            (&quot;UDM host activity&quot; and &quot;UDM IOC spread&quot;).
          </li>
          <li>It checks external IPs, domains, URLs and hashes in MISP, AbuseIPDB and AgenticSOC threat intel.</li>
          <li>
            The triage instructions below + CASE_DATA go to the AI, which replies with the JSON the instructions define. Only this data
            is given to the AI; what it sent can be checked in &quot;Data sent to AI&quot; on each triage.
          </li>
          <li>The playbook reads the result (GET /api/v1/triage/&#123;id&#125;) and posts it to the case. AgenticSOC itself never writes to SecOps.</li>
        </Box>
      </Section>

      <Section
        title="Triage instructions (prompt)"
        action={
          canManage ? (
            <CustomButton label="Save" fullWidth={false} startIcon={<SaveIcon />} isLoading={saving} handleAction={save} />
          ) : null
        }
      >
        <Box className="space-y-3">
          <Box className="text-sm" sx={{ color: 'text.secondary' }}>
            The default is AgenticSOC's built-in triage prompt. AgenticSOC appends
            &quot;CASE_DATA:&quot; and the case JSON to it. Keep the JSON reply format: AgenticSOC reads its fields (verdict, activities,
            jira, report_markdown...).
          </Box>
          <TextField
            fullWidth
            multiline
            minRows={16}
            maxRows={40}
            value={form.instructions}
            disabled={!canManage}
            onChange={(e): void => setForm({ ...form, instructions: e.target.value })}
            slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 } } }}
          />
          <Box className="flex flex-wrap items-center gap-3">
            <TextField
              size="small"
              type="number"
              label="Hours before and after the alert"
              value={form.windowHours}
              disabled={!canManage}
              onChange={(e): void => setForm({ ...form, windowHours: Number(e.target.value) })}
              sx={{ width: 240 }}
            />
            <TextField
              size="small"
              type="number"
              label="Entities to search (max 25)"
              value={form.maxEntities}
              disabled={!canManage}
              onChange={(e): void => setForm({ ...form, maxEntities: Number(e.target.value) })}
              sx={{ width: 200 }}
            />
            {canManage && form.instructions.trim() !== data.defaultInstructions.trim() ? (
              <CustomButton
                label="Use the default prompt"
                variant="text"
                fullWidth={false}
                handleAction={(): void => setForm({ ...form, instructions: data.defaultInstructions })}
              />
            ) : null}
          </Box>
        </Box>
      </Section>

      <Section title="Set up the playbook (Google SecOps SOAR)">
        <Box className="space-y-3 text-sm">
          <Box component="ol" className="list-decimal space-y-1 pl-5">
            <li>
              In AgenticSOC, Admin &gt; API Access: create a key with the <b>AI alert triage</b> scope (tie it to the client if the playbook
              serves one client).
            </li>
            <li>
              In SecOps SOAR, add a custom action in the IDE (script below). It sends the case&apos;s alerts with their entities and
              security events (what SOAR holds), waits for the result and adds the customer text to the case as a comment. The
              <b> HTTP V2</b> action <b>Execute HTTP Request</b> also works for sending (caseId and alertId only; AgenticSOC then reads the rest
              from SecOps).
            </li>
            <li>
              If the playbook already runs an action that builds the investigation prompt, its JsonResult (the CASE_DATA it built) can be
              sent as <code>caseData</code>; AgenticSOC then uses those activities and entities as they are and adds its own SecOps searches and
              threat intel.
            </li>
          </Box>
          <QueryBlock
            title="Request"
            query={`POST ${origin}/api/v1/triage
Authorization: Bearer demc_...
Content-Type: application/json

${EXAMPLE_BODY}`}
          />
          <Box>
            <b>Fields.</b> customerId: AgenticSOC client id, code or name (not needed with a key tied to a client). caseId and/or alertId (or
            alertIds): what AgenticSOC reads from SecOps. alerts: the SOAR alerts of the case (identifier, name, additional_properties,
            entities, security_events). caseData: CASE_DATA from the SOAR action. entities, eventIds, alert (a SIEM alert / detection
            JSON), additionalContext (Gemini case summary, detection details, UDM results) and threatIntel (results of enrichment steps
            such as VirusTotal) are optional. rerun: true runs it again (otherwise the same case / alert sent within an hour returns the
            earlier triage).
          </Box>
          <QueryBlock
            title="Result (repeat while status is running)"
            query={`GET ${origin}/api/v1/triage/{id}?wait=90
-> data: { status, stage, verdict, truePositiveLikelihood, confidence, confirmedIntrusion, summary,
           analystVerdict, report (report_markdown), result (the full JSON reply), url }`}
          />
          <QueryBlock title="Custom IDE action (Python) - check the names against your SOAR version" query={IDE_SCRIPT} />
        </Box>
      </Section>
    </Box>
  );
}
