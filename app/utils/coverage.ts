import { ITactic, ITechnique, IUseCase } from '@/interfaces/core';
import { convertDateTimeFile } from '@/utils/datetime';
import { toPng } from 'html-to-image';
import { MouseEvent } from 'react';

export const mergeCuratedCoverage = (
  tactics: ITactic[],
  curatedCounts: Record<string, number>
): ITactic[] => {
  const injectTechnique = (technique: ITechnique): ITechnique => {
    const count = technique.code ? (curatedCounts[technique.code] ?? 0) : 0;
    const curatedUseCases: IUseCase[] = Array.from(
      { length: count },
      (_: unknown, index: number): IUseCase => ({
        id: `curated-${technique.code}-${index}`,
        name: 'Curated Detection'
      })
    );
    return {
      ...technique,
      useCases: [...(technique.useCases ?? []), ...curatedUseCases],
      subTechniques: (technique.subTechniques ?? []).map(injectTechnique)
    };
  };

  return tactics.map((tactic: ITactic): ITactic => ({
    ...tactic,
    techniques: (tactic.techniques ?? []).map(injectTechnique)
  }));
};

export const getHeatmapColor = (
  count: number,
  max: number,
  isDataQuality: boolean = false
): string => {
  const colors: string[] = isDataQuality
    ? ['#FFFFFF', '#D9B3FF', '#A855F7', '#7C3AED', '#4C1D95']
    : ['#FFFFFF', '#FFE5E5', '#FFB3B3', '#FF8080', '#FF4D4D'];

  if (count === 0) return colors[0];
  const step = max / 4;
  if (count <= step) return colors[1];
  if (count <= step * 2) return colors[2];
  if (count <= step * 3) return colors[3];
  return colors[4];
};

export const handleRedirect = (event: MouseEvent, url: string): void => {
  event.stopPropagation();
  document.location.href = url;
};

export const exportElementAsImage = async ({
  elementId,
  fileName,
  containerId
}: {
  elementId: string;
  fileName: string;
  containerId?: string;
}): Promise<void> => {
  const elementExport = document.getElementById(elementId);
  const container = containerId ? document.getElementById(containerId) : null;

  if (!elementExport) throw new Error(`Element ${elementId} not found`);

  if (container) {
    container.classList.remove('overflow-x-auto');
    elementExport.classList.add('absolute', 'top-0', 'left-0', 'bg-white');
  }

  try {
    const url = await toPng(elementExport, { pixelRatio: 3 });
    const link = document.createElement('a');
    link.href = url;
    link.download = `${convertDateTimeFile(new Date())}_${fileName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    if (container) {
      container.classList.add('overflow-x-auto');
      elementExport.classList.remove('absolute', 'top-0', 'left-0', 'bg-white');
    }
  }
};
