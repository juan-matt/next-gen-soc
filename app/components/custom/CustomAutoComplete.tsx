import {
  CheckBox as CheckBoxIcon,
  CheckBoxOutlineBlank as CheckBoxOutlineBlankIcon
} from '@mui/icons-material';
import {
  Autocomplete,
  AutocompleteRenderGroupParams,
  AutocompleteRenderInputParams,
  Checkbox,
  FilterOptionsState
} from '@mui/material';
import { ReactNode, SyntheticEvent } from 'react';

interface CustomAutoCompleteProps<TData extends object> {
  options: readonly TData[];
  value?: TData[];
  isLoading?: boolean;
  noOptionsText?: string;
  groupBy?: (options: TData) => string;
  getOptionLabel?: (option: TData) => string;
  filterOptions?: (
    options: TData[],
    state: FilterOptionsState<TData>
  ) => TData[];
  renderInput: (params: AutocompleteRenderInputParams) => ReactNode;
  renderGroup?: (params: AutocompleteRenderGroupParams) => ReactNode;
  renderOptionValue: (option: TData) => string;
  handleAction?: (
    _: SyntheticEvent<Element, Event>,
    selectedTechniques: TData[]
  ) => void | Promise<void>;
}

export default function CustomAutoComplete<TData extends object>(
  props: CustomAutoCompleteProps<TData>
) {
  return (
    <Autocomplete
      multiple
      disableCloseOnSelect
      options={props.options}
      value={props.value}
      disabled={props.isLoading}
      noOptionsText={props.noOptionsText}
      groupBy={props.groupBy}
      getOptionLabel={props.getOptionLabel}
      filterOptions={props.filterOptions}
      renderInput={props.renderInput}
      renderGroup={props.renderGroup}
      renderOption={(propsHTML, option, { selected }) => {
        const { key, ...optionProps } = propsHTML;
        return (
          <li key={key} {...optionProps}>
            <Checkbox
              icon={<CheckBoxOutlineBlankIcon fontSize="small" />}
              checkedIcon={<CheckBoxIcon fontSize="small" />}
              checked={selected}
            />
            {props.renderOptionValue(option)}
          </li>
        );
      }}
      onChange={props.handleAction}
    />
  );
}
