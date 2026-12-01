import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    // Automatically clean up after each test to ensure isolation
    clearMocks: true,
    restoreMocks: true,
    // Ensure tests run sequentially to avoid database conflicts
    pool: 'threads',
    poolOptions: {
      threads: {
        singleThread: true
      }
    },
    projects: [
      {
        // Plain functions: no database, no HTTP. Runs in well under a second.
        extends: true,
        test: {
          name: 'unit',
          include: ['src/test/unit/**/*.test.ts'],
        },
      },
      {
        // Real requests against the test database. The global setup (schema reset)
        // only runs when at least one of these files is selected.
        extends: true,
        test: {
          name: 'integration',
          include: ['src/test/**/*.test.ts'],
          exclude: ['src/test/unit/**'],
          globalSetup: ['./src/test/setup/setup.ts'],
        },
      },
    ],
  },
})
