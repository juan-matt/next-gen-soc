const BYTES_PER_KB = 1024;
const SIZE_UNITS: readonly string[] = ['B', 'KB', 'MB'];

export const MAX_ATTACHMENT_TOTAL_SIZE = 10 * BYTES_PER_KB * BYTES_PER_KB;

export const MAX_ATTACHMENT_COUNT = 10;

export const formatFileSize = (bytes: number): string => {
  let size = bytes;
  let unitIndex = 0;

  while (size >= BYTES_PER_KB && unitIndex < SIZE_UNITS.length - 1) {
    size /= BYTES_PER_KB;
    unitIndex += 1;
  }

  return `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${SIZE_UNITS[unitIndex]}`;
};

export const sumAttachmentSize = (sizes: number[]): number =>
  sizes.reduce((total: number, size: number): number => total + size, 0);
