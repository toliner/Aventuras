import { describe, expect, it } from 'vitest'
import {
  anyVaultModalOpen,
  fingerprintChanged,
  type VaultFingerprint,
  type VaultModalFlags,
} from './vaultSyncPoller'

const baselineFingerprint: VaultFingerprint = {
  c_max: 100,
  c_n: 2,
  l_max: 200,
  l_n: 3,
  s_max: 300,
  s_n: 4,
  t_max: 400,
  t_n: 5,
}

const allModalsClosed: VaultModalFlags = {
  showCharForm: false,
  editingCharacter: false,
  editingLorebook: false,
  editingScenarioId: false,
  showVaultAssistant: false,
  showDiscoveryModal: false,
  showTagManager: false,
  exportEntity: false,
  importDialogOpen: false,
  showCreatePackDialog: false,
}

const fingerprintChangeCases = [
  ['character maximum changes', { ...baselineFingerprint, c_max: 101 }],
  ['character count drops while maximum is unchanged', { ...baselineFingerprint, c_n: 1 }],
  ['lorebook maximum changes', { ...baselineFingerprint, l_max: 201 }],
  ['lorebook count changes', { ...baselineFingerprint, l_n: 4 }],
  ['scenario maximum changes', { ...baselineFingerprint, s_max: 301 }],
  ['scenario count changes', { ...baselineFingerprint, s_n: 5 }],
  ['tag maximum changes', { ...baselineFingerprint, t_max: 401 }],
  ['tag count changes', { ...baselineFingerprint, t_n: 6 }],
] satisfies readonly [string, VaultFingerprint][]

const individuallyOpenModalCases = [
  ['showCharForm', { ...allModalsClosed, showCharForm: true }],
  ['editingCharacter', { ...allModalsClosed, editingCharacter: true }],
  ['editingLorebook', { ...allModalsClosed, editingLorebook: true }],
  ['editingScenarioId', { ...allModalsClosed, editingScenarioId: true }],
  ['showVaultAssistant', { ...allModalsClosed, showVaultAssistant: true }],
  ['showDiscoveryModal', { ...allModalsClosed, showDiscoveryModal: true }],
  ['showTagManager', { ...allModalsClosed, showTagManager: true }],
  ['exportEntity', { ...allModalsClosed, exportEntity: true }],
  ['importDialogOpen', { ...allModalsClosed, importDialogOpen: true }],
  ['showCreatePackDialog', { ...allModalsClosed, showCreatePackDialog: true }],
] satisfies readonly [string, VaultModalFlags][]

describe('fingerprintChanged', () => {
  it('returns true when there is no previous fingerprint', () => {
    expect(fingerprintChanged(null, baselineFingerprint)).toBe(true)
  })

  it('returns false when the fingerprints are identical', () => {
    expect(fingerprintChanged(baselineFingerprint, baselineFingerprint)).toBe(false)
  })

  for (const [caseName, nextFingerprint] of fingerprintChangeCases) {
    it(`returns true when ${caseName}`, () => {
      expect(fingerprintChanged(baselineFingerprint, nextFingerprint)).toBe(true)
    })
  }

  it('returns true when tag insertion is the only change', () => {
    const nextFingerprint: VaultFingerprint = {
      ...baselineFingerprint,
      t_max: 401,
      t_n: 6,
    }

    expect(fingerprintChanged(baselineFingerprint, nextFingerprint)).toBe(true)
  })
})

describe('anyVaultModalOpen', () => {
  it('returns false when every modal is closed', () => {
    expect(anyVaultModalOpen(allModalsClosed)).toBe(false)
  })

  for (const [flagName, modalFlags] of individuallyOpenModalCases) {
    it(`returns true when only ${flagName} is open`, () => {
      expect(anyVaultModalOpen(modalFlags)).toBe(true)
    })
  }
})
