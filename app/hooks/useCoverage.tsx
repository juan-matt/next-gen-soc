import useSession from '@/contexts/ContextSession';
import { ETemplateError } from '@/enums/template-error-enum';
import useCustomer from '@/hooks/useCustomer';
import useLoading from '@/hooks/useLoading';
import useTool from '@/hooks/useTool';
import { IUseCaseCoverage } from '@/interfaces/core';
import { IUseCaseCoverageAPI } from '@/interfaces/core/api';
import { axiosMain } from '@/utils/axios/client';
import { SelectChangeEvent } from '@mui/material';
import { useState } from 'react';
import useSWR from 'swr';

const SWR_KEY = '/api/use-case/coverage';

export default function useCoverage() {
  const { isLoading: isAction, onError } = useLoading();
  const { getSession } = useSession();

  const {
    tools = [],
    isLoading: isLoadingTools,
    isValidating: isValidatingTools
  } = useTool({ isFetch: true });
  const [selectedTool, setSelectedTool] = useState('');
  const handleChangeTool = (event: SelectChangeEvent) => {
    setSelectedTool(event.target.value);
  };

  const {
    customers = [],
    isLoading: isLoadingCustomers,
    isValidating: isValidatingCustomer
  } = useCustomer({ isFetch: true });
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const handleChangeCustomer = (event: SelectChangeEvent) => {
    setSelectedCustomer(event.target.value);
  };

  const key = [SWR_KEY, selectedTool, selectedCustomer] as const;
  const fetcher = async ([url, toolId, customerId]: typeof key) => {
    const params = new URLSearchParams();
    if (toolId) params.append('toolId', toolId);
    if (customerId) params.append('customerId', customerId);

    const session = await getSession();
    const { isSuccess, message, data }: IUseCaseCoverageAPI = (
      await axiosMain.get(`${url}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${session?.token}` }
      })
    ).data;

    if (!isSuccess) {
      onError(message ?? ETemplateError.err400, false);
      return undefined;
    }

    return data as IUseCaseCoverage;
  };
  const { data: coverage, isLoading, isValidating } = useSWR(key, fetcher);

  const isLoadingFilterTools =
    isLoadingTools || isValidatingTools || isLoading || isValidating;
  const isLoadingFilterCustomers =
    isLoadingCustomers || isValidatingCustomer || isLoading || isValidating;

  const [isOpenDetail, setIsOpenDetail] = useState<boolean[][]>([]);
  const [previousCoverage, setPreviousCoverage] = useState(coverage);
  if (coverage !== previousCoverage) {
    setPreviousCoverage(coverage);
    if (coverage?.tactics) {
      setIsOpenDetail(
        coverage.tactics.map(
          (tactic) => Array(tactic.techniques!.length).fill(false) as boolean[]
        )
      );
    }
  }
  const toggleOpenDetail = (tacticIndex: number, techniqueIndex: number) => {
    setIsOpenDetail((previousDetail) =>
      previousDetail.map((row, rowIndex) =>
        rowIndex !== tacticIndex
          ? row
          : row.map((isOpen, columnIndex) =>
              columnIndex === techniqueIndex ? !isOpen : isOpen
            )
      )
    );
  };

  return {
    coverage,
    tools,
    customers,
    selectedTool,
    selectedCustomer,
    isLoading,
    isLoadingFilterTools,
    isLoadingFilterCustomers,
    isValidating,
    isAction,
    isOpenDetail,
    handleChangeCustomer,
    handleChangeTool,
    toggleOpenDetail
  };
}
