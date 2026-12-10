import { IChronicle } from '@/interfaces/core';
import { getChronicleRules, getChronicleRuleStatus } from '@/utils/chronicle';
import prisma from '@/utils/prisma';
import 'server-only';

// Use Case > Detection > Sync GSO > Import: brings the custom rules that run in
// a client's Google SecOps into the AgenticSOC library. Read-only on SecOps: it
// lists rules and reads their deployment state, nothing else. Imported rules
// are linked to the SecOps rule (resource name) and never flagged for
// deployment, so the weekly deployment job does not touch them.

export interface IRuleMeta {
  description: string | null;
  severity: string | null;
  techniques: string[];
  killChain: string[]; // kill chain phase names or identifiers
  classification: string | null;
}

const SEVERITY_RISK: Record<string, number> = { critical: 90, high: 70, medium: 45, low: 20 };

const normalizeText = (text: string): string =>
  text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();

// "Command & Control" = "Command and Control" = "cc"; other spellings of the
// kill chain phase identifiers.
const phaseKey = (value: string): string => value.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const PHASE_ALIAS: Record<string, string> = { rc: 're', dl: 'de', c2: 'cc', ac: 'ao', exf: 'ao', kc01: 're', kc03: 'de', kc04: 'ex', kc05: 'in', kc06: 'cc', kc07: 'ao' };

const normalizeName = (value: string | null | undefined): string => (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Values of the meta section: key = "value".
export const parseRuleMeta = (text: string): IRuleMeta => {
  const section = /\bmeta\s*:([\s\S]*?)\n\s*(events|match|outcome|condition|options)\s*:/.exec(text)?.[1] ?? '';
  const meta: Record<string, string[]> = {};
  for (const match of section.matchAll(/^\s*(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"/gm)) {
    const key = match[1].toLowerCase();
    (meta[key] ??= []).push(match[2].replace(/\\"/g, '"').trim());
  }
  const first = (...keys: string[]): string | null => {
    for (const key of keys) if (meta[key]?.[0]) return meta[key][0];
    return null;
  };
  const techniqueText = ['technique', 'mitre_attack_technique', 'mitre_technique', 'technique_id', 'mitre_attack_technique_id']
    .flatMap((key) => meta[key] ?? [])
    .join(' ');
  const techniques = [...new Set((techniqueText.match(/T\d{4}(?:\.\d{3})?/gi) ?? []).map((code) => code.toUpperCase()))];
  const severityRaw = (first('severity', 'priority') ?? '').toLowerCase();
  const severity =
    severityRaw.startsWith('crit') ? 'critical'
    : severityRaw.startsWith('high') ? 'high'
    : severityRaw.startsWith('med') ? 'medium'
    : severityRaw.startsWith('low') || severityRaw.startsWith('info') ? 'low'
    : null;
  return {
    description: first('description', 'summary'),
    severity,
    techniques,
    killChain: [
      ...(first('cyber_kill_chain_name') ?? '').split(','),
      ...(first('cyber_kill_chain_identifier') ?? '').split(',')
    ]
      .map((value) => value.trim())
      .filter(Boolean),
    classification: first('classification')
  };
};

export interface IImportPreview {
  resourceName: string;
  ruleName: string;
  description: string | null;
  severity: string;
  severityFromMeta: boolean;
  techniques: string[]; // known ATT&CK codes
  unknownTechniques: string[];
  categories: string[]; // use case category names
  classification: string | null;
  existingUseCaseId: string | null; // a use case with the same name: the rule is added to it
  existingUseCaseName: string | null;
}

interface ICustomerWithChronicle {
  id: string;
  name: string;
  chronicle: IChronicle | null;
}

const loadCustomer = async (customerId: string): Promise<ICustomerWithChronicle> => {
  const customer = await prisma.customers.findFirst({
    select: {
      id: true,
      name: true,
      chronicle: { select: { name: true, gCustomerId: true, gcpProjectNumber: true, region: true, serviceAccount: true } }
    },
    where: { id: customerId, deletedAt: null }
  });
  if (!customer) throw new Error('Client not found.');
  return customer as ICustomerWithChronicle;
};

// SecOps rules of the client that are not in AgenticSOC yet, with what each
// would become.
export const previewImport = async (customerId: string) => {
  const customer = await loadCustomer(customerId);
  if (!customer.chronicle?.serviceAccount) {
    throw new Error(`${customer.name} has no Google SecOps (Chronicle) settings with a service account. Add them in Manage > Customer.`);
  }
  const chronicle = { ...customer.chronicle, name: customer.chronicle.name || customer.name };
  const remote = await getChronicleRules(chronicle);
  if (!remote.length) {
    return { customer, chronicle, items: [] as IImportPreview[], remoteCount: 0, linkedCount: 0 };
  }

  const local = await prisma.detailRules.findMany({
    select: { detection: true, detectionDraft: true, chronicleResourceName: true },
    where: { customerId, deletedAt: null }
  });
  const linked = new Set(local.map((rule) => rule.chronicleResourceName).filter(Boolean));
  const texts = new Set(local.flatMap((rule) => [rule.detection, rule.detectionDraft]).filter((t): t is string => !!t).map(normalizeText));

  const [techniques, categories, useCases] = await Promise.all([
    prisma.techniques.findMany({ select: { code: true }, where: { deletedAt: null } }),
    prisma.useCaseCategories.findMany({ select: { id: true, identifier: true, name: true }, where: { deletedAt: null } }),
    prisma.useCases.findMany({ select: { id: true, name: true }, where: { deletedAt: null } })
  ]);
  const knownCodes = new Set(techniques.map((t) => t.code));
  const useCaseByName = new Map(useCases.map((useCase) => [normalizeName(useCase.name), useCase]));

  const items: IImportPreview[] = [];
  let linkedCount = 0;
  for (const rule of remote) {
    if (!rule.name) continue;
    const text = rule.text ?? '';
    if (linked.has(rule.name) || texts.has(normalizeText(text))) {
      linkedCount++;
      continue;
    }
    const meta = parseRuleMeta(text);
    const ruleName = (rule.displayName || /\brule\s+([A-Za-z_]\w*)/.exec(text)?.[1] || rule.name.split('/').pop() || rule.name).slice(0, 150);
    const matched = new Set<string>();
    for (const value of meta.killChain) {
      const key = phaseKey(value);
      const category = categories.find((c) => phaseKey(c.name) === key || phaseKey(c.identifier) === key || PHASE_ALIAS[key] === phaseKey(c.identifier));
      if (category) matched.add(category.name);
    }
    const existing = useCaseByName.get(normalizeName(ruleName));
    items.push({
      resourceName: rule.name,
      ruleName,
      description: meta.description,
      severity: meta.severity ?? 'medium',
      severityFromMeta: !!meta.severity,
      techniques: meta.techniques.filter((code) => knownCodes.has(code)),
      unknownTechniques: meta.techniques.filter((code) => !knownCodes.has(code)),
      categories: [...matched],
      classification: meta.classification,
      existingUseCaseId: existing?.id ?? null,
      existingUseCaseName: existing?.name ?? null
    });
  }
  items.sort((a, b) => a.ruleName.localeCompare(b.ruleName));
  return { customer, chronicle, items, remoteCount: remote.length, linkedCount };
};

// Imports the chosen rules (resource names). Re-reads SecOps so only rules
// that are really there and not yet linked are imported.
export const runImport = async (customerId: string, resourceNames: string[], userId: string) => {
  const { chronicle, items } = await previewImport(customerId);
  const wanted = new Set(resourceNames);
  const chosen = items.filter((item) => wanted.has(item.resourceName));
  if (!chosen.length) return { imported: 0, addedToExisting: 0, failed: [] as string[] };

  const remote = await getChronicleRules(chronicle);
  const textByName = new Map(remote.map((rule) => [rule.name, rule.text ?? '']));
  const [tool, techniques, categories] = await Promise.all([
    prisma.tools.findFirst({ select: { id: true }, where: { code: 'GSO', deletedAt: null } }),
    prisma.techniques.findMany({ select: { id: true, code: true }, where: { deletedAt: null } }),
    prisma.useCaseCategories.findMany({ select: { id: true, name: true }, where: { deletedAt: null } })
  ]);
  if (!tool) throw new Error('The Google SecOps tool (code GSO) is missing in Manage > Tool.');
  const techniqueId = new Map(techniques.map((t) => [t.code, t.id]));

  // Live / alerting state, a few rules at a time.
  const status = new Map<string, { liveStatus?: boolean; alerting?: boolean; archive?: boolean } | undefined>();
  for (let i = 0; i < chosen.length; i += 8) {
    await Promise.all(
      chosen.slice(i, i + 8).map(async (item) => {
        const result = await getChronicleRuleStatus(chronicle, item.resourceName);
        status.set(item.resourceName, result.isSuccess ? result.data : undefined);
      })
    );
  }

  let imported = 0;
  let addedToExisting = 0;
  const failed: string[] = [];
  for (const item of chosen) {
    const text = textByName.get(item.resourceName);
    if (!text) {
      failed.push(`${item.ruleName}: no longer in SecOps`);
      continue;
    }
    const state = status.get(item.resourceName);
    try {
      await prisma.$transaction(async (tx) => {
        let useCaseId = item.existingUseCaseId;
        let ruleId: string | null = null;
        if (useCaseId) {
          const rule = await tx.rules.findFirst({ select: { id: true }, where: { useCaseId, toolId: tool.id, deletedAt: null } });
          ruleId = rule?.id ?? null;
        } else {
          const categoryIds = categories.filter((c) => item.categories.includes(c.name)).map((c) => c.id);
          const created = await tx.useCases.create({
            data: {
              name: item.ruleName,
              description: item.description ?? `Imported from Google SecOps (${item.ruleName}).`,
              classification: item.classification?.slice(0, 100) ?? null,
              severity: item.severity,
              riskScore: SEVERITY_RISK[item.severity] ?? 45,
              useCaseCategories: categoryIds.length ? { connect: categoryIds.map((id) => ({ id })) } : undefined,
              techniques: { connect: item.techniques.map((code) => ({ id: techniqueId.get(code)! })).filter((t) => t.id) },
              createdBy: { connect: { id: userId } },
              lastUpdatedBy: { connect: { id: userId } }
            },
            select: { id: true }
          });
          useCaseId = created.id;
        }
        if (!ruleId) {
          const rule = await tx.rules.create({
            data: { detection: text, useCaseId: useCaseId!, toolId: tool.id, createdById: userId, lastUpdatedById: userId },
            select: { id: true }
          });
          ruleId = rule.id;
        }
        await tx.detailRules.create({
          data: {
            detection: text,
            detectionDraft: null,
            isPendingDeployment: false,
            jiraTicketKey: null,
            chronicleResourceName: item.resourceName,
            chronicleLiveStatus: state?.liveStatus ?? null,
            chronicleAlerting: state?.alerting ?? null,
            chronicleArchive: state?.archive ?? false,
            ruleId,
            customerId,
            createdById: userId,
            lastUpdatedById: userId
          }
        });
      });
      if (item.existingUseCaseId) addedToExisting++;
      else imported++;
    } catch (error) {
      failed.push(`${item.ruleName}: ${error instanceof Error ? error.message.slice(0, 200) : 'failed'}`);
    }
  }
  return { imported, addedToExisting, failed };
};
