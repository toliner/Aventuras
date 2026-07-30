// Fingerprint SQL per .omo/plans/external-vault-access.md (Verification strategy); vault_tags has no updated_at (src-tauri/migrations/022_vault_tags.sql), so its arm uses MAX(created_at)+COUNT(*).
export const VAULT_FINGERPRINT_SQL =
  'SELECT (SELECT MAX(updated_at) FROM character_vault) AS c_max, (SELECT COUNT(*) FROM character_vault) AS c_n, (SELECT MAX(updated_at) FROM lorebook_vault) AS l_max, (SELECT COUNT(*) FROM lorebook_vault) AS l_n, (SELECT MAX(updated_at) FROM scenario_vault) AS s_max, (SELECT COUNT(*) FROM scenario_vault) AS s_n, (SELECT MAX(created_at) FROM vault_tags) AS t_max, (SELECT COUNT(*) FROM vault_tags) AS t_n'

export type VaultFingerprint = {
  c_max: number | null
  c_n: number
  l_max: number | null
  l_n: number
  s_max: number | null
  s_n: number
  t_max: number | null
  t_n: number
}

export function fingerprintChanged(prev: VaultFingerprint | null, next: VaultFingerprint): boolean {
  return (
    prev === null ||
    prev.c_max !== next.c_max ||
    prev.c_n !== next.c_n ||
    prev.l_max !== next.l_max ||
    prev.l_n !== next.l_n ||
    prev.s_max !== next.s_max ||
    prev.s_n !== next.s_n ||
    prev.t_max !== next.t_max ||
    prev.t_n !== next.t_n
  )
}

export type VaultModalFlags = {
  showCharForm: boolean
  editingCharacter: boolean
  editingLorebook: boolean
  editingScenarioId: boolean
  showVaultAssistant: boolean
  showDiscoveryModal: boolean
  showTagManager: boolean
  exportEntity: boolean
  importDialogOpen: boolean
  showCreatePackDialog: boolean
}

export function anyVaultModalOpen(flags: VaultModalFlags): boolean {
  return (
    flags.showCharForm ||
    flags.editingCharacter ||
    flags.editingLorebook ||
    flags.editingScenarioId ||
    flags.showVaultAssistant ||
    flags.showDiscoveryModal ||
    flags.showTagManager ||
    flags.exportEntity ||
    flags.importDialogOpen ||
    flags.showCreatePackDialog
  )
}
