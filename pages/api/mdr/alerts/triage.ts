import { ApiError, apiHandler } from '@/utils/api-handler';
import { ITriageInput, normaliseEntity, queueTriage } from '@/utils/alert-triage';
import { requireLlm } from '@/utils/llm';
import { getMdrAlert, MDR_SOURCE_LABEL, MdrSource } from '@/utils/mdr-sources';
import prisma from '@/utils/prisma';

// AI triage of one MDR alert. The alert is read again from the console
// (read-only), then goes through the same triage as SecOps alerts: the
// client's SecOps is searched for its entities when connected.
export default apiHandler({
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const source: MdrSource | null = body.source === 'sentinelone' || body.source === 'cortex' ? body.source : null;
    const id = typeof body.id === 'string' ? body.id.trim().slice(0, 100) : '';
    const customerId = typeof body.customerId === 'string' ? body.customerId.slice(0, 25) : '';
    if (!source || !id) throw new ApiError(400, 'Source and alert ID are required.');
    if (!customerId) throw new ApiError(400, 'This alert has no AgenticSOC client: map the MDR customer / Cortex tenant to a client first.');
    const alert = await getMdrAlert(source, id, customerId);
    const llm = await requireLlm();

    const entities = [
      ...alert.hosts.map((v) => normaliseEntity('hostname', v)),
      ...alert.users.map((v) => normaliseEntity('user', v)),
      ...alert.ips.map((v) => normaliseEntity('ip', v)),
      ...alert.hashes.map((v) => normaliseEntity(null, v))
    ].filter((e): e is NonNullable<typeof e> => !!e);
    const raw = JSON.stringify(alert.raw);
    const input: ITriageInput = {
      caseId: null,
      alertIds: [],
      alertName: alert.title.slice(0, 500),
      ruleName: null,
      severity: alert.severity,
      alertTime: alert.time,
      entities: entities.slice(0, 50),
      eventIds: [],
      alert: raw.length > 400_000 ? { truncated: raw.slice(0, 400_000) } : alert.raw,
      alerts: [],
      caseData: null,
      additionalContext: [
        `Source: ${MDR_SOURCE_LABEL[source]} (${alert.sourceName}), ${source === 'sentinelone' ? 'threat' : 'incident'} ${alert.id}.`,
        alert.status ? `Status in the console: ${alert.status}.` : '',
        alert.verdict ? `Analyst verdict in the console: ${alert.verdict}.` : '',
        alert.detail ?? ''
      ]
        .filter(Boolean)
        .join('\n'),
      threatIntel: '',
      secopsVia: 'auto'
    };
    const row = await prisma.tiSecopsAnalyses.create({
      data: {
        customerId,
        kind: 'alert',
        externalId: `${source}:${alert.id}`.slice(0, 200),
        title: `${MDR_SOURCE_LABEL[source]}: ${alert.title}`.slice(0, 500),
        status: 'running',
        stage: 'queued',
        source: 'mdr',
        input: JSON.stringify(input),
        alertTime: alert.time ? new Date(alert.time) : null,
        provider: `${llm.name} (${llm.model})`,
        createdById: session.id
      }
    });
    queueTriage(row.id);
    res.status(202).json({ isSuccess: true, message: 'AI triage started. The result is in SecOps > AI triage.', data: { id: row.id } });
  }
});
