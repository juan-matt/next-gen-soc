export const getCurrentTimezone = (): Date => {
  return new Date(Date.now() + 7 * 60 * 60 * 1000);
};

export const convertFullDate = (date: Date): string => {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta'
  });
};

export const convertFullDateTime = (passDate: Date): string => {
  return passDate.toLocaleString('en-US', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta'
  });
};
