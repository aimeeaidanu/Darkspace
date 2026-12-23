import { defineConfig } from 'vitest/config';

// Purdue's timezone, so tests about local midnights mean the same thing everywhere.
export default defineConfig({ test: { env: { TZ: 'America/Indiana/Indianapolis' } } });
