import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/infra/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url:
      process.env.SQLITE_FILE_PATH ??
      './app-state/local/data/fishingfarm.sqlite',
  },
});
