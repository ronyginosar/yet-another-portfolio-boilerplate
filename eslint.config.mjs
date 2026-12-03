// ESLint flat config (ESLint 9). `next lint` was removed in Next.js 16, so
// `npm run lint` calls ESLint directly with Next's recommended rules.
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import prettierConfig from 'eslint-config-prettier';

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  // Last, so formatting is left to Prettier.
  prettierConfig,
  {
    ignores: ['node_modules/**', '.next/**', 'out/**', 'next-env.d.ts', 'scripts/**'],
  },
];

export default eslintConfig;
