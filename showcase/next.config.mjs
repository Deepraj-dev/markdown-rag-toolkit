import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
  outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
  distDir: 'dist',
  trailingSlash: true,
  devIndicators: false,
};

export default config;
