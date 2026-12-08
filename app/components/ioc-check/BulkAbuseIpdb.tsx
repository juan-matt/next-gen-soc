'use client';

import CustomButton from '@/components/custom/CustomButton';
import CustomTable from '@/components/custom/CustomTable';
import CustomTableDate from '@/components/custom/CustomTableDate';
import CustomTextField from '@/components/custom/CustomTextField';
import useIP from '@/hooks/useIP';
import useLoading from '@/hooks/useLoading';
import { IIP } from '@/interfaces/core';
import {
  ContentCopy as ContentCopyIcon,
  CopyAll as CopyAllIcon
} from '@mui/icons-material';
import { Box } from '@mui/material';
import {
  GridActionsCellItem,
  GridColDef,
  GridRenderCellParams
} from '@mui/x-data-grid';
import {
  ChangeEvent,
  KeyboardEvent,
  ReactElement,
  ReactNode,
  useMemo,
  useState
} from 'react';

function KeyHint({ children }: { children: ReactNode }) {
  return (
    <Box
      component="kbd"
      className="rounded border px-1 py-0.5 font-mono text-xs font-bold"
      sx={{ borderColor: 'divider', backgroundColor: 'action.hover' }}
    >
      {children}
    </Box>
  );
}

// The original AbuseIPDB page: enrich many IP addresses at once.
export default function BulkAbuseIpdb() {
  const {
    ips = [],
    error = '',
    isLoading,
    isValidating,
    isAction,
    handleSearch,
    removeError
  } = useIP();
  const { onSuccess, onError } = useLoading();

  const [rawIp, setRawIp] = useState<string>('');

  const formatCopy = (ip: IIP): string => {
    return (
      [
        ip.id,
        ip.ipAddress,
        ip.ipVersion,
        ip.score,
        ip.report,
        ip.isp || '',
        ip.countryCode || '',
        ip.usageType || '',
        ip.updatedAt ? `${ip.updatedAt}` : ''
      ].join(',') + '\n'
    );
  };

  const handleCopyAll = (ips: IIP[]): void => {
    let ipCopy =
      'IP Address,Confidence Score,ISP,Country,Usage Type,Last Updated At\n';
    for (const ip of ips) {
      ipCopy += formatCopy(ip);
    }
    navigator.clipboard.writeText(ipCopy).then(
      (): void => onSuccess('Copied to clipboard.'),
      (): void => onError('Failed to copy to clipboard.', false)
    );
  };
  const handleCopyRow = (ip: IIP): void => {
    let ipCopy =
      'IP Address,Confidence Score,ISP,Country,Usage Type,Last Updated At\n';
    ipCopy += formatCopy(ip);
    navigator.clipboard.writeText(ipCopy).then(
      (): void => onSuccess('Copied to clipboard.'),
      (): void => onError('Failed to copy to clipboard.', false)
    );
  };

  const columns = useMemo<GridColDef<IIP>[]>(
    () => [
      {
        type: 'actions',
        field: 'actions',
        headerName: 'Actions',
        renderHeader: (): ReactElement => (
          <GridActionsCellItem
            icon={<CopyAllIcon />}
            label="Copy All"
            onClick={(): void => handleCopyAll(ips!)}
          />
        ),
        renderCell: (
          params: GridRenderCellParams<IIP, string>
        ): ReactElement => (
          <GridActionsCellItem
            icon={<ContentCopyIcon />}
            label="Copy Row"
            onClick={(): void => handleCopyRow(params.row)}
          />
        )
      },
      {
        type: 'string',
        field: 'id',
        headerName: 'ID',
        minWidth: 250
      },
      {
        type: 'string',
        field: 'ipAddress',
        headerName: 'IP Address',
        minWidth: 150,
        hideable: false
      },
      {
        type: 'number',
        field: 'ipVersion',
        headerName: 'IP Version',
        minWidth: 80
      },
      {
        type: 'number',
        field: 'score',
        headerName: 'Abuse Score',
        width: 160,
        hideable: false,
        renderCell: (
          params: GridRenderCellParams<IIP, string>
        ): ReactElement => {
          const getScoreColor = (score: number): string => {
            if (score === 100) return 'text-[#c62828]';
            if (score === 0) return 'text-[#2e7d32]';
            if (score < 76) return 'text-[#f9a825]';
            return 'text-[#ef6c00]';
          };
          return (
            <div className={`${getScoreColor(Number(params.value))} font-bold`}>
              {params.value}%
            </div>
          );
        }
      },
      {
        type: 'number',
        field: 'report',
        headerName: 'Total Report',
        width: 160
      },
      {
        type: 'string',
        field: 'isp',
        headerName: 'ISP',
        minWidth: 250,
        valueGetter: (value: string | undefined): string => value || ''
      },
      {
        type: 'string',
        field: 'countryCode',
        headerName: 'Country Code',
        width: 180,
        valueGetter: (value: string | undefined): string => value || ''
      },
      {
        type: 'string',
        field: 'countryName',
        headerName: 'Country Name',
        width: 250,
        valueGetter: (value: string | undefined): string => value || ''
      },
      {
        type: 'string',
        field: 'usageType',
        headerName: 'Usage Type',
        flex: 1,
        minWidth: 150,
        valueGetter: (value: string | undefined): string => value || ''
      },
      {
        field: 'updatedAt',
        headerName: 'Last Updated',
        width: 250,
        renderCell: (
          params: GridRenderCellParams<IIP, string>
        ): ReactElement | undefined => {
          if (!params.value) return;
          return <CustomTableDate date={new Date(params.value)} />;
        }
      }
    ],
    [ips]
  );

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setRawIp(event.target.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Tab') {
      event.preventDefault();

      const target = event.target as HTMLInputElement | HTMLTextAreaElement;
      const { selectionStart, selectionEnd, value } = target;

      if (selectionStart !== null && selectionEnd !== null) {
        const newValue =
          value.substring(0, selectionStart) +
          '\t' +
          value.substring(selectionEnd);
        setRawIp(newValue);
        setTimeout((): void => {
          target.selectionStart = target.selectionEnd = selectionStart + 1;
        }, 0);
      }
    }
  };

  const handleSearchIp = async (): Promise<void> => {
    await handleSearch(rawIp);
  };

  return (
    <Box className="space-y-3">
      <Box className="mt-4 flex flex-col space-y-4">
        <Box>
          <Box>
            <CustomTextField
              multiline
              label="IP Address(es)"
              name="description"
              value={rawIp}
              isReadOnly={isAction}
              handleChange={handleChange}
              handleKeyDown={handleKeyDown}
            />
          </Box>
          <Box className="mt-1 text-right text-xs opacity-70">
            Use <KeyHint>comma</KeyHint>, <KeyHint>space</KeyHint>,{' '}
            <KeyHint>tab</KeyHint>, or <KeyHint>enter</KeyHint> as separators
          </Box>
        </Box>
        <CustomButton
          label="Enrich IP Address(es)"
          isLoading={isAction}
          isDisable={isAction}
          handleAction={handleSearchIp}
        />
      </Box>
      {error && error.length > 0 && (
        <Box className="relative rounded border border-red-400 bg-red-100 px-4 py-3 text-sm text-red-700">
          <button
            aria-label="Dismiss error"
            onClick={removeError}
            className="absolute top-2 right-2 cursor-pointer text-red-400 hover:text-red-700"
          >
            ✕
          </button>
          <span className="font-semibold">Invalid IP(s):</span>
          <ul className="mt-1 list-disc pl-5">
            {error.split(',').map((invalidIps: string): ReactElement => (
              <li key={invalidIps}>{invalidIps}</li>
            ))}
          </ul>
        </Box>
      )}
      <CustomTable<IIP>
        columns={columns}
        data={ips!}
        isLoading={isLoading || isValidating}
        initialStateColumnVisibility={{
          id: false,
          ipVersion: false,
          report: false,
          countryName: false
        }}
      />
    </Box>
  );
}
