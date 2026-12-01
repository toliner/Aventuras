// Fork releases must go to the same repository used by the in-app updater.
export const RELEASE_REPO = 'toliner/Aventuras'
export const RELEASE_REPO_URL = `https://github.com/${RELEASE_REPO}.git`

/**
 * `owner/name` for a GitHub remote URL, lowercased, or `null` if it is not one.
 *
 * Handles the forms git actually stores: `git@github.com:owner/name.git`,
 * `https://github.com/owner/name(.git)`, and `ssh://git@github.com/owner/name.git`.
 */
export function githubRepoPath(url) {
  const match = /github\.com[/:]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(String(url).trim())
  return match ? `${match[1]}/${match[2]}`.toLowerCase() : null
}

/**
 * Picks the release remote from the output of `git remote -v`.
 *
 * Returns `{ ref, label }`: `ref` is what to hand to git -- a remote name when one matched,
 * otherwise the fork’s HTTPS URL. `label` is for the console, because
 * printing a bare name like "upstream" would hide which repository is about to be released
 * to, and that is the one thing the operator most needs to see.
 *
 * Push URLs only: a remote can fetch and push to different places, and pushing is what
 * this is for.
 */
export function pickReleaseRemote(remoteVerbose) {
  for (const line of String(remoteVerbose ?? '').split('\n')) {
    const [name, url, kind] = line.trim().split(/\s+/)
    if (!name || !url || kind !== '(push)') continue
    if (githubRepoPath(url) === RELEASE_REPO.toLowerCase()) {
      return { ref: name, label: `${name} (${url})` }
    }
  }

  return { ref: RELEASE_REPO_URL, label: RELEASE_REPO_URL }
}
