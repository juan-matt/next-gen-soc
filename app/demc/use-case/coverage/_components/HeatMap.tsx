'use client';

import { ITactic, ITechnique, ITechniqueDataQuality } from '@/interfaces/core';
import { getHeatmapColor, handleRedirect } from '@/utils/coverage';
import {
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon
} from '@mui/icons-material';
import { Box, Collapse } from '@mui/material';
import { MouseEvent, ReactElement } from 'react';

function getDQLabel(
  code: string | undefined | null,
  dqTechniques: ITechniqueDataQuality[]
): string {
  if (!code) return '(0)';
  const dataQuality = dqTechniques.find(
    (candidate: ITechniqueDataQuality): boolean => candidate.code === code
  );
  if (!dataQuality) return '(0)';
  return `(${dataQuality.matchedCount ?? 0})`;
}

function getTechniqueHasDQ(
  technique: ITechnique,
  variant: HeatMapProps['variant'],
  dqTechniques: ITechniqueDataQuality[]
): boolean {
  if (variant === 'coverage') return technique.hasLogTypes === true;
  const dq = dqTechniques.find(
    (dataQuality: ITechniqueDataQuality): boolean =>
      dataQuality.code === technique.code
  );
  return (dq?.matchedCount ?? 0) > 0;
}

function getMaxCountUseCase({ tactics }: { tactics: ITactic[] }): number {
  return tactics.reduce(
    (maxCount: number, tactic: ITactic): number =>
      Math.max(
        maxCount,
        ...(tactic.techniques ?? []).map(
          (technique: ITechnique): number => technique.useCases?.length ?? 0
        )
      ),
    1
  );
}

function getMaxMatchedCount(dqTechniques: ITechniqueDataQuality[]): number {
  return dqTechniques.reduce(
    (max: number, dq: ITechniqueDataQuality): number =>
      Math.max(max, dq.matchedCount ?? 0),
    1
  );
}

function resolveCardStyle(
  count: number,
  maxCount: number,
  code: string | undefined,
  variant: HeatMapProps['variant'],
  dqTechniques?: ITechniqueDataQuality[],
  maxMatchedCount?: number
): { className: string; sx: object } {
  const isDataQuality = variant === 'data-quality';

  if (isDataQuality) {
    const dqTechnique = dqTechniques?.find(
      (dataQuality: ITechniqueDataQuality): boolean => dataQuality.code === code
    );
    const matched = dqTechnique?.matchedCount ?? 0;
    const max = maxMatchedCount ?? 1;
    return {
      className: 'w-full cursor-pointer px-1 py-0.5 hover:underline',
      sx: {
        color: matched > max / 2 ? 'white' : 'black',
        backgroundColor: getHeatmapColor(matched, max, true)
      }
    };
  }
  return {
    className: 'w-full cursor-pointer px-1 py-0.5 hover:underline',
    sx: {
      backgroundColor: getHeatmapColor(count, maxCount, false)
    }
  };
}

export function HeatMapLegend({
  tactics,
  isDataQuality = false,
  dqTechniques = []
}: {
  tactics: ITactic[];
  isDataQuality?: boolean;
  dqTechniques?: ITechniqueDataQuality[];
}): ReactElement {
  const maxCount = isDataQuality
    ? getMaxMatchedCount(dqTechniques)
    : getMaxCountUseCase({ tactics });

  const levels =
    maxCount <= 4
      ? Array.from({ length: maxCount + 1 }, (_: unknown, index: number) => ({
          label: `${index}${index === maxCount && maxCount >= 4 ? '+' : ''}`,
          color: getHeatmapColor(index, maxCount, isDataQuality)
        }))
      : [
          {
            label: '0',
            color: getHeatmapColor(0, maxCount, isDataQuality)
          },
          {
            label: `${Math.max(1, Math.ceil(maxCount / 4))}`,
            color: getHeatmapColor(
              Math.ceil(maxCount / 4),
              maxCount,
              isDataQuality
            )
          },
          {
            label: `${Math.ceil(maxCount / 2)}`,
            color: getHeatmapColor(
              Math.ceil(maxCount / 2),
              maxCount,
              isDataQuality
            )
          },
          {
            label: `${Math.ceil((maxCount * 3) / 4)}`,
            color: getHeatmapColor(
              Math.ceil((maxCount * 3) / 4),
              maxCount,
              isDataQuality
            )
          },
          {
            label: `${Math.ceil(maxCount)}+`,
            color: getHeatmapColor(maxCount, maxCount, isDataQuality)
          }
        ];

  return (
    <Box className="mb-2 flex justify-center">
      <Box className="flex flex-col items-center">
        <Box className="flex w-80 flex-row">
          {levels.map(
            (
              level: { label: string; color: string },
              index: number
            ): ReactElement => (
              <Box
                key={index}
                className="h-3 flex-1"
                sx={{
                  backgroundColor: level.color,
                  borderY: '1px solid',
                  borderLeft: index === 0 ? '1px solid' : 'none',
                  borderRight: '1px solid',
                  borderColor: 'divider',
                  borderRadius:
                    index === 0
                      ? '6px 0 0 6px'
                      : index === levels.length - 1
                        ? '0 6px 6px 0'
                        : 0
                }}
              />
            )
          )}
        </Box>
        <Box className="mt-0.5 flex w-80 flex-row">
          {levels.map(
            (
              level: { label: string; color: string },
              index: number
            ): ReactElement => (
              <Box key={index} className="flex-1 text-center text-xs">
                {level.label}
              </Box>
            )
          )}
        </Box>
      </Box>
    </Box>
  );
}

interface HeatMapProps {
  tactics: ITactic[];
  isOpenDetail: boolean[][];
  toggleOpenDetail: (tacticIndex: number, techniqueIndex: number) => void;
  variant: 'detection' | 'data-quality' | 'coverage';
  dqTechniques?: ITechniqueDataQuality[];
  // Technique codes to outline (threat profile overlay).
  highlight?: Set<string>;
}

export default function HeatmapView({
  tactics,
  isOpenDetail,
  toggleOpenDetail,
  variant,
  dqTechniques = [],
  highlight
}: HeatMapProps): ReactElement {
  const isMarked = (code: string | null | undefined): boolean => !!code && !!highlight?.has(code.toUpperCase());
  const markSx = (marked: boolean): object => (marked ? { outline: '2px solid #d32f2f', outlineOffset: '-2px', fontWeight: 600 } : {});
  const maxCount = getMaxCountUseCase({ tactics });
  const maxMatchedCount = getMaxMatchedCount(dqTechniques);

  const SubTechniqueCard = (
    subTechnique: ITechnique,
    tacticIndex: number,
    subTechniqueIndex: number
  ): ReactElement => {
    if (variant === 'coverage') {
      return (
        <Box
          key={`${subTechnique.id}-${tacticIndex}`}
          className="flex flex-row"
        >
          <Box
            className="w-1 shrink-0"
            sx={{
              backgroundColor: subTechnique.hasLogTypes
                ? '#7B1FA2'
                : 'transparent'
            }}
          />
          <Box
            onClick={(event: MouseEvent): void =>
              handleRedirect(event, subTechnique.url!)
            }
            className="my-0.5 mr-2 ml-1 flex-1 cursor-pointer rounded-md p-2 text-sm hover:underline"
            sx={{
              backgroundColor: getHeatmapColor(
                subTechnique.useCases!.length,
                maxCount
              ),
              ...markSx(isMarked(subTechnique.code))
            }}
          >
            {subTechnique.name?.split(':')[1]}{' '}
            <span className="text-xs">({subTechnique.useCases!.length})</span>
          </Box>
        </Box>
      );
    }

    const dqTechnique = dqTechniques.find(
      (dataQuality: ITechniqueDataQuality): boolean =>
        dataQuality.code === subTechnique.code
    );
    const { className, sx } = resolveCardStyle(
      subTechnique.useCases!.length,
      maxCount,
      subTechnique.code!,
      variant,
      dqTechniques,
      maxMatchedCount
    );
    return (
      <Box
        key={`${subTechnique.id}-${tacticIndex}`}
        className="flex flex-row border-l border-gray-300"
      >
        {subTechniqueIndex === 0 ? (
          <Box className="inline-block w-4 overflow-hidden border-r-4 border-gray-500">
            <Box className="h-5 origin-top-left -rotate-60 transform bg-gray-500" />
          </Box>
        ) : (
          <Box className="w-4 border-r-4 border-gray-500" />
        )}
        <Box className="flex w-full flex-row border-r border-b border-gray-300">
          <Box
            onClick={(event: MouseEvent): void =>
              handleRedirect(event, subTechnique.url!)
            }
            className={className}
            sx={sx}
          >
            {subTechnique.name?.split(':')[1]}{' '}
            <span className="text-xs">
              {variant === 'data-quality'
                ? getDQLabel(subTechnique.code, dqTechniques)
                : `(${subTechnique.useCases?.length ?? 0})`}
            </span>
          </Box>
          {variant === 'detection' && (dqTechnique?.matchedCount ?? 0) > 0 && (
            <Box
              className="flex h-full min-w-6 items-center justify-center border-b border-gray-300 text-xs"
              sx={{
                backgroundColor: getHeatmapColor(
                  dqTechnique!.matchedCount ?? 0,
                  maxMatchedCount,
                  true
                ),
                color:
                  (dqTechnique!.matchedCount ?? 0) > maxMatchedCount / 2
                    ? 'white'
                    : 'black'
              }}
            >
              {dqTechnique!.matchedCount}
            </Box>
          )}
        </Box>
      </Box>
    );
  };

  const TechniqueCard = (
    technique: ITechnique,
    tacticIndex: number,
    techniqueIndex: number
  ): ReactElement | undefined => {
    if (!technique.subTechniques) return;

    const subTechniqueLength = technique.subTechniques.length;
    if (variant === 'coverage') {
      return (
        <Box key={`${technique.id}-${tacticIndex}`} className="flex flex-row">
          <Box
            className="w-1 shrink-0"
            sx={{
              backgroundColor: technique.hasLogTypes ? '#7B1FA2' : 'transparent'
            }}
          />
          <Box className="mx-1 my-0.5 flex-1">
            <Box
              onClick={(): void =>
                toggleOpenDetail(tacticIndex, techniqueIndex)
              }
              className={`flex flex-row items-center justify-between rounded-md p-2 ${subTechniqueLength > 0 ? 'cursor-pointer' : ''}`}
              sx={{
                backgroundColor: getHeatmapColor(
                  technique.useCases!.length,
                  maxCount
                ),
                ...markSx(
                  isMarked(technique.code) ||
                    technique.subTechniques.some((sub: ITechnique): boolean => isMarked(sub.code))
                )
              }}
            >
              <Box
                onClick={(event: MouseEvent): void =>
                  handleRedirect(event, technique.url!)
                }
                className="w-fit cursor-pointer hover:underline"
              >
                {technique.name}{' '}
                <span className="text-xs">({technique.useCases?.length})</span>
              </Box>
              {subTechniqueLength > 0 && (
                <Box>
                  {isOpenDetail[tacticIndex] &&
                  isOpenDetail[tacticIndex][techniqueIndex] ? (
                    <ExpandLessIcon />
                  ) : (
                    <ExpandMoreIcon />
                  )}
                </Box>
              )}
            </Box>
            <Collapse
              in={
                isOpenDetail[tacticIndex] &&
                isOpenDetail[tacticIndex][techniqueIndex]
              }
            >
              {technique.subTechniques.map(
                (
                  subTechnique: ITechnique,
                  subTechniqueIndex: number
                ): ReactElement =>
                  SubTechniqueCard(subTechnique, tacticIndex, subTechniqueIndex)
              )}
            </Collapse>
          </Box>
        </Box>
      );
    }

    const dqTechnique = dqTechniques.find(
      (dataQuality: ITechniqueDataQuality): boolean =>
        dataQuality.code === technique.code
    );
    const { className, sx } = resolveCardStyle(
      technique.useCases!.length,
      maxCount,
      technique.code!,
      variant,
      dqTechniques,
      maxMatchedCount
    );
    return (
      <Box
        key={`${technique.id}-${tacticIndex}`}
        className="flex flex-col text-sm"
      >
        <Box className="flex flex-row border-r border-gray-300">
          {subTechniqueLength > 0 ? (
            <Box
              onClick={(): void =>
                toggleOpenDetail(tacticIndex, techniqueIndex)
              }
              className="min-w-4 cursor-pointer border-b border-gray-500 bg-gray-500 text-center text-white"
            >
              ||
            </Box>
          ) : (
            <Box className="min-w-4 border-b border-l border-gray-300" />
          )}
          <Box className="flex w-full flex-row">
            <Box
              onClick={(event: MouseEvent): void =>
                handleRedirect(event, technique.url!)
              }
              className={`border-b border-gray-300 ${className}`}
              sx={sx}
            >
              {technique.name}{' '}
              <span className="text-xs">
                {variant === 'data-quality'
                  ? getDQLabel(technique.code, dqTechniques)
                  : `(${technique.useCases?.length ?? 0})`}
              </span>
            </Box>
            {variant === 'detection' &&
              (dqTechnique?.matchedCount ?? 0) > 0 && (
                <Box
                  className="flex h-full min-w-6 items-center justify-center border-b border-gray-300 text-xs"
                  sx={{
                    backgroundColor: getHeatmapColor(
                      dqTechnique!.matchedCount ?? 0,
                      maxMatchedCount,
                      true
                    ),
                    color:
                      (dqTechnique!.matchedCount ?? 0) > maxMatchedCount / 2
                        ? 'white'
                        : 'black'
                  }}
                >
                  {dqTechnique!.matchedCount}
                </Box>
              )}
          </Box>
        </Box>
        <Collapse
          in={
            isOpenDetail[tacticIndex] &&
            isOpenDetail[tacticIndex][techniqueIndex]
          }
        >
          {technique.subTechniques.map(
            (
              subTechnique: ITechnique,
              subTechniqueIndex: number
            ): ReactElement =>
              SubTechniqueCard(subTechnique, tacticIndex, subTechniqueIndex)
          )}
        </Collapse>
      </Box>
    );
  };

  const TacticCard = (
    tactic: ITactic,
    tacticIndex: number
  ): ReactElement | undefined => {
    if (!tactic.techniques) {
      return;
    }

    const totalTechniques = tactic.techniques.length;
    const coveredTechniques = tactic.techniques.filter(
      (technique: ITechnique): boolean => (technique.useCases?.length ?? 0) > 0
    ).length;
    const percentage =
      totalTechniques > 0
        ? ((coveredTechniques / totalTechniques) * 100).toFixed(1)
        : '0.0';
    const dqPercentage =
      variant === 'data-quality'
        ? ((): string => {
            const techCodes = tactic.techniques
              .map(
                (technique: ITechnique): string | null | undefined =>
                  technique.code
              )
              .filter(
                (code: string | null | undefined): code is string =>
                  code != null
              );
            if (techCodes.length === 0) return '0.0';
            const coveredCount = dqTechniques.filter(
              (dataQuality: ITechniqueDataQuality): boolean =>
                techCodes.includes(dataQuality.code) &&
                (dataQuality.matchedCount ?? 0) > 0
            ).length;
            return ((coveredCount / techCodes.length) * 100).toFixed(1);
          })()
        : percentage;
    const dqCoveredTechniques =
      variant !== 'data-quality'
        ? tactic.techniques.filter((technique: ITechnique): boolean =>
            getTechniqueHasDQ(technique, variant, dqTechniques)
          ).length
        : 0;
    const rulesAmongDQ =
      variant !== 'data-quality'
        ? tactic.techniques.filter(
            (technique: ITechnique): boolean =>
              (technique.useCases?.length ?? 0) > 0 &&
              getTechniqueHasDQ(technique, variant, dqTechniques)
          ).length
        : 0;
    const withDQPercentage =
      dqCoveredTechniques > 0
        ? ((rulesAmongDQ / dqCoveredTechniques) * 100).toFixed(1)
        : '0.0';
    const showWithDQ = variant !== 'data-quality' && dqCoveredTechniques > 0;

    if (variant === 'coverage') {
      return (
        <Box key={tactic.id}>
          <Box
            className="w-md rounded-t-md px-3 py-2 text-white"
            sx={{ backgroundColor: 'primary.main' }}
          >
            <Box
              onClick={(event: MouseEvent): void =>
                handleRedirect(event, tactic.url!)
              }
              className="w-fit cursor-pointer hover:underline"
            >
              {tactic.code!} - {tactic.name!}{' '}
              <span className="text-xs">({tactic.coverage?.count})</span>
            </Box>
            <Box className="flex flex-row items-center justify-between">
              <Box className="text-xs">{totalTechniques} techniques</Box>
              <Box className="text-xs">
                {percentage}%
                {showWithDQ && (
                  <span className="ml-1 opacity-80">
                    (w/dq {withDQPercentage}%)
                  </span>
                )}
              </Box>
            </Box>
          </Box>
          <Box
            className="rounded-b-md border-2"
            sx={{ borderColor: 'primary.main', color: 'text.primary' }}
          >
            {tactic.techniques.map(
              (
                technique: ITechnique,
                techniqueIndex: number
              ): ReactElement | undefined =>
                TechniqueCard(technique, tacticIndex, techniqueIndex)
            )}
          </Box>
        </Box>
      );
    }

    return (
      <Box key={tactic.id} sx={{ color: 'text.primary' }}>
        <Box className="flex w-[200px] flex-col items-center justify-end border-b-2">
          <Box
            onClick={(event: MouseEvent): void =>
              handleRedirect(event, tactic.url!)
            }
            className="flex min-h-12 cursor-pointer items-end text-center font-bold text-wrap hover:underline"
          >
            {tactic.name}
          </Box>
          <Box className="mb-1 text-xs">
            {tactic.techniques.length} techniques ({dqPercentage}%)
            {showWithDQ && (
              <span className="ml-1 opacity-70">
                (w/dq {withDQPercentage}%)
              </span>
            )}
          </Box>
        </Box>
        {tactic.techniques.map(
          (
            technique: ITechnique,
            techniqueIndex: number
          ): ReactElement | undefined =>
            TechniqueCard(technique, tacticIndex, techniqueIndex)
        )}
      </Box>
    );
  };

  return (
    <Box
      className={`flex flex-row ${variant === 'coverage' ? 'space-x-3' : 'space-x-1'}`}
    >
      {tactics.map(
        (tactic: ITactic, tacticIndex: number): ReactElement | undefined =>
          TacticCard(tactic, tacticIndex)
      )}
    </Box>
  );
}
