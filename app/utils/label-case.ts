// Status, severity and priority values arrive in mixed case ("high", "HIGH",
// "in_progress", "PRIORITY_HIGH"). Show them one way everywhere: each word
// capitalised ("High", "In Progress", "Done"). Display only: the stored
// value and filters keep using the raw value.
export const labelCase = (value: string | null | undefined): string => {
  if (!value) return '';
  return value
    .replace(/^(PRIORITY|SEVERITY|STATUS|STAGE)_/i, '')
    .replace(/_/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};
