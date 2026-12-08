import { FlatCompat } from '@eslint/eslintrc';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  { ignores: ['.next/', 'build/', 'dist/'] },
  ...compat.extends('next/typescript'),
  ...compat.extends('next/core-web-vitals').map((config) => ({
    ...config,
    ignores: ['demc-express/**', ...(config.ignores ?? [])]
  })),
  ...compat.extends('prettier')
];

export default eslintConfig;
