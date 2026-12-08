import {
  formatDistanceToNow,
  formatDuration,
  intervalToDuration
} from 'date-fns';
import { format, toZonedTime } from 'date-fns-tz';

export const convertUTC2JKT = (date: Date): Date => {
  return toZonedTime(date, 'Asia/Jakarta');
};

export const convertTime = (date: Date): string => {
  return format(date, 'HH:mm:ss');
};

export const convertDateTime = (date: Date | string): string[] => {
  return [
    format(date, 'dd MMM yyyy HH:mm'),
    formatDistanceToNow(date, { addSuffix: true })
  ];
};

export const convertDateTimeInterval = (
  now: Date,
  before: Date | null
): [string, string | null] => [
  format(now, 'dd MMM yyyy HH:mm'),
  before
    ? formatDuration(intervalToDuration({ start: before, end: now }), {
        format: ['days', 'hours', 'minutes'],
        zero: false,
        delimiter: ' '
      }) || null
    : null
];

export const convertDateTimeFile = (date: Date): string => {
  return format(date, 'ddMMyyHHmmss');
};
