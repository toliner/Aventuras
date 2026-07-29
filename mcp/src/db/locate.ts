import { existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const appDirectory = 'com.karelian.aventura'
const databaseFilename = 'aventura.db'

export class InvalidDatabasePathError extends Error {
  readonly name = 'InvalidDatabasePathError'

  constructor(readonly dbPath: string) {
    super(`Aventuras database path is not a file: ${dbPath}`)
  }
}

export class DatabaseNotFoundError extends Error {
  readonly name = 'DatabaseNotFoundError'

  constructor(readonly paths: readonly string[]) {
    super(
      `No Aventuras vault database found. Tried:\n${paths.join(
        '\n',
      )}\nUse --db <path> or set AVENTURAS_DB to the database path.`,
    )
  }
}

function databasePath(root: string | undefined, segments: readonly string[]): string | undefined {
  if (root === undefined) {
    return undefined
  }
  return join(root, ...segments, appDirectory, databaseFilename)
}

function uniquePaths(paths: readonly (string | undefined)[]): string[] {
  return [...new Set(paths.filter((path): path is string => path !== undefined))]
}

export function linuxCandidates(
  home: string | undefined,
  xdgConfig: string | undefined,
  xdgData: string | undefined,
): string[] {
  return uniquePaths([
    databasePath(xdgConfig, []),
    databasePath(home, ['.config']),
    databasePath(xdgData, []),
    databasePath(home, ['.local', 'share']),
  ])
}

export function darwinCandidates(home: string | undefined): string[] {
  return uniquePaths([databasePath(home, ['Library', 'Application Support'])])
}

export function win32Candidates(
  appData: string | undefined,
  localAppData: string | undefined,
): string[] {
  return uniquePaths([databasePath(appData, []), databasePath(localAppData, [])])
}

export function candidateDbPaths(): string[] {
  const home = process.env.HOME ?? homedir()

  if (process.platform === 'linux') {
    return linuxCandidates(home, process.env.XDG_CONFIG_HOME, process.env.XDG_DATA_HOME)
  }

  if (process.platform === 'darwin') {
    return darwinCandidates(home)
  }

  if (process.platform === 'win32') {
    return win32Candidates(process.env.APPDATA, process.env.LOCALAPPDATA)
  }

  return []
}

function isNonEmptyFile(dbPath: string): boolean {
  return existsSync(dbPath) && statSync(dbPath).isFile() && statSync(dbPath).size > 0
}

export function resolveDbPath(override?: string): string {
  if (override !== undefined) {
    if (existsSync(override)) {
      if (!statSync(override).isFile()) {
        throw new InvalidDatabasePathError(override)
      }
      return override
    }

    const fallback = candidateDbPaths().find(isNonEmptyFile)
    if (fallback !== undefined) {
      return fallback
    }
    throw new DatabaseNotFoundError([override, ...candidateDbPaths()])
  }

  const candidate = candidateDbPaths().find(isNonEmptyFile)
  if (candidate !== undefined) {
    return candidate
  }

  throw new DatabaseNotFoundError(candidateDbPaths())
}
