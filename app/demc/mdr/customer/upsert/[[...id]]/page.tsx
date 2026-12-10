'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTextField from '@/components/custom/CustomTextField';
import useMDRCustomer from '@/hooks/useMDRCustomer';
import { useTiData } from '@/hooks/useThreatIntel';
import { ICustomer, ICustomerSite } from '@/interfaces/mdr';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  NavigateNext as NavigateNextIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  IconButton,
  MenuItem,
  SelectChangeEvent
} from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import { ChangeEvent, ReactElement, useEffect, useState } from 'react';

export default function MDRCustomerUpsertPage(): ReactElement {
  const router = useRouter();
  // SentinelOne consoles of Admin > Integrations > EDR / MDR (one per region code).
  const { data: links } = useTiData<{ consoles: { region: string; name: string; fromEnv: boolean }[] }>(
    '/api/mdr/customer/regions'
  );
  const consoles = links?.consoles ?? [];
  const params = useParams<{ id: string[] }>();

  const {
    customers = [],
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate
  } = useMDRCustomer({
    id: (params?.id && params.id[0]) ?? '',
    isFetch: !!params?.id
  });

  const [form, setForm] = useState<ICustomer>(() => ({
    id: '',
    code: '',
    name: '',
    region: '',
    accountId: '',
    customerSites: [{ id: crypto.randomUUID(), code: '', name: '', siteId: '' }]
  }));

  useEffect((): void => {
    if (customers === null) {
      router.push('/demc/mdr/customer');
    }
    if (customers && customers.length === 1) {
      const customer = customers[0];
      setForm({
        id: customer.id,
        code: customer.code,
        name: customer.name,
        region: customer.region,
        accountId: customer.accountId,
        customerSites:
          customer.customerSites && customer.customerSites.length > 0
            ? customer.customerSites.map((customerSite: ICustomerSite) => ({
                id: customerSite.id,
                code: customerSite.code,
                name: customerSite.name,
                siteId: customerSite.siteId
              }))
            : [{ id: crypto.randomUUID(), code: '', name: '', siteId: '' }]
      });
    }
  }, [router, params, customers]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };
  const handleChangeRegion = (event: SelectChangeEvent): void => {
    setForm({ ...form, region: event.target.value });
  };
  const handleChangeSite = (
    index: number,
    field: keyof ICustomerSite,
    value: string
  ): void => {
    setForm({
      ...form,
      customerSites: (form.customerSites ?? []).map(
        (customerSite: ICustomerSite, indexLoop: number): ICustomerSite =>
          indexLoop === index
            ? { ...customerSite, [field]: value }
            : customerSite
      )
    });
  };

  const handleAddSite = (): void => {
    setForm({
      ...form,
      customerSites: [
        ...(form.customerSites ?? []),
        { id: crypto.randomUUID(), code: '', name: '', siteId: '' }
      ]
    });
  };
  const handleRemoveSite = (index: number): void => {
    setForm({
      ...form,
      customerSites:
        (form.customerSites ?? []).length > 1
          ? (form.customerSites ?? []).filter(
              (_: ICustomerSite, indexLoop: number): boolean =>
                indexLoop !== index
            )
          : [{ id: crypto.randomUUID(), code: '', name: '', siteId: '' }]
    });
  };

  const handleAddCustomer = async (): Promise<void> => {
    const customer: ICustomer = {
      code: form.code!.toUpperCase(),
      name: form.name,
      region: form.region,
      accountId: form.accountId,
      customerSites: form.customerSites
    };
    const isSuccess = await handleAdd(customer);
    if (isSuccess) router.push('/demc/mdr/customer');
  };

  const handleUpdateCustomer = async (): Promise<void> => {
    const customer: ICustomer = {
      code: form.code!.toUpperCase(),
      name: form.name,
      region: form.region,
      accountId: form.accountId,
      customerSites: form.customerSites
    };
    const isSuccess = await handleUpdate(form.id!, customer);
    if (isSuccess) router.push('/demc/mdr/customer');
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>MDR</T></Box>
        <Box
          className="cursor-pointer text-sm hover:underline"
          onClick={(): void => router.push('/demc/mdr/customer')}
        >
          Customer
        </Box>
        <Box className="text-sm font-bold">
          {params?.id ? 'Update' : 'Add'} MDR Customer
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
          <Box className="sm:w-3/4">
            <CustomTextField
              label="Account ID (optional)"
              name="accountId"
              value={form.accountId!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-1/4">
            <CustomSelect
              label="SentinelOne console"
              name="region"
              value={form.region!}
              isLoading={isLoading}
              handleAction={handleChangeRegion}
              items={[
                ...consoles.map(
                  (c): ReactElement => (
                    <MenuItem key={c.region} value={c.region}>
                      {c.region} · {c.name}
                    </MenuItem>
                  )
                ),
                ...(form.region && !consoles.some((c) => c.region === (form.region ?? "").toUpperCase())
                  ? [
                      <MenuItem key={form.region} value={form.region}>
                        {form.region} · no console
                      </MenuItem>
                    ]
                  : [])
              ]}
            />
          </Box>
        </Box>
        <Box className="text-xs" sx={{ color: 'text.secondary' }}>
          {consoles.length
            ? 'The console (API URL and token) is set in Admin > Integrations > EDR / MDR; here you only pick it. MDR Alerts, Agent Health and Coverage read the Site IDs below from that console, and link the customer to the AgenticSOC client with the same code or name (Manage > Clients).'
            : 'No SentinelOne console yet: add one in Admin > Integrations > EDR / MDR first, then pick it here.'}
          {form.region && consoles.length > 0 && !consoles.some((c) => c.region === (form.region ?? "").toUpperCase())
            ? ` Region ${form.region} has no console: pick one of the list.`
            : ''}
        </Box>
        <Box className="mt-4 flex items-center justify-between">
          <Box className="font-semibold">Sites</Box>
          <CustomButton
            label="Add Site"
            fullWidth={false}
            variant="outlined"
            size="small"
            startIcon={<AddIcon />}
            isDisable={isLoading || isValidating}
            handleAction={handleAddSite}
          />
        </Box>
        {(form.customerSites ?? []).map(
          (site: ICustomerSite, index: number): ReactElement => (
            <Box
              key={site.id}
              className="flex w-full flex-col items-center justify-between space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3"
            >
              <Box className="flex w-full flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
                <Box className="sm:w-1/4">
                  <CustomTextField
                    label="Site Code"
                    name="code"
                    value={site.code ?? ''}
                    isReadOnly={isLoading || isValidating}
                    handleChange={(e): void =>
                      handleChangeSite(index, 'code', e.target.value)
                    }
                  />
                </Box>
                <Box className="sm:w-2/4">
                  <CustomTextField
                    label="Site Name"
                    name="name"
                    value={site.name ?? ''}
                    isReadOnly={isLoading || isValidating}
                    handleChange={(e): void =>
                      handleChangeSite(index, 'name', e.target.value)
                    }
                  />
                </Box>
                <Box className="sm:w-1/4">
                  <CustomTextField
                    label="Site ID"
                    name="siteId"
                    value={site.siteId ?? ''}
                    isReadOnly={isLoading || isValidating}
                    handleChange={(e): void =>
                      handleChangeSite(index, 'siteId', e.target.value)
                    }
                  />
                </Box>
              </Box>
              <Box>
                <IconButton
                  color="error"
                  size="small"
                  disabled={isLoading || isValidating}
                  onClick={(): void => handleRemoveSite(index)}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Box>
            </Box>
          )
        )}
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
