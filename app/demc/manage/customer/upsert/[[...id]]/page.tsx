'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTextField from '@/components/custom/CustomTextField';
import useCustomer from '@/hooks/useCustomer';
import { ICustomer } from '@/interfaces/core';
import { NavigateNext as NavigateNextIcon } from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Divider,
  MenuItem,
  SelectChangeEvent,
  Typography
} from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ChangeEvent, ReactElement, useEffect, useState } from 'react';

const DEFAULT_FORM: ICustomer = {
  id: '',
  code: '',
  name: '',
  emails: '',
  jiraProject: '',
  jiraPlatformIssueId: null,
  jiraOrganizationId: null,
  jiraSecurityIncidentId: null,
  chronicle: {
    name: '',
    gCustomerId: '',
    gcpProjectNumber: '',
    region: '',
    serviceAccount: ''
  }
};

export default function ManageCustomerUpsertPage(): ReactElement {
  const router = useRouter();
  const params = useParams<{ id: string[] }>();

  const {
    customers = [],
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate
  } = useCustomer({
    id: (params?.id && params?.id[0]) ?? '',
    isFetch: !!params?.id
  });

  const [form, setForm] = useState<ICustomer>(DEFAULT_FORM);

  useEffect((): void => {
    if (customers === null) {
      router.push('/demc/manage/customer');
    }
    if (customers && customers.length === 1) {
      const customer = customers[0];
      setForm({
        id: customer.id,
        code: customer.code,
        name: customer.name,
        emails: customer.emails,
        jiraProject: customer.jiraProject,
        jiraOrganizationId: customer.jiraOrganizationId,
        jiraPlatformIssueId: customer.jiraPlatformIssueId,
        jiraSecurityIncidentId: customer.jiraSecurityIncidentId,
        chronicle: customer.chronicle
          ? {
              name: customer.chronicle.name ?? '',
              gCustomerId: customer.chronicle.gCustomerId ?? '',
              gcpProjectNumber: customer.chronicle.gcpProjectNumber ?? '',
              region: customer.chronicle.region ?? '',
              serviceAccount: ''
            }
          : DEFAULT_FORM.chronicle
      });
    }
  }, [router, params, customers]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const { name, value, type } = event.target;
    setForm({
      ...form,
      [name]: type === 'number' ? (value === '' ? null : Number(value)) : value
    });
  };
  const handleChronicleChange = (
    event: ChangeEvent<HTMLInputElement>
  ): void => {
    setForm({
      ...form,
      chronicle: { ...form.chronicle, [event.target.name]: event.target.value }
    });
  };
  const handleChronicleChangeRegion = (event: SelectChangeEvent): void => {
    setForm({
      ...form,
      chronicle: { ...form.chronicle, region: event.target.value }
    });
  };

  const handleAddCustomer = async (): Promise<void> => {
    const customer = {
      code: form.code!.toUpperCase(),
      name: form.name,
      emails: form.emails,
      jiraProject: form.jiraProject,
      jiraOrganizationId: form.jiraOrganizationId,
      jiraPlatformIssueId: form.jiraPlatformIssueId,
      jiraSecurityIncidentId: form.jiraSecurityIncidentId,
      ...((form.chronicle?.name ?? '').length > 0 && {
        chronicle: form.chronicle
      })
    };
    const isSuccess = await handleAdd(customer);
    if (isSuccess) router.push('/demc/manage/customer');
  };

  const handleUpdateCustomer = async (): Promise<void> => {
    const customer = {
      code: form.code!.toUpperCase(),
      name: form.name,
      emails: form.emails,
      jiraProject: form.jiraProject,
      jiraOrganizationId: form.jiraOrganizationId,
      jiraPlatformIssueId: form.jiraPlatformIssueId,
      jiraSecurityIncidentId: form.jiraSecurityIncidentId,
      ...((form.chronicle?.name ?? '').length > 0 && {
        chronicle: form.chronicle
      })
    };
    const isSuccess = await handleUpdate(form.id!, customer);
    if (isSuccess) router.push('/demc/manage/customer');
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Manage</T></Box>
        <Box
          className="cursor-pointer text-sm hover:underline"
          onClick={(): void => router.push('/demc/manage/customer')}
        >
          Customer
        </Box>
        <Box className="text-sm font-bold">
          {params?.id ? 'Update' : 'Add'} Customer
        </Box>
      </Breadcrumbs>
      <Box className="mt-4 flex flex-col space-y-4">
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-1/4">
            <CustomTextField
              label="Customer Code"
              name="code"
              value={form.code!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-3/4">
            <CustomTextField
              label="Customer Name"
              name="name"
              value={form.name!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
        </Box>
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <CustomTextField
            label="Customer Emails (comma-separated)"
            name="emails"
            value={form.emails ?? ''}
            isReadOnly={isLoading || isValidating}
            handleChange={handleChange}
          />
        </Box>
        <Divider>
          <Typography className="text-sm text-gray-500 select-none">
            JIRA Configuration
          </Typography>
        </Divider>
        <Box className="mt-4 flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-1/4">
            <CustomTextField
              label="Project"
              name="jiraProject"
              value={form.jiraProject ?? ''}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-1/4">
            <CustomTextField
              label="Organization ID"
              name="jiraOrganizationId"
              value={String(form.jiraOrganizationId ?? '')}
              type="number"
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-1/4">
            <CustomTextField
              label="Platform Issue ID"
              name="jiraPlatformIssueId"
              value={String(form.jiraPlatformIssueId ?? '')}
              type="number"
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-1/4">
            <CustomTextField
              label="Security Incident ID"
              name="jiraSecurityIncidentId"
              value={String(form.jiraSecurityIncidentId ?? '')}
              type="number"
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
        </Box>
        <Divider>
          <Typography className="text-sm text-gray-500 select-none">
            Chronicle Configuration
          </Typography>
        </Divider>
        <Box className="mt-4 flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-3/4">
            <CustomTextField
              label="FE Path"
              name="name"
              value={form.chronicle?.name ?? ''}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChronicleChange}
            />
          </Box>
          <Box className="sm:w-1/4">
            <CustomSelect
              label="Region"
              name="region"
              value={form.chronicle?.region ?? ''}
              isLoading={isLoading}
              handleAction={handleChronicleChangeRegion}
              items={['asia-southeast1', 'asia-southeast2'].map(
                (region: string) => (
                  <MenuItem key={region} value={region}>
                    {region}
                  </MenuItem>
                )
              )}
            />
          </Box>
        </Box>
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-1/2">
            <CustomTextField
              label="Customer ID"
              name="gCustomerId"
              value={form.chronicle?.gCustomerId ?? ''}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChronicleChange}
            />
          </Box>
          <Box className="sm:w-1/2">
            <CustomTextField
              label="GCP Project Number"
              name="gcpProjectNumber"
              value={form.chronicle?.gcpProjectNumber ?? ''}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChronicleChange}
            />
          </Box>
        </Box>
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <CustomTextField
            label="Service Account JSON"
            name="serviceAccount"
            value={form.chronicle?.serviceAccount ?? ''}
            isReadOnly={isLoading || isValidating}
            handleChange={handleChronicleChange}
          />
        </Box>
        <CustomButton
          label={`${params?.id ? 'Update' : 'Add'} Customer`}
          isLoading={isAction}
          isDisable={isLoading || isValidating}
          handleAction={params?.id ? handleUpdateCustomer : handleAddCustomer}
        />
      </Box>
    </Box>
  );
}
