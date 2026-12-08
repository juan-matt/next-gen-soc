'use client';

import { T } from '@/i18n';
import CustomAutoCompleteSolo from '@/components/custom/CustomAutoCompleteSolo';
import CustomButton from '@/components/custom/CustomButton';
import CustomSelect from '@/components/custom/CustomSelect';
import CustomTextField from '@/components/custom/CustomTextField';
import useAsset from '@/hooks/useAsset';
import useCustomer from '@/hooks/useCustomer';
import { IAsset, ICustomer } from '@/interfaces/core';
import { convertDateTime, convertDateTimeInterval } from '@/utils/datetime';
import {
  NavigateNext as NavigateNextIcon,
  Search as SearchIcon
} from '@mui/icons-material';
import {
  AutocompleteRenderInputParams,
  Box,
  Breadcrumbs,
  MenuItem,
  SelectChangeEvent,
  TextField,
  Tooltip
} from '@mui/material';
import { useParams, useRouter } from 'next/navigation';
import {
  ChangeEvent,
  ReactElement,
  SyntheticEvent,
  useEffect,
  useState
} from 'react';

export default function ManageAssetUpsertPage(): ReactElement {
  const router = useRouter();
  const params = useParams<{ id: string[] }>();

  const { customers = [], isLoading: isLoadingCustomers } = useCustomer({
    isFetch: true
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const handleChangeCustomer = (event: SelectChangeEvent): void => {
    setSelectedCustomerId(event.target.value);
  };

  const {
    assets = [],
    dataSources,
    vendors,
    products,
    logTypes,
    ingestionMethods,
    isLoading,
    isValidating,
    isAction,
    handleAdd,
    handleUpdate,
    handleTestQuery
  } = useAsset({
    id: (params?.id && params?.id[0]) ?? '',
    fetchAggregate: true
  });

  const [form, setForm] = useState<IAsset>({
    id: '',
    dataSource: '',
    vendor: '',
    product: '',
    version: '',
    hostname: '',
    ipAddress: '',
    location: '',
    logType: '',
    ingestionMethod: '',
    query: '',
    threshold: 1,
    sensitiveData: ''
  });

  useEffect((): void => {
    if (assets === null) {
      router.push('/demc/manage/asset');
    }
    if (params?.id && params?.id[0] && assets && assets.length === 1) {
      const asset = assets[0];
      setSelectedCustomerId(asset.customer?.id ?? '');
      setForm({
        id: asset.id,
        dataSource: asset.dataSource,
        vendor: asset.vendor,
        product: asset.product,
        version: asset.version ?? '',
        hostname: asset.hostname ?? '',
        ipAddress: asset.ipAddress ?? '',
        location: asset.location ?? '',
        logType: asset.logType,
        ingestionMethod: asset.ingestionMethod,
        query: asset.query ?? '',
        threshold: asset.threshold ?? 1,
        sensitiveData: asset.sensitiveData ?? ''
      });
    }
  }, [router, params, assets]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const { name, value } = event.target;
    setForm((prevState: IAsset) => ({
      ...prevState,
      [name]: name === 'threshold' ? Number(value) : value
    }));
  };
  const handleChangeSolo =
    (field: string) =>
    (_: SyntheticEvent, value: string | null): void => {
      setForm((prevState: IAsset) => ({ ...prevState, [field]: value ?? '' }));
    };

  const handleAddAsset = async (): Promise<void> => {
    const asset = {
      customerId: selectedCustomerId,
      dataSource: form.dataSource,
      vendor: form.vendor,
      product: form.product,
      version: form.version,
      hostname: form.hostname,
      ipAddress: form.ipAddress,
      location: form.location,
      logType: form.logType,
      ingestionMethod: form.ingestionMethod,
      query: form.query,
      threshold: form.threshold,
      sensitiveData: form.sensitiveData
    };
    const isSuccess = await handleAdd(asset);
    if (isSuccess) router.push('/demc/manage/asset');
  };

  const handleUpdateAsset = async (): Promise<void> => {
    const asset = {
      customerId: selectedCustomerId,
      dataSource: form.dataSource,
      vendor: form.vendor,
      product: form.product,
      version: form.version,
      hostname: form.hostname,
      ipAddress: form.ipAddress,
      location: form.location,
      logType: form.logType,
      ingestionMethod: form.ingestionMethod,
      query: form.query,
      threshold: form.threshold,
      sensitiveData: form.sensitiveData
    };
    const isSuccess = await handleUpdate(form.id!, asset);
    if (isSuccess) router.push('/demc/manage/asset');
  };

  const [testResult, setTestResult] = useState<{
    count: number;
    fullQuery: string;
    threshold: number;
    startTime: Date;
    endTime: Date;
  } | null>(null);
  const handleTestQueryLogAbsence = async (): Promise<void> => {
    const currentTime = new Date();
    const fullQuery = form.query
      ? `metadata.log_type = "${form.logType}" AND ${form.query}`
      : `metadata.log_type = "${form.logType}"`;
    const count = await handleTestQuery(
      selectedCustomerId,
      fullQuery,
      form.threshold ?? 1
    );
    if (count === null) return;

    setTestResult({
      count: count,
      fullQuery: fullQuery,
      threshold: form.threshold ?? 1,
      startTime: new Date(
        currentTime.getTime() - Number(form.threshold) * 60 * 60 * 1000
      ),
      endTime: currentTime
    });
  };
  useEffect((): void => {
    setTestResult(null);
  }, [form.query, form.threshold, form.logType]);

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
          onClick={(): void => router.push('/demc/manage/asset')}
        >
          Asset
        </Box>
        <Box className="text-sm font-bold">
          {params?.id ? 'Update' : 'Add'} Asset
        </Box>
      </Breadcrumbs>
      <Box className="mt-4 flex flex-col space-y-4">
        <Box>
          <CustomSelect
            label="Customers"
            name="customer"
            value={selectedCustomerId}
            isLoading={isLoadingCustomers}
            handleAction={handleChangeCustomer}
            items={[
              customers!.map((customer: ICustomer): ReactElement => (
                <MenuItem key={customer.id} value={customer.id!}>
                  {customer.name}
                </MenuItem>
              ))
            ]}
          />
        </Box>
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-3/7">
            <CustomAutoCompleteSolo
              options={vendors}
              value={form.vendor ?? ''}
              isLoading={isLoading || isValidating}
              handleAction={handleChangeSolo('vendor')}
              renderInput={(
                params: AutocompleteRenderInputParams
              ): ReactElement => (
                <TextField {...params} fullWidth name="vendor" label="Vendor" />
              )}
            />
          </Box>
          <Box className="sm:w-3/7">
            <CustomAutoCompleteSolo
              options={products}
              value={form.product ?? ''}
              isLoading={isLoading || isValidating}
              handleAction={handleChangeSolo('product')}
              renderInput={(
                params: AutocompleteRenderInputParams
              ): ReactElement => (
                <TextField
                  {...params}
                  fullWidth
                  name="product"
                  label="Product"
                />
              )}
            />
          </Box>
          <Box className="sm:w-1/7">
            <CustomTextField
              label="Version"
              name="version"
              value={form.version!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
        </Box>
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-1/3">
            <CustomTextField
              label="Hostname"
              name="hostname"
              value={form.hostname!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-1/3">
            <CustomTextField
              label="IP Address"
              name="ipAddress"
              value={form.ipAddress!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-1/3">
            <CustomTextField
              label="Location"
              name="location"
              value={form.location!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
        </Box>
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:w-1/3">
            <CustomAutoCompleteSolo
              options={dataSources}
              value={form.dataSource ?? ''}
              isLoading={isLoading || isValidating}
              handleAction={handleChangeSolo('dataSource')}
              renderInput={(
                params: AutocompleteRenderInputParams
              ): ReactElement => (
                <TextField
                  {...params}
                  fullWidth
                  name="dataSource"
                  label="Data Source"
                />
              )}
            />
          </Box>
          <Box className="sm:w-1/3">
            <CustomAutoCompleteSolo
              options={logTypes}
              value={form.logType ?? ''}
              isLoading={isLoading || isValidating}
              handleAction={handleChangeSolo('logType')}
              renderInput={(
                params: AutocompleteRenderInputParams
              ): ReactElement => (
                <TextField
                  {...params}
                  fullWidth
                  name="logType"
                  label="Log Type"
                />
              )}
            />
          </Box>
          <Box className="sm:w-1/3">
            <CustomAutoCompleteSolo
              options={ingestionMethods}
              value={form.ingestionMethod ?? ''}
              isLoading={isLoading || isValidating}
              handleAction={handleChangeSolo('ingestionMethod')}
              renderInput={(
                params: AutocompleteRenderInputParams
              ): ReactElement => (
                <TextField
                  {...params}
                  fullWidth
                  name="ingestionMethod"
                  label="Ingestion Method"
                />
              )}
            />
          </Box>
        </Box>
        <Box className="flex flex-col space-y-4 sm:flex-row sm:space-y-0 sm:space-x-3">
          <Box className="sm:flex-1">
            <CustomTextField
              label="Query"
              name="query"
              value={form.query!}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="sm:w-40">
            <CustomTextField
              label="Threshold (Hour)"
              name="threshold"
              type="number"
              value={form.threshold!.toString()}
              isReadOnly={isLoading || isValidating}
              handleChange={handleChange}
            />
          </Box>
          <Box className="flex items-stretch sm:h-14">
            <Tooltip title="Test Query">
              <span className="flex h-full">
                <CustomButton
                  label=""
                  fullWidth={false}
                  color="secondary"
                  isLoading={isAction}
                  isDisable={
                    isLoading ||
                    isValidating ||
                    !form.logType ||
                    !selectedCustomerId
                  }
                  startIcon={<SearchIcon />}
                  handleAction={handleTestQueryLogAbsence}
                />
              </span>
            </Tooltip>
          </Box>
        </Box>
        {testResult && (
          <Box
            className={`rounded-md border p-3 text-sm ${
              testResult.count > 0
                ? 'border-green-300 bg-green-50 text-green-800'
                : 'border-yellow-300 bg-yellow-50 text-yellow-800'
            }`}
          >
            <Box className="font-semibold">
              {testResult.count > 0
                ? `Found ${testResult.count} event${testResult.count !== 1 ? 's' : ''}.`
                : 'No events found — double-check the query and try again.'}
            </Box>
            <Box className="mt-2 font-mono break-all">
              {testResult.fullQuery}
            </Box>
            <Box className="text-xs">
              {convertDateTime(testResult.startTime)[0]}
              {' → '}
              {convertDateTime(testResult.endTime)[0]}
              {' · '}
              {
                convertDateTimeInterval(
                  testResult.endTime,
                  testResult.startTime
                )[1]
              }
            </Box>
          </Box>
        )}
        <Box>
          <CustomTextField
            multiline
            label="Sensitive Data"
            name="sensitiveData"
            value={form.sensitiveData!}
            isReadOnly={isLoading || isValidating}
            handleChange={handleChange}
          />
        </Box>
        <CustomButton
          label={`${params?.id ? 'Update' : 'Add'} Asset`}
          isLoading={isAction}
          isDisable={isLoading || isValidating}
          handleAction={params?.id ? handleUpdateAsset : handleAddAsset}
        />
      </Box>
    </Box>
  );
}
