import {
  Autocomplete,
  AutocompleteRenderInputParams,
  FilterOptionsState
} from '@mui/material';
import { ReactNode, SyntheticEvent } from 'react';

interface CustomAutoCompleteSoloProps {
  options: readonly string[];
  value?: string;
  isLoading?: boolean;
  filterOptions?: (
    options: string[],
    state: FilterOptionsState<string>
  ) => string[];
  renderInput: (params: AutocompleteRenderInputParams) => ReactNode;
  handleAction?: (
    _: SyntheticEvent<Element, Event>,
    tag: string | null
  ) => void | Promise<void>;
}

export default function CustomAutoCompleteSolo(
  props: CustomAutoCompleteSoloProps
) {
  return (
    <Autocomplete
      freeSolo
      disableCloseOnSelect
      options={props.options}
      value={props.value}
      disabled={props.isLoading}
      filterOptions={props.filterOptions}
      renderInput={props.renderInput}
      onChange={props.handleAction}
      onInputChange={props.handleAction}
    />
  );
}
