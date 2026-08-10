// Vitest's Node 18 worker context does not expose the browser Web Crypto global that
// the Tauri WebView provides at runtime. Keep UUID-dependent stores/services testable.
if (!globalThis.crypto) {
  let nextTestUuid = 0
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      randomUUID: () => `00000000-0000-4000-8000-${String(nextTestUuid++).padStart(12, '0')}`,
    },
  })
}
