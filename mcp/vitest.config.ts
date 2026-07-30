import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Hygiene launches nested repository gates and e2e launches compiled servers; parallel files contend with fixture migrations.
    fileParallelism: false,
    // Each fixture applies 35 migrations (~1.7s idle); 30s matches the server busy timeout without masking hangs.
    testTimeout: 30_000,
  },
})
