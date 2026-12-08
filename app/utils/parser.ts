import { IParsedYaraL } from '@/interfaces/core';

export const parseYaraL = (ruleText: string): IParsedYaraL => {
  const result: IParsedYaraL = {};
  if (!ruleText) {
    return result;
  }

  const nameMatch = ruleText.match(/^\s*rule\s+([A-Za-z0-9_]+)\s*\{/m);
  if (nameMatch) {
    result.name = nameMatch[1];
  }

  const metaMatch = ruleText.match(
    /meta\s*:\s*([\s\S]*?)(?:\n\s*(?:events|match|outcome|condition)\s*:|$)/
  );
  if (metaMatch) {
    const metaBody = metaMatch[1];

    const fieldRegex = /(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"/g;
    const fields: Record<string, string> = {};
    let match: RegExpExecArray | null;
    while ((match = fieldRegex.exec(metaBody)) !== null) {
      fields[match[1]] = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }

    if (fields.description) {
      result.description = fields.description;
    }
    if (fields.classification) {
      result.classification = fields.classification;
    }
    if (fields.severity) {
      result.severity = fields.severity.toLowerCase();
    }
    if (fields.cyber_kill_chain_identifier) {
      result.cyberKillChainIdentifiers = fields.cyber_kill_chain_identifier
        .split(',')
        .map((value: string): string => value.trim())
        .filter((value: string): boolean => value.length > 0);
    }
    if (fields.technique_code) {
      result.techniqueCodes = fields.technique_code
        .split(',')
        .map((value: string): string => value.trim())
        .filter((value: string): boolean => value.length > 0);
    }
  }

  const riskMatch = ruleText.match(/\$risk_score\s*=\s*(\d+)/);
  if (riskMatch) {
    const riskScore = parseInt(riskMatch[1], 10);
    if (!isNaN(riskScore) && riskScore >= 1 && riskScore <= 100) {
      result.riskScore = riskScore;
    }
  }

  return result;
};
