import { useI18n } from '@/i18n';
import {
  FormControl,
  InputLabel,
  Select,
  SelectChangeEvent
} from '@mui/material';
import { isValidElement, ReactNode } from 'react';

interface CustomSelectProps {
  label: string;
  name?: string;
  value?: string;
  items: ReactNode[];
  size?: 'small' | 'medium';
  width?: number;
  isLoading?: boolean;
  isSort?: boolean;
  handleAction?: (event: SelectChangeEvent) => void | Promise<void>;
}

const flattenNodes = (nodes: ReactNode[]): ReactNode[] =>
  nodes.reduce<ReactNode[]>(
    (accumulator: ReactNode[], node: ReactNode): ReactNode[] =>
      Array.isArray(node)
        ? [...accumulator, ...flattenNodes(node)]
        : [...accumulator, node],
    []
  );

const getStringLabel = (node: ReactNode): string | null => {
  if (!isValidElement(node)) return null;
  const children = (node.props as { children?: ReactNode }).children;
  return typeof children === 'string' ? children : null;
};

const sortMenuItems = (items: ReactNode[]): ReactNode[] => {
  const pinned: ReactNode[] = [];
  const sortable: { node: ReactNode; label: string }[] = [];

  for (const node of flattenNodes(items)) {
    const label = getStringLabel(node);
    if (label === null) {
      pinned.push(node);
    } else {
      sortable.push({ node, label });
    }
  }

  const sorted = [...sortable].sort(
    (a: { label: string }, b: { label: string }): number =>
      a.label.localeCompare(b.label)
  );

  return [...pinned, ...sorted.map((item): ReactNode => item.node)];
};

export default function CustomSelect(props: CustomSelectProps) {
  const { t } = useI18n();
  const items =
    props.isSort === false
      ? flattenNodes(props.items)
      : sortMenuItems(props.items);

  return (
    <FormControl fullWidth>
      <InputLabel id={props.name} size={props.size ?? 'medium'}>
        {typeof props.label === 'string' ? t(props.label) : props.label}
      </InputLabel>
      <Select
        label={typeof props.label === 'string' ? t(props.label) : props.label}
        labelId={props.name}
        name={props.name}
        value={props.value}
        size={props.size ?? 'medium'}
        disabled={props.isLoading}
        sx={{ minWidth: props.width ?? '100%' }}
        MenuProps={{
          anchorOrigin: { vertical: 'bottom', horizontal: 'left' },
          transformOrigin: { vertical: 'top', horizontal: 'left' },
          slotProps: { paper: { style: { maxHeight: 280 } } }
        }}
        onChange={props.handleAction}
      >
        {items}
      </Select>
    </FormControl>
  );
}
