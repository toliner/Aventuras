import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// Deliberately does NOT use the sveltekit() plugin: these are plain unit tests of TS logic, and
// pulling in the full SvelteKit pipeline would make them slow to run and easy to break. Only the
// $lib alias is needed, so it is resolved by hand.
// The lightweight svelte() plugin is enabled so rune stores (*.svelte.ts with $state/$derived)
// are importable in tests; suites that mock rune stores are unaffected by it.
export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: {
      $lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
    },
    // Required for real-DOM component tests (e.g. the OpeningStep harness under happy-dom): resolve
    // `svelte` to its browser/client entry so .svelte components compile for client `mount()` instead
    // of SSR. This is the canonical Svelte+Vitest setup (https://svelte.dev/docs/svelte/testing) and
    // only affects test runs — this file is vitest-only, never the app build (that uses vite.config.js).
    conditions: ['browser'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
})
