import { resolve } from 'node:path'
import { Worker } from 'node:worker_threads'

import { describe, expect, it } from 'vitest'

const mcpRoot = resolve(import.meta.dirname, '..')
const scriptPath = resolve(mcpRoot, 'scripts/hygiene-check.sh')
const expectedGateLines = [
  'GATE 1 mcp-tsc: exit 0',
  'GATE 2 mcp-lint: exit 0',
  'GATE 3 mcp-unit-tests: exit 0',
  'GATE 4 root-lint-mcp-boundary: exit 0',
  'GATE 5 root-check: exit 0',
  'GATE 6 root-vitest-boundary: exit 0',
  'GATE 7 prettier-mcp-dist-ignore: exit 0',
] as const

type HygieneWorkerMessage =
  | { readonly kind: 'success'; readonly transcript: string }
  | { readonly kind: 'failure'; readonly details: string }

const workerSource = `
const { execFileSync } = require('node:child_process')
const { parentPort, workerData } = require('node:worker_threads')
try {
  const transcript = execFileSync('bash', [workerData.scriptPath], {
    cwd: workerData.mcpRoot,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  })
  parentPort.postMessage({ kind: 'success', transcript })
} catch (error) {
  const details = error instanceof Error
    ? [error.message, error.stdout, error.stderr].filter((value) => typeof value === 'string').join('\\n')
    : String(error)
  parentPort.postMessage({
    kind: 'failure',
    details,
  })
}
`

function isHygieneWorkerMessage(value: unknown): value is HygieneWorkerMessage {
  if (typeof value !== 'object' || value === null || !('kind' in value)) {
    return false
  }
  if (value.kind === 'success' && 'transcript' in value) {
    return typeof value.transcript === 'string'
  }
  return value.kind === 'failure' && 'details' in value && typeof value.details === 'string'
}

function runHygieneScript(): Promise<string> {
  return new Promise((resolveTranscript, rejectTranscript) => {
    const worker = new Worker(workerSource, { eval: true, workerData: { mcpRoot, scriptPath } })
    let transcript: string | null = null
    let failure: string | null = null

    worker.once('message', (message: unknown) => {
      if (!isHygieneWorkerMessage(message)) {
        failure = 'Hygiene worker returned an invalid result.'
        return
      }
      if (message.kind === 'success') {
        transcript = message.transcript
        return
      }
      failure = message.details
    })
    worker.once('error', rejectTranscript)
    worker.once('exit', (code) => {
      if (failure !== null) {
        rejectTranscript(new Error(failure))
        return
      }
      if (code !== 0 || transcript === null) {
        rejectTranscript(new Error(`Hygiene worker exited ${code}.`))
        return
      }
      resolveTranscript(transcript)
    })
  })
}

describe('repository hygiene gates', () => {
  it(
    'records every repository gate as successful',
    async () => {
      // Given: the executable gate script and built MCP distribution.
      // When: all package and repository hygiene gates run in sequence.
      const transcript = await runHygieneScript()

      // Then: every recorded gate reports a zero exit status.
      process.stdout.write(transcript)
      for (const line of expectedGateLines) {
        expect(transcript).toContain(line)
      }
    },
    120_000,
  )
})
