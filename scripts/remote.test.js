import { describe, it, expect } from 'vitest'
import { githubRepoPath, pickReleaseRemote, RELEASE_REPO_URL } from './remote.js'

describe('githubRepoPath', () => {
  it.each([
    ['git@github.com:AventurasTeam/Aventuras.git', 'aventurasteam/aventuras'],
    ['https://github.com/AventurasTeam/Aventuras.git', 'aventurasteam/aventuras'],
    ['https://github.com/AventurasTeam/Aventuras', 'aventurasteam/aventuras'],
    ['https://github.com/AventurasTeam/Aventuras/', 'aventurasteam/aventuras'],
    ['ssh://git@github.com/AventurasTeam/Aventuras.git', 'aventurasteam/aventuras'],
  ])('reads %o', (url, expected) => {
    expect(githubRepoPath(url)).toBe(expected)
  })

  it('lowercases, so a differently-cased remote still matches', () => {
    expect(githubRepoPath('git@github.com:AVENTURASTEAM/AVENTURAS.git')).toBe(
      'aventurasteam/aventuras',
    )
  })

  it.each(['', 'not a url', 'git@gitlab.com:AventurasTeam/Aventuras.git'])(
    'returns null for %o',
    (url) => {
      expect(githubRepoPath(url)).toBeNull()
    },
  )
})

const line = (name, url, kind) => `${name}\t${url} (${kind})`

describe('pickReleaseRemote', () => {
  it('uses the fork even when the upstream push remote is configured first', () => {
    const out = [
      line('upstream', 'git@github.com:AventurasTeam/Aventuras.git', 'push'),
      line('fork', 'git@github.com:toliner/Aventuras.git', 'fetch'),
      line('fork', 'git@github.com:toliner/Aventuras.git', 'push'),
    ].join('\n')

    expect(pickReleaseRemote(out)).toEqual({
      ref: 'fork',
      label: 'fork (git@github.com:toliner/Aventuras.git)',
    })
  })

  it('ignores a remote that only fetches the fork', () => {
    const out = [
      line('mirror', 'git@github.com:toliner/Aventuras.git', 'fetch'),
      line('mirror', 'git@github.com:AventurasTeam/Aventuras.git', 'push'),
    ].join('\n')

    expect(pickReleaseRemote(out).ref).toBe(RELEASE_REPO_URL)
    expect(RELEASE_REPO_URL).toBe('https://github.com/toliner/Aventuras.git')
  })

  it.each(['', null, undefined])('falls back to the fork URL for %o', (input) => {
    expect(pickReleaseRemote(input).ref).toBe(RELEASE_REPO_URL)
  })
})
