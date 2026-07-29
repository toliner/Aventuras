import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { parseArgs, parseArgsInternal } from './config.js'
import {
  candidateDbPaths,
  darwinCandidates,
  linuxCandidates,
  resolveDbPath,
  win32Candidates,
} from './locate.js'

const environmentKeys = [
  'HOME',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'APPDATA',
  'LOCALAPPDATA',
  'AVENTURAS_DB',
] as const

type EnvironmentKey = (typeof environmentKeys)[number]

function restoreEnvironment(values: ReadonlyMap<EnvironmentKey, string | undefined>): void {
  for (const key of environmentKeys) {
    const value = values.get(key)
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
}

function createFakeDatabase(directory: string, name: string): string {
  const dbPath = join(directory, name)
  mkdirSync(dirname(dbPath), { recursive: true })
  writeFileSync(dbPath, randomBytes(4096))
  return dbPath
}

describe('database discovery', () => {
  let rootDirectory: string
  let environment: Map<EnvironmentKey, string | undefined>

  beforeEach(() => {
    rootDirectory = mkdtempSync(join(tmpdir(), 'aventuras-mcp-locate-'))
    environment = new Map(environmentKeys.map((key) => [key, process.env[key]]))
    process.env.HOME = join(rootDirectory, 'home')
    process.env.XDG_CONFIG_HOME = join(rootDirectory, 'config')
    process.env.XDG_DATA_HOME = join(rootDirectory, 'data')
    delete process.env.APPDATA
    delete process.env.LOCALAPPDATA
    delete process.env.AVENTURAS_DB
  })

  afterEach(() => {
    restoreEnvironment(environment)
    rmSync(rootDirectory, { recursive: true, force: true })
  })

  it('uses ordered platform locations when environment paths are injected', () => {
    // Given
    const appDirectory = 'com.karelian.aventura'
    const filename = 'aventura.db'
    const home = join(rootDirectory, 'home')
    const xdgConfig = join(rootDirectory, 'config')
    const xdgData = join(rootDirectory, 'data')

    // When
    const paths = candidateDbPaths()

    // Then
    if (process.platform === 'linux') {
      expect(paths).toEqual(linuxCandidates(home, xdgConfig, xdgData))
      expect(paths).toContain(join(xdgConfig, appDirectory, filename))
      expect(paths).toContain(join(home, '.config', appDirectory, filename))
      expect(paths).toContain(join(xdgData, appDirectory, filename))
      expect(paths).toContain(join(home, '.local', 'share', appDirectory, filename))
      return
    }

    if (process.platform === 'darwin') {
      expect(paths).toEqual(darwinCandidates(home))
      return
    }

    if (process.platform === 'win32') {
      expect(paths).toEqual(win32Candidates(process.env.APPDATA, process.env.LOCALAPPDATA))
      return
    }

    expect(paths).toEqual([])
  })

  it('selects an explicit flag before environment and auto-detected paths', () => {
    // Given
    const [autoDetectedPath] = candidateDbPaths()
    const autoPath = createFakeDatabase(dirname(autoDetectedPath), basename(autoDetectedPath))
    const environmentPath = createFakeDatabase(rootDirectory, 'environment.db')
    const explicitPath = createFakeDatabase(rootDirectory, 'explicit.db')
    process.env.AVENTURAS_DB = environmentPath

    // When
    const explicitArguments = parseArgs(['--db', explicitPath])
    const environmentArguments = parseArgs([])
    delete process.env.AVENTURAS_DB
    const autoArguments = parseArgs([])

    // Then
    expect(resolveDbPath(explicitArguments.db ?? process.env.AVENTURAS_DB)).toBe(explicitPath)
    process.env.AVENTURAS_DB = environmentPath
    expect(resolveDbPath(environmentArguments.db ?? process.env.AVENTURAS_DB)).toBe(environmentPath)
    delete process.env.AVENTURAS_DB
    expect(resolveDbPath(autoArguments.db ?? process.env.AVENTURAS_DB)).toBe(autoPath)
  })

  it('reports a missing database without creating candidate files or directories', () => {
    // Given
    const candidates = candidateDbPaths()
    const candidateDirectories = [...new Set(candidates.map(dirname))]
    for (const directory of candidateDirectories) {
      mkdirSync(directory, { recursive: true })
    }
    const before = new Map(
      candidateDirectories.map((directory) => [directory, readdirSync(directory)]),
    )

    // When
    let caught: unknown
    try {
      resolveDbPath()
    } catch (error) {
      caught = error
    }

    // Then
    expect(caught).toBeInstanceOf(Error)
    if (!(caught instanceof Error)) {
      throw new TypeError('Expected a database discovery error')
    }
    expect(caught.message).toMatch(/^No Aventuras vault database found\. Tried:/)
    for (const candidate of candidates) {
      expect(caught.message).toContain(candidate)
    }
    for (const directory of candidateDirectories) {
      expect(readdirSync(directory)).toEqual(before.get(directory))
      expect(existsSync(join(directory, 'aventura.db'))).toBe(false)
    }
  })

  it('returns a clean error for a directory override', () => {
    // Given
    const directoryOverride = join(rootDirectory, 'not-a-database')
    mkdirSync(directoryOverride)

    // When
    const resolve = (): string => resolveDbPath(directoryOverride)

    // Then
    expect(resolve).toThrow(directoryOverride)
  })

  it('returns an exit result for an unknown flag without ending the test process', () => {
    // Given
    const argv = ['--unknown']

    // When
    const result = parseArgsInternal(argv)

    // Then
    expect(result.kind).toBe('exit')
    if (result.kind === 'exit') {
      expect(result.exitCode).toBe(2)
    }
  })
})
