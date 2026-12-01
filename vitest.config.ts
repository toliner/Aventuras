import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

// No sveltekit() plugin: plain unit tests of TS logic stay fast. `#lib` resolves through the
// `imports` field in package.json.
export default defineConfig({
  plugins: [svelte({ configFile: false })],
  resolve: { conditions: ['browser'] },
  test: {
    environment: 'node',
    // `scripts/` for the release script's version arithmetic. Plain `.js`: not built.
    include: ['src/**/*.test.ts', 'scripts/**/*.test.js'],
  },
})
