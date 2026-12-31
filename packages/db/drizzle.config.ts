import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  // Every schema file in every Module folder: drizzle-kit reads only the top
  // level of a folder (spec #1536).
  schema: './src/schema/**/*.ts',
  out: './src/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // From Varlock (the package scripts' development purpose) or the job
    // environment, never from a value file loaded here (ADR-0005).
    url: process.env.DATABASE_URL || '',
  },
});
