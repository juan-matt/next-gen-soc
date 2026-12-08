export const REGEX_EMAIL: RegExp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MAX_BROADCAST_RECIPIENTS = 100;

export const parseEmailList = (value?: string | null): string[] =>
  (value ?? '')
    .split(/[,;\s]+/)
    .map((email: string): string => email.trim())
    .filter((email: string): boolean => email.length > 0);

export const findInvalidEmail = (emails: string[]): string | undefined =>
  emails.find((email: string): boolean => !REGEX_EMAIL.test(email));

export const formatEmailList = (emails: string[]): string => emails.join(', ');

export const hasEmail = (emails: string[], email: string): boolean =>
  emails.some(
    (item: string): boolean => item.toLowerCase() === email.toLowerCase()
  );

export const addEmail = (
  value: string | null | undefined,
  email: string
): string => {
  const emails: string[] = parseEmailList(value);
  if (hasEmail(emails, email)) return formatEmailList(emails);
  return formatEmailList([...emails, email]);
};

export const removeEmail = (
  value: string | null | undefined,
  email: string
): string =>
  formatEmailList(
    parseEmailList(value).filter(
      (item: string): boolean => item.toLowerCase() !== email.toLowerCase()
    )
  );
