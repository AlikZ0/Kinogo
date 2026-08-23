import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    globals: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    pool: 'forks',
    // A single fork keeps the shared test schema free of cross-file races.
    poolOptions: { forks: { singleFork: true } },
    globalSetup: ['tests/globalSetup.ts'],
    sequence: { concurrent: false },
  },
})
