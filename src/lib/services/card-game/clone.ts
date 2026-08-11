/**
 * Card state is persisted as JSON and may be wrapped in a Svelte reactive Proxy in the UI.
 * structuredClone rejects Proxy objects, so copy through the same JSON boundary used by storage.
 */
export function cloneCardData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
