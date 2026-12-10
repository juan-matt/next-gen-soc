import { parseTriageInput, queueTriage, triageForApi } from '@/utils/alert-triage';
import { ApiError } from '@/utils/api-handler';
import { getTriageAutoConfig } from '@/utils/integrations';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { intParam, ok, originOf, publicApi } from '@/utils/public-api';
import { customerMatcher } from '@/utils/soc-metrics';

const REUSE_MS = 60 * 60 * 1000;

export default publicApi({
  // Send a case or alert for AI triage.
  POST: {
    scope: 'triage:write',
    handler: async (req, res, key) => {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const input = parseTriageInput(body);
      if (!input.caseId && !input.alertIds.length && !input.alert && !input.entities.length) {
        throw new ApiError(400, 'Send at least a caseId, an alertId, the alert data or entities.');
      }

      // Client: the key's client, or customerId (AgenticSOC id, code or name).
      const matchCustomer = await customerMatcher();
      const asked = body.customerId ?? body.client ?? body.environment;
      const askedId = asked ? matchCustomer(asked) : null;
      if (asked && !askedId) throw new ApiError(400, `No AgenticSOC client matches "${String(asked).slice(0, 100)}".`);
      if (key.customerId && askedId && askedId !== key.customerId) {
        throw new ApiError(403, 'This API key can only send alerts for its own client.');
      }
      const customerId = key.customerId ?? askedId;
      if (!customerId) throw new ApiError(400, 'Give customerId (AgenticSOC client id, code or name), or use a key tied to a client.');

      const kind = input.caseId ? 'case' : 'alert';
      const externalId = (input.caseId ?? input.alertIds[0] ?? input.alertName ?? 'playbook').slice(0, 200);
      const alertKey = input.alertIds.join(',');

      // The same case / alert sent again within an hour reuses the triage.
      if (body.rerun !== true && body.rerun !== 'true') {
        const recent = await prisma.tiSecopsAnalyses.findMany({
          where: {
            customerId,
            kind,
            externalId,
            source: { in: ['playbook', 'auto'] }, // auto: already pulled by the automatic mode
            status: { in: ['waiting', 'running', 'done'] },
            createdAt: { gte: new Date(Date.now() - REUSE_MS) }
          },
          orderBy: { createdAt: 'desc' },
          take: 10
        });
        const same = recent.find((r) => {
          if (r.source === 'auto') return true;
          try {
            return ((JSON.parse(r.input ?? '{}').alertIds ?? []) as string[]).join(',') === alertKey;
          } catch {
            return false;
          }
        });
        if (same) {
          res.status(200).json({
            isSuccess: true,
            message: 'This case / alert was sent in the last hour: returning that triage. Send "rerun": true to run it again.',
            data: { ...triageForApi(same, originOf(req)), reused: true }
          });
          return;
        }
      }

      // Manual mode (SecOps > Playbook > Run mode): the case / alert is saved and
      // waits for an analyst to start the AI triage.
      if ((await getTriageAutoConfig()).mode !== 'auto') {
        const waiting = await prisma.tiSecopsAnalyses.create({
          data: {
            customerId,
            kind,
            externalId,
            title: (input.alertName ?? `${kind === 'case' ? 'Case' : 'Alert'} ${externalId}`).slice(0, 500),
            status: 'waiting',
            source: 'playbook',
            input: JSON.stringify(input),
            apiKeyId: key.id
          }
        });
        res.status(202).json({
          isSuccess: true,
          message: 'Saved. AgenticSOC is in Manual mode: an analyst starts the AI triage in SecOps > AI triage (status "waiting").',
          data: { ...triageForApi(waiting, originOf(req)), reused: false }
        });
        return;
      }

      const llm = await requireLlm().catch(() => {
        throw new ApiError(503, 'No AI provider is set up in AgenticSOC.');
      });
      const row = await prisma.tiSecopsAnalyses.create({
        data: {
          customerId,
          kind,
          externalId,
          title: (input.alertName ?? `${kind === 'case' ? 'Case' : 'Alert'} ${externalId}`).slice(0, 500),
          status: 'running',
          stage: 'queued',
          source: 'playbook',
          input: JSON.stringify(input),
          provider: `${llm.name} (${llm.model})`,
          apiKeyId: key.id
        }
      });
      queueTriage(row.id);
      res.status(202).json({
        isSuccess: true,
        message: 'Triage started. Read the result with GET /api/v1/triage/{id}?wait=90.',
        data: { ...triageForApi(row, originOf(req)), reused: false }
      });
    }
  },
  // Latest triages, or the latest for one case / alert.
  GET: {
    scope: 'triage:write',
    handler: async (req, res, key) => {
      const caseId = typeof req.query.caseId === 'string' ? req.query.caseId : null;
      const alertId = typeof req.query.alertId === 'string' ? req.query.alertId : null;
      const rows = await prisma.tiSecopsAnalyses.findMany({
        where: {
          ...(key.customerId && { customerId: key.customerId }),
          ...(caseId && { kind: 'case', externalId: caseId }),
          ...(alertId && !caseId && { input: { contains: `"${alertId.replace(/["\\]/g, '')}"` } })
        },
        orderBy: { createdAt: 'desc' },
        take: intParam(req.query.limit, caseId || alertId ? 1 : 50, 1, 200)
      });
      ok(res, rows.map((r) => triageForApi(r, originOf(req))), `Found ${rows.length} triage(s).`);
    }
  }
});
