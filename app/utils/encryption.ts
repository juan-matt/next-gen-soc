import CryptoJS from 'crypto-js';

const SECRET_KEY = process.env.ENCRYPT_KEY!;

export const encrypt = (token: string): string => {
  const encrypted: string = CryptoJS.AES.encrypt(token, SECRET_KEY).toString();
  return Buffer.from(encrypted).toString('base64');
};

export const decrypt = (encrypted: string): string => {
  const decrypted: string = Buffer.from(encrypted, 'base64').toString('utf8');
  const bytes = CryptoJS.AES.decrypt(decrypted, SECRET_KEY);
  return bytes.toString(CryptoJS.enc.Utf8);
};
