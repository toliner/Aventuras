export class ToolInputError extends Error {
  readonly name = 'ToolInputError'

  constructor(message: string) {
    super(message)
  }
}

export class VaultDataError extends Error {
  readonly name = 'VaultDataError'

  constructor(
    readonly entity: string,
    readonly entityId: string,
    readonly column: string,
    cause: unknown,
  ) {
    super(
      `Vault ${entity} ${entityId} contains invalid JSON in ${column}. Repair the stored value before retrying.`,
      { cause },
    )
  }
}
