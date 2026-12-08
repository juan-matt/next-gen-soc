'use client';

import CustomButton from '@/components/custom/CustomButton';
import {
  IDetailRule,
  IRule,
  ITactic,
  ITechnique,
  IUseCase,
  IUseCaseCategory
} from '@/interfaces/core';
import { Edit as UpdateIcon } from '@mui/icons-material';
import {
  Box,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableRow
} from '@mui/material';
import { styled } from '@mui/material/styles';
import { useRouter } from 'next/navigation';
import { MouseEvent, ReactElement } from 'react';

import 'prismjs/components/prism-verilog';
import 'prismjs/themes/prism.css';

interface UseCaseDetectionDetailTabProps {
  useCase: IUseCase;
  uniqueTactics: ITactic[];
}

const StyledChip = styled(Chip)(({ theme }) => ({
  padding: theme.spacing(0.5),
  width: 'fit-content',
  height: '100%',
  display: 'flex',
  flexDirection: 'row',
  '& .MuiChip-label': {
    overflowWrap: 'break-word',
    whiteSpace: 'normal',
    textOverflow: 'clip'
  }
}));

export const UseCaseDetectionDetailTab = (
  props: UseCaseDetectionDetailTabProps
): ReactElement => {
  const router = useRouter();

  const handleRedirect = (event: MouseEvent, url: string): void => {
    event.stopPropagation();
    window.open(url, '_blank');
  };

  return (
    <Box className="space-y-2 pt-3">
      <Box className="flex justify-end">
        <CustomButton
          label="Edit"
          fullWidth={false}
          startIcon={<UpdateIcon />}
          handleAction={(): void =>
            router.push(
              `/demc/use-case/detection/upsert/${props.useCase.id}?detail=true`
            )
          }
        />
      </Box>
      <Table size="small">
        <TableBody>
          <TableRow>
            <TableCell>Description</TableCell>
            <TableCell>{props.useCase.description}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Classification</TableCell>
            <TableCell>{props.useCase.classification}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Tools & Customers</TableCell>
            <TableCell>
              <Box className="flex flex-wrap">
                {props.useCase.rules!.flatMap((rule: IRule): ReactElement[] =>
                  rule
                    .detailRules!.filter(
                      (detailRule: IDetailRule): boolean =>
                        !detailRule.customer?.isDataRBAC
                    )
                    .map((detailRule: IDetailRule): ReactElement => (
                      <Box key={detailRule.id} className="mt-1 mr-1">
                        <StyledChip
                          label={`${rule.tool!.code} - ${rule.tool!.name} / ${detailRule.customer!.code} - ${detailRule.customer!.name}`}
                          size="small"
                          variant="outlined"
                        />
                      </Box>
                    ))
                )}
              </Box>
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Cyber Kill Chain Categories</TableCell>
            <TableCell>
              <Box className="flex flex-wrap">
                {props.useCase.useCaseCategories!.map(
                  (useCaseCategory: IUseCaseCategory): ReactElement => (
                    <Box key={useCaseCategory.id} className="mt-1 mr-1">
                      <StyledChip
                        label={`${useCaseCategory.identifier} - ${useCaseCategory.name}`}
                        size="small"
                        variant="outlined"
                      />
                    </Box>
                  )
                )}
              </Box>
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>MITRE ATT&CK Tactics</TableCell>
            <TableCell>
              <Box className="flex flex-wrap">
                {props.uniqueTactics.map((tactic: ITactic): ReactElement => (
                  <Box key={tactic.id} className="mt-1 mr-1">
                    <StyledChip
                      label={`${tactic.code} - ${tactic.name}`}
                      size="small"
                      variant="outlined"
                      onClick={(event: MouseEvent): void =>
                        handleRedirect(event, tactic.url!)
                      }
                    />
                  </Box>
                ))}
              </Box>
            </TableCell>
          </TableRow>
          <TableRow sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
            <TableCell>MITRE ATT&CK Techniques</TableCell>
            <TableCell>
              <Box className="flex flex-wrap">
                {props.useCase.techniques!.map(
                  (technique: ITechnique): ReactElement => (
                    <Box key={technique.id} className="mt-1 mr-1">
                      <StyledChip
                        label={`${technique.code} - ${technique.name}`}
                        size="small"
                        variant="outlined"
                        onClick={(event: MouseEvent): void =>
                          handleRedirect(event, technique.url!)
                        }
                      />
                    </Box>
                  )
                )}
              </Box>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Box>
  );
};
