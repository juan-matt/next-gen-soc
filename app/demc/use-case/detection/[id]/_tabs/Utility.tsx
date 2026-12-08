'use client';

import CustomTextField from '@/components/custom/CustomTextField';
import {
  ITactic,
  ITechnique,
  IUseCase,
  IUseCaseCategory
} from '@/interfaces/core';
import { Box } from '@mui/material';
import { ReactElement, useMemo } from 'react';

import 'prismjs/components/prism-verilog';
import 'prismjs/themes/prism.css';

interface UseCaseDetectionDetailUtilityTabProps {
  useCase: IUseCase;
  uniqueTactics: ITactic[];
}

const escapeYaraL = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');

export const UseCaseDetectionDetailUtilityTab = (
  props: UseCaseDetectionDetailUtilityTabProps
): ReactElement => {
  const detectionYARAL = useMemo((): string => {
    if (!props.useCase) return '';
    return `rule ${props.useCase.name!.replace(/[^a-zA-Z0-9_]/g, '_')} {
  
  meta:
    author = "AgenticSOC"
    description = "${escapeYaraL(props.useCase.description ?? '')}"
    severity = "${(props.useCase.severity ?? '').toUpperCase()}"
    classification = "${escapeYaraL(props.useCase.classification ?? '')}"
    cyber_kill_chain_identifier = "${escapeYaraL((props.useCase.useCaseCategories ?? []).map((useCaseCategory: IUseCaseCategory): string => useCaseCategory.identifier!).join(', '))}"
    cyber_kill_chain_name = "${escapeYaraL((props.useCase.useCaseCategories ?? []).map((useCaseCategory: IUseCaseCategory): string => useCaseCategory.name!).join(', '))}"
    tactic_code = "${escapeYaraL(props.uniqueTactics.map((tactic: ITactic): string => tactic.code!).join(', '))}"
    tactic_name = "${escapeYaraL(props.uniqueTactics.map((tactic: ITactic): string => tactic.name!).join(', '))}"
    technique_code = "${escapeYaraL((props.useCase.techniques ?? []).map((technique: ITechnique): string => technique.code!).join(', '))}" 
    technique_name = "${escapeYaraL((props.useCase.techniques ?? []).map((technique: ITechnique): string => technique.name!).join(', '))}" 

  events:
    

  match:
    
  
  outcome:
    $risk_score = ${props.useCase.riskScore!}

    $total_event = count_distinct($e.metadata.id)
  
  condition:
    
}`;
  }, [props.useCase, props.uniqueTactics]);

  return (
    <Box className="mt-4 space-y-2">
      <CustomTextField
        multiline
        label="Auto Generate YARA-L"
        value={detectionYARAL}
      />
    </Box>
  );
};
