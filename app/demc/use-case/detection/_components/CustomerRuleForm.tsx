'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTextField from '@/components/custom/CustomTextField';
import SyntaxErrorDialog, {
  formatDiagnostics
} from '@/demc/use-case/detection/_components/SyntaxErrorDialog';
import TestRuleDialog from '@/demc/use-case/detection/_components/TestRuleDialog';
import useCustomer from '@/hooks/useCustomer';
import useTool from '@/hooks/useTool';
import {
  ICustomer,
  IDetailRule,
  IRule,
  IRuleBacktest,
  IRuleTestDetection,
  ITool
} from '@/interfaces/core';
import { Science as TestIcon } from '@mui/icons-material';
import { Box, MenuItem } from '@mui/material';
import { ReactElement, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';

interface CustomerRuleFormProps {
  rules?: IRule[];
  useCaseId?: string;
  chronicleResourceName?: string;
  initialRuleId?: string;
  initialCustomerId?: string;
  initialDetection?: string;
  isLoading?: boolean;
  handleVerifyDetailRule?: (detailRule: IDetailRule) => Promise<{
    isValid: boolean;
    diagnostics: Record<string, any>[];
    message: string;
  }>;
  handleTestDetailRule?: (
    customerId: string,
    detection: string,
    startTime: Date,
    endTime: Date
  ) => Promise<{
    isSuccess: boolean;
    message: string;
    detections: IRuleTestDetection[];
    endTime?: string;
  }>;
  handleAddDetailRule: (detailRule: IDetailRule) => Promise<boolean>;
  handleValidateJiraTicket?: (
    jiraTicketKey: string,
    customerCode: string
  ) => Promise<'match' | 'mismatch' | 'not_found' | 'bypass'>;
  handleJiraBacktestDetailRule?: (
    jiraTicketKey: string,
    customerCode: string,
    backtest: IRuleBacktest
  ) => Promise<boolean>;
}

export default function CustomerRuleForm(
  props: CustomerRuleFormProps
): ReactElement {
  const showToolsSelector = (props.rules?.length ?? 0) > 0;

  const {
    tools,
    isLoading: isLoadingTools,
    isValidating: isValidatingTools
  } = useTool({ isFetch: true });
  const [selectedToolId, setSelectedToolId] = useState<string>('');
  const availableTools = useMemo((): ITool[] => {
    if (!tools) return [];
    if (!showToolsSelector) return tools;
    const ruleToolIds = props.rules!.map(
      (rule: IRule): string | null | undefined => rule.tool!.id
    );
    return tools.filter((tool: ITool): boolean =>
      ruleToolIds.includes(tool.id)
    );
  }, [tools, props.rules, showToolsSelector]);
  useEffect((): void => {
    if (!props.initialRuleId || selectedToolId || !props.rules?.length) {
      return;
    }
    const rule = props.rules.find(
      (rule: IRule): boolean => rule.id === props.initialRuleId
    );
    if (rule?.tool?.id) setSelectedToolId(rule.tool.id);
  }, [props.initialRuleId, props.rules, selectedToolId]);

  const {
    customers,
    isLoading: isLoadingCustomers,
    isValidating: isValidatingCustomers
  } = useCustomer({ isFetch: true });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerRule, setCustomerRule] = useState<string>('');
  const availableCustomers = useMemo((): ICustomer[] => {
    if (!customers) return [];
    const selectableCustomers = customers.filter(
      (customer: ICustomer): boolean => !customer.isDataRBAC
    );
    if (!showToolsSelector) return selectableCustomers;
    const selectedRule = props.rules!.find(
      (rule: IRule): boolean => rule.tool!.id === selectedToolId
    );
    if (!selectedRule) return [];
    const usedCustomerIds = selectedRule.detailRules!.map(
      (detailRule: IDetailRule): string | null | undefined =>
        detailRule.customer!.id
    );
    return selectableCustomers.filter(
      (customer: ICustomer): boolean => !usedCustomerIds.includes(customer.id)
    );
  }, [customers, props.rules, selectedToolId, showToolsSelector]);
  useEffect((): void => {
    if (!showToolsSelector || !selectedToolId) {
      return;
    }
    const selectedRule = props.rules?.find(
      (rule: IRule): boolean => rule.tool!.id === selectedToolId
    );
    if (selectedRule?.detection) setCustomerRule(selectedRule.detection);
  }, [props.rules, selectedToolId, showToolsSelector]);
  useEffect((): void => {
    if (
      !props.initialCustomerId ||
      selectedCustomerId ||
      availableCustomers.length === 0
    ) {
      return;
    }
    if (
      availableCustomers.some(
        (customer: ICustomer): boolean =>
          customer.id === props.initialCustomerId
      )
    ) {
      setSelectedCustomerId(props.initialCustomerId);
    }
  }, [props.initialCustomerId, availableCustomers, selectedCustomerId]);
  useEffect((): void => {
    if (!props.initialDetection || customerRule) {
      return;
    }
    setCustomerRule(props.initialDetection);
  }, [props.initialDetection, customerRule]);
  const selectedCustomer = useMemo(
    (): ICustomer | undefined =>
      customers?.find(
        (customer: ICustomer): boolean => customer.id === selectedCustomerId
      ),
    [customers, selectedCustomerId]
  );

  const [jiraTicketKey, setJiraTicketKey] = useState<string>('');
  const [isShowTestRuleDialog, setIsShowTestRuleDialog] =
    useState<boolean>(false);
  const [ruleBacktest, setRuleBacktest] = useState<IRuleBacktest | null>(null);
  const [isShowSyntaxErrorDialog, setIsShowSyntaxErrorDialog] =
    useState<boolean>(false);
  const [syntaxDiagnostics, setSyntaxDiagnostics] = useState<
    Record<string, any>[]
  >([]);

  const handleAdd = async (): Promise<void> => {
    const detailRule: IDetailRule = {
      detection: customerRule.trim(),
      jiraTicketKey: jiraTicketKey.trim(),
      customerId: selectedCustomerId,
      ...(props.useCaseId ? { useCaseId: props.useCaseId } : {}),
      ...(selectedToolId ? { toolId: selectedToolId } : {}),
      ...(props.chronicleResourceName
        ? { chronicleResourceName: props.chronicleResourceName }
        : {})
    };

    if (props.handleVerifyDetailRule) {
      const { isValid, diagnostics, message } =
        await props.handleVerifyDetailRule(detailRule);
      if (!isValid) {
        setSyntaxDiagnostics(formatDiagnostics(diagnostics, message));
        setIsShowSyntaxErrorDialog(true);
        return;
      }
    }

    const ticketKey = detailRule.jiraTicketKey ?? '';
    const customerCode = selectedCustomer?.code ?? '';
    const validation = props.handleValidateJiraTicket
      ? await props.handleValidateJiraTicket(ticketKey, customerCode)
      : 'match';
    if (validation === 'mismatch') {
      toast.error(
        `Save cancelled — Jira ticket "${ticketKey}" belongs to a different customer. Please start over.`
      );
      return;
    }

    const success = await props.handleAddDetailRule(detailRule);
    if (success) {
      if (validation === 'not_found') {
        toast.warning(
          `Rule saved, but no Jira ticket was found for "${ticketKey}" — the ticket was not updated.`
        );
      } else if (validation === 'bypass') {
        // Bypass passphrase — no real Jira ticket to backtest against.
      } else if (
        props.handleJiraBacktestDetailRule &&
        ruleBacktest &&
        detailRule.jiraTicketKey &&
        ruleBacktest.detection.trim() === detailRule.detection
      ) {
        await props.handleJiraBacktestDetailRule(
          detailRule.jiraTicketKey,
          customerCode,
          ruleBacktest
        );
      }
      setRuleBacktest(null);
      setJiraTicketKey('');
      if (!showToolsSelector) setCustomerRule('');
    }
  };

  const handleCloseSyntaxErrorDialog = (): void => {
    setIsShowSyntaxErrorDialog(false);
    setSyntaxDiagnostics([]);
  };

  const isFieldReadOnly =
    showToolsSelector && !!selectedToolId && availableCustomers.length === 0;

  return (
    <>
      <Box
        className="rounded-md border-2"
        sx={{ borderColor: 'secondary.main' }}
      >
        <Box
          className="flex h-full w-full cursor-pointer justify-between px-4 py-2 font-semibold text-white"
          sx={{ backgroundColor: 'secondary.main' }}
        >
          Add Customer Rule
        </Box>
        <Box className="space-y-4 p-4">
          <Box>
            <CustomSelect
              label="Tools"
              name="tools"
              value={selectedToolId}
              isLoading={isLoadingTools}
              handleAction={(event): void =>
                setSelectedToolId(event.target.value)
              }
              items={[
                availableTools.map((tool: ITool): ReactElement => (
                  <MenuItem key={tool.id} value={tool.id!}>
                    {tool.name}
                  </MenuItem>
                ))
              ]}
            />
          </Box>
          <Box>
            <CustomSelect
              label="Customers"
              name="customers"
              value={selectedCustomerId}
              isLoading={
                isLoadingCustomers ||
                props.isLoading ||
                (showToolsSelector &&
                  (!selectedToolId || availableCustomers.length === 0))
              }
              handleAction={(event): void =>
                setSelectedCustomerId(event.target.value)
              }
              items={[
                availableCustomers.map((customer: ICustomer): ReactElement => (
                  <MenuItem key={customer.id} value={customer.id!}>
                    {customer.name}
                  </MenuItem>
                ))
              ]}
            />
          </Box>
          <Box>
            <CustomTextField
              multiline
              label="Customer Rule"
              name="customer_rule"
              value={customerRule}
              isReadOnly={isFieldReadOnly}
              handleChange={(event): void =>
                setCustomerRule(event.target.value)
              }
            />
          </Box>
          <Box>
            <CustomTextField
              label="Jira Ticket Key"
              name="jira_ticket_key"
              value={jiraTicketKey}
              isReadOnly={isFieldReadOnly}
              handleChange={(event): void =>
                setJiraTicketKey(event.target.value)
              }
            />
          </Box>
          <Box>
            {props.handleTestDetailRule && (
              <CustomButton
                label="Test Rule"
                color="secondary"
                variant="outlined"
                startIcon={<TestIcon />}
                isLoading={props.isLoading}
                isDisable={
                  isLoadingCustomers ||
                  isValidatingCustomers ||
                  isLoadingTools ||
                  isValidatingTools ||
                  !selectedToolId ||
                  !selectedCustomerId ||
                  !customerRule.trim() ||
                  !jiraTicketKey.trim()
                }
                handleAction={(): void => setIsShowTestRuleDialog(true)}
              />
            )}
          </Box>
          <Box>
            <CustomButton
              label="Add Customer Rule Draft"
              isLoading={props.isLoading}
              isDisable={
                isLoadingCustomers ||
                isValidatingCustomers ||
                isLoadingTools ||
                isValidatingTools ||
                !selectedToolId ||
                !selectedCustomerId ||
                !customerRule.trim()
              }
              handleAction={handleAdd}
            />
          </Box>
        </Box>
      </Box>
      {props.handleTestDetailRule && isShowTestRuleDialog && (
        <TestRuleDialog
          isOpenDialog={isShowTestRuleDialog}
          subtitle={selectedCustomer?.name ?? ''}
          customerId={selectedCustomerId}
          detection={customerRule}
          isLoading={props.isLoading ?? false}
          handleClose={(): void => setIsShowTestRuleDialog(false)}
          handleTestDetailRule={props.handleTestDetailRule}
          handleBacktestResult={setRuleBacktest}
        />
      )}
      <SyntaxErrorDialog
        open={isShowSyntaxErrorDialog}
        diagnostics={syntaxDiagnostics}
        onClose={handleCloseSyntaxErrorDialog}
      />
    </>
  );
}
