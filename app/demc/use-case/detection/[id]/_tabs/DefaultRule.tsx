'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTextField from '@/components/custom/CustomTextField';
import useSession from '@/contexts/ContextSession';
import useTool from '@/hooks/useTool';
import { IRule, ITool, IUseCase } from '@/interfaces/core';
import {
  Archive as ArchiveIcon,
  Restore as ResetIcon,
  Save as SaveIcon
} from '@mui/icons-material';
import { Box, MenuItem } from '@mui/material';
import { highlight, languages } from 'prismjs';
import { ReactElement, ReactNode, useEffect, useMemo, useState } from 'react';
import Editor from 'react-simple-code-editor';

import 'prismjs/components/prism-verilog';
import 'prismjs/themes/prism.css';

interface UseCaseDetectionDetailDefaultRuleTabProps {
  useCase: IUseCase;
  isLoading: boolean;
  initialRule?: string;
  renderDiff?: (oldText: string, newText: string) => ReactNode;
  handleAddRule: (rule: IRule) => Promise<boolean>;
  handleUpdateRule: (id: string, rule: IRule) => Promise<boolean>;
  handleToggleArchiveRule: (id: string) => Promise<boolean>;
}

export const UseCaseDetectionDetailDefaultRuleTab = (
  props: UseCaseDetectionDetailDefaultRuleTabProps
): ReactElement => {
  const { hasPermission } = useSession();
  const canManage = hasPermission('detection.manage');

  const {
    tools,
    isLoading: isLoadingTools,
    isValidating: isValidatingTools
  } = useTool({ isFetch: true });
  const [allRules, setAllRules] = useState<IRule[]>([]);
  const [selectedToolId, setSelectedToolId] = useState<string>('');
  const [defaultRule, setDefaultRule] = useState<string>('');
  const [showDiffIndex, setShowDiffIndex] = useState<number | null>(null);
  useEffect((): void => {
    if (props.initialRule && !defaultRule) {
      setDefaultRule(props.initialRule);
    }
  }, [props.initialRule, defaultRule]);
  useEffect((): void => {
    const clonedRules = props.useCase.rules!.map((rule: IRule) => ({
      ...rule
    }));
    setAllRules(clonedRules);
  }, [props.useCase]);

  const availableTools = useMemo((): ITool[] => {
    if (!tools) return [];
    const usedToolIds = props.useCase.rules!.map(
      (rule: IRule): string | null | undefined => rule.tool!.id
    );
    return tools.filter(
      (tool: ITool): boolean => !usedToolIds.includes(tool.id)
    );
  }, [tools, props.useCase.rules]);

  const handleChangeDefaultRule = (index: number, newValue: string): void => {
    const updatedRules = allRules.map((rule: IRule, i: number): IRule =>
      i === index ? { ...rule, detection: newValue } : rule
    );
    setAllRules(updatedRules);
    setShowDiffIndex(null);
  };

  const handleAddDefaultRule = async (): Promise<void> => {
    const rule: IRule = {
      detection: defaultRule.trim(),
      useCaseId: props.useCase.id,
      toolId: selectedToolId
    };
    await props.handleAddRule(rule);
  };
  const handleUpdateDefaultRule = async (index: number): Promise<void> => {
    const id = allRules[index].id;
    const rule = {
      detection: allRules[index].detection
    };
    await props.handleUpdateRule(id!, rule);
  };

  return (
    <Box className="mt-4 space-y-2">
      {canManage && availableTools.length > 0 && (
        <Box
          className="rounded-md border-2"
          sx={{ borderColor: 'secondary.main' }}
        >
          <Box
            className="flex h-full w-full cursor-pointer justify-between px-4 py-2 font-semibold text-white"
            sx={{ backgroundColor: 'secondary.main' }}
          >
            Add Default Rule
          </Box>
          <Box className="space-y-4 p-4">
            <Box>
              <CustomSelect
                label="Tools"
                name="tools"
                value={selectedToolId}
                isLoading={isLoadingTools || props.isLoading}
                handleAction={(event): void =>
                  setSelectedToolId(event.target.value)
                }
                items={[
                  availableTools.map((tool: ITool) => (
                    <MenuItem key={tool.id} value={tool.id!}>
                      {tool.name}
                    </MenuItem>
                  ))
                ]}
              />
            </Box>
            <Box>
              <CustomTextField
                multiline
                label="Default Rule"
                name="default_rule"
                value={defaultRule}
                handleChange={(event): void =>
                  setDefaultRule(event.target.value)
                }
              />
            </Box>
            <CustomButton
              label="Add Default Rule"
              isLoading={props.isLoading}
              isDisable={
                isLoadingTools ||
                isValidatingTools ||
                !selectedToolId ||
                !defaultRule.trim()
              }
              handleAction={handleAddDefaultRule}
            />
          </Box>
        </Box>
      )}
      {allRules && allRules.length > 0 && (
        <Box className="mt-4 space-y-2">
          <Box
            className="font-semibold underline"
            sx={{ color: 'text.primary' }}
          >
            Available Default Rule
          </Box>
          {allRules.map((rule: IRule, index: number): ReactElement => (
            <Box key={rule.id} className="mt-4">
              <Box className="mb-2 flex h-10 items-start justify-between">
                <Box className="font-semibold" sx={{ color: 'text.primary' }}>
                  {rule.tool!.name}
                  {props.renderDiff &&
                    rule.detection !==
                      props.useCase.rules![index].detection && (
                      <Box
                        onClick={(): void =>
                          setShowDiffIndex(
                            showDiffIndex === index ? null : index
                          )
                        }
                        className="cursor-pointer text-sm text-blue-600 underline"
                      >
                        {showDiffIndex === index ? 'Hide Diff' : 'Show Diff'}
                      </Box>
                    )}
                </Box>
                {canManage && (
                  <Box className="flex space-x-2">
                    {rule.deletedAt === null && (
                      <Box>
                        <CustomButton
                          label="Reset"
                          fullWidth={false}
                          isDisable={
                            rule.detection ===
                            props.useCase.rules![index].detection
                          }
                          startIcon={<ResetIcon />}
                          handleAction={(): void =>
                            handleChangeDefaultRule(
                              index,
                              props.useCase.rules![index].detection!
                            )
                          }
                        />
                      </Box>
                    )}
                    {rule.deletedAt === null && (
                      <Box>
                        <CustomButton
                          label="Save"
                          fullWidth={false}
                          isDisable={
                            rule.detection ===
                            props.useCase.rules![index].detection
                          }
                          startIcon={<SaveIcon />}
                          handleAction={(): Promise<void> =>
                            handleUpdateDefaultRule(index)
                          }
                        />
                      </Box>
                    )}
                    <Box>
                      <CustomButton
                        label={
                          rule.deletedAt === null ? 'Archive' : 'Unarchive'
                        }
                        fullWidth={false}
                        startIcon={<ArchiveIcon />}
                        handleAction={(): void =>
                          void props.handleToggleArchiveRule(
                            allRules[index].id!
                          )
                        }
                      />
                    </Box>
                  </Box>
                )}
              </Box>
              {showDiffIndex === index && props.renderDiff && (
                <Box
                  className="mt-2 mb-2 rounded-md border border-dashed p-2 text-sm"
                  sx={{ borderColor: 'primary.main' }}
                >
                  {props.renderDiff(
                    props.useCase.rules![index].detection!,
                    rule.detection!
                  )}
                </Box>
              )}
              {rule.deletedAt === null && (
                <Box
                  className="rounded-md border"
                  sx={{ borderColor: 'primary.main' }}
                >
                  <Editor
                    ignoreTabKey
                    value={rule.detection!}
                    highlight={(code: string): string =>
                      highlight(code, languages.verilog, 'verilog')
                    }
                    onValueChange={(code: string): void =>
                      handleChangeDefaultRule(index, code)
                    }
                    textareaClassName="outline-none"
                    padding={10}
                  />
                </Box>
              )}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
};
