export type ParsedArgs = {
  readonly db?: string
  readonly readOnly: boolean
  readonly help: boolean
  readonly version: boolean
}

export type ParseArgsResult =
  | { readonly kind: 'success'; readonly value: ParsedArgs }
  | { readonly kind: 'exit'; readonly exitCode: 2; readonly message: string }

const usage = `Usage: aventuras-mcp [options]

Options:
  --db <path>   Path to the Aventuras SQLite database
  --read-only   Disable write tools
  --help        Show this help message
  --version     Show the version

Environment:
  AVENTURAS_DB  Path to the Aventuras SQLite database`

function exitResult(message: string): ParseArgsResult {
  return { kind: 'exit', exitCode: 2, message }
}

/**
 * Pure parser seam for tests. `parseArgs` is the process boundary that reports
 * the exit result to stderr and terminates; this function never exits.
 */
export function parseArgsInternal(argv: readonly string[]): ParseArgsResult {
  let explicitDb: string | undefined
  let readOnly = false
  let help = false
  let version = false

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]

    if (argument === '--db') {
      const dbPath = argv[index + 1]
      if (dbPath === undefined || dbPath.startsWith('--')) {
        return exitResult('Missing value for --db')
      }
      explicitDb = dbPath
      index += 1
      continue
    }

    if (argument === '--read-only') {
      readOnly = true
      continue
    }

    if (argument === '--help') {
      help = true
      continue
    }

    if (argument === '--version') {
      version = true
      continue
    }

    return exitResult(`Unknown option: ${argument}`)
  }

  const environmentDb = process.env.AVENTURAS_DB
  const db = explicitDb ?? (environmentDb === '' ? undefined : environmentDb)
  return {
    kind: 'success',
    value: {
      ...(db === undefined ? {} : { db }),
      readOnly,
      help,
      version,
    },
  }
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const result = parseArgsInternal(argv)
  if (result.kind === 'exit') {
    console.error(result.message)
    process.exit(result.exitCode)
  }

  if (result.value.help) {
    console.error(usage)
    process.exit(0)
  }

  if (result.value.version) {
    console.error('aventuras-mcp 0.1.0')
    process.exit(0)
  }

  return result.value
}
