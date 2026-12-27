import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const limits = {
  'max-lines': ['error', 300],
  'max-lines-per-function': ['error', 80],
  'max-depth': ['error', 4],
  'max-params': ['error', 4],
};

export default tseslint.config(
  { ignores: ['dist'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { rules: limits },
  { files: ['test/**', 'e2e/**'], rules: { 'max-lines-per-function': 'off' } },
);
