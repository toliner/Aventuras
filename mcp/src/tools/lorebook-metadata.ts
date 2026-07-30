import { stampCreate, stampUpdate } from '../domain/repositories.js'
import type { EntryType, VaultLorebookMetadata } from '../domain/types.js'

const zeroEntryBreakdown: Readonly<Record<EntryType, number>> = {
  character: 0,
  location: 0,
  item: 0,
  faction: 0,
  concept: 0,
  event: 0,
}

function emptyLorebookMetadata(): VaultLorebookMetadata {
  return {
    format: 'aventura',
    totalEntries: 0,
    entryBreakdown: { ...zeroEntryBreakdown },
  }
}

export function createLorebookMetadata(): VaultLorebookMetadata {
  return { ...emptyLorebookMetadata(), ...stampCreate(undefined) }
}

export function mergeProvenanceMetadata(
  existing: Record<string, unknown> | null,
  providedMetadata: Record<string, unknown>,
): Record<string, unknown> {
  const mergedMetadata = { ...(existing ?? {}), ...providedMetadata }
  return { ...mergedMetadata, ...stampUpdate(mergedMetadata) }
}

export function updateLorebookMetadata(
  existing: VaultLorebookMetadata | null,
  providedMetadata: Record<string, unknown>,
): VaultLorebookMetadata {
  // The app database permits arbitrary metadata JSON, so this is the typed boundary.
  return mergeProvenanceMetadata(
    existing ?? emptyLorebookMetadata(),
    providedMetadata,
  ) as VaultLorebookMetadata
}
