import CustomSelect from '@/components/custom/CustomSelect';
import { ICustomer, ITool } from '@/interfaces/core';
import { Box, MenuItem, SelectChangeEvent } from '@mui/material';
import { ReactElement } from 'react';

interface CoverageSelectProps {
  tools?: ITool[];
  customers?: ICustomer[];
  selectedTool?: string;
  selectedCustomer?: string;
  isLoadingFilterTools?: boolean;
  isLoadingFilterCustomers?: boolean;
  handleChangeTool?: (event: SelectChangeEvent) => void;
  handleChangeCustomer?: (event: SelectChangeEvent) => void;
  alwaysShowCustomer?: boolean;
}

export default function CoverageSelect(
  props: CoverageSelectProps
): ReactElement {
  return (
    <Box className="mt-4 space-y-4">
      <Box>
        <CustomSelect
          label="Tools"
          name="tools"
          value={props.selectedTool}
          isLoading={props.isLoadingFilterTools}
          handleAction={props.handleChangeTool}
          items={[
            <MenuItem key="none" value="">
              <em>None</em>
            </MenuItem>,
            ...props.tools!.map((tool: ITool): ReactElement => (
              <MenuItem key={tool.id} value={tool.id!}>
                {tool.name}
              </MenuItem>
            ))
          ]}
        />
      </Box>
      {(props.alwaysShowCustomer || props.selectedTool !== '') && (
        <Box>
          <CustomSelect
            label="Customers"
            name="customer"
            value={props.selectedCustomer}
            isLoading={props.isLoadingFilterCustomers}
            handleAction={props.handleChangeCustomer}
            items={[
              <MenuItem key="none" value="">
                <em>None</em>
              </MenuItem>,
              ...props.customers!.map((customer: ICustomer): ReactElement => (
                <MenuItem key={customer.id} value={customer.id!}>
                  {customer.name}
                </MenuItem>
              ))
            ]}
          />
        </Box>
      )}
    </Box>
  );
}
