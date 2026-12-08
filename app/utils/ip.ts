import { IIP } from '@/interfaces/core';

const IPV4_REGEX = /^(\d{1,3}\.){3}\d{1,3}(\/(\d|[1-2]\d|3[0-2]))?$/;
const IPV6_REGEX =
  /^([\da-fA-F]{1,4}:){7}[\da-fA-F]{1,4}$|^::$|^([\da-fA-F]{1,4}:){1,7}:$|^:((:[\da-fA-F]{1,4}){1,7}|:)$|^([\da-fA-F]{1,4}:){1,6}:[\da-fA-F]{1,4}$|^([\da-fA-F]{1,4}:){1,5}(:[\da-fA-F]{1,4}){1,2}$|^([\da-fA-F]{1,4}:){1,4}(:[\da-fA-F]{1,4}){1,3}$|^([\da-fA-F]{1,4}:){1,3}(:[\da-fA-F]{1,4}){1,4}$|^([\da-fA-F]{1,4}:){1,2}(:[\da-fA-F]{1,4}){1,5}$|^[\da-fA-F]{1,4}:(:[\da-fA-F]{1,4}){1,6}$/;
const IPV4_PRIVATE_RANGES: ((octets: number[]) => boolean)[] = [
  (octets: number[]): boolean => octets[0] === 10,
  (octets: number[]): boolean =>
    octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31,
  (octets: number[]): boolean => octets[0] === 192 && octets[1] === 168,
  (octets: number[]): boolean => octets[0] === 127,
  (octets: number[]): boolean => octets[0] === 169 && octets[1] === 254
];

const isValidIPv4 = (ip: string): boolean => {
  if (!IPV4_REGEX.test(ip)) return false;
  const parts = ip.split('/')[0].split('.');
  return parts.every((part: string): boolean => parseInt(part, 10) <= 255);
};

const isValidIPv6 = (ip: string): boolean => {
  return IPV6_REGEX.test(ip);
};

const isPrivateIPv4 = (ip: string): boolean => {
  const parts = ip.split('/')[0].split('.').map(Number);
  return IPV4_PRIVATE_RANGES.some(
    (check: (octets: number[]) => boolean): boolean => check(parts)
  );
};

const isPrivateIPv6 = (ip: string): boolean => {
  if (ip === '::1') return true;
  const expanded = ip.toLowerCase();
  return (
    expanded.startsWith('fe80') ||
    expanded.startsWith('fc') ||
    expanded.startsWith('fd')
  );
};

const isPrivateIP = (ip: string): boolean => {
  if (isValidIPv4(ip)) return isPrivateIPv4(ip);
  if (isValidIPv6(ip)) return isPrivateIPv6(ip);
  return false;
};

const validateIP = (uniqueIp: string): IIP => {
  try {
    if (!uniqueIp) return { isValid: false };
    if (isValidIPv4(uniqueIp)) return { isValid: true, ipVersion: 4 };
    if (isValidIPv6(uniqueIp)) return { isValid: true, ipVersion: 6 };
    return { isValid: false };
  } catch {
    return { isValid: false };
  }
};

export const validateIPs = (rawIp: string | string[]): IIP[] => {
  const initialIps = Array.isArray(rawIp) ? rawIp : rawIp.split(/[,\n\t ]+/);
  const uniqueIps = Array.from(
    new Set(
      initialIps
        .map((ip: string): string => ip.trim())
        .filter((ip: string): boolean => ip.length > 0)
    )
  );

  return uniqueIps.map((uniqueIp: string) => ({
    ipAddress: uniqueIp,
    ...validateIP(uniqueIp),
    isPrivate: isPrivateIP(uniqueIp)
  }));
};
