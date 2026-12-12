import { defineConfig } from 'drizzle-kit';
import { loadMonorepoEnv } from '../env/src/load.js';

loadMonorepoEnv();

export default defineConfig({
  schema: './src/schema/tables.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
});
