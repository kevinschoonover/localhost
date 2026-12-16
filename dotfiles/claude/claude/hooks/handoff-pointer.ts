/**
 * SessionStart hook: name the newest session-handoff baton for this repo, so a
 * fresh session finds it without being told (the human typed ~124 "resume …"
 * prompts in one month). Prints nothing outside a git repo or when none exists.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { stderr, stdout } from 'node:process'

const GIT_TIMEOUT_MS = 2_000

function repoName(cwd: string): string | null {
  try {
    const commonDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd,
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return basename(dirname(commonDir))
  } catch {
    // Not a git repository: there is no baton to name, which is not an error.
    return null
  }
}

try {
  const event = JSON.parse(readFileSync(0, 'utf8')) as { readonly cwd?: unknown }
  const cwd = typeof event.cwd === 'string' ? event.cwd : process.cwd()
  const repo = repoName(cwd)
  const latest = repo === null ? null : join(homedir(), '.claude', 'handoffs', repo, 'LATEST.md')
  if (latest !== null && existsSync(latest)) {
    const baton = realpathSync(latest)
    const written = statSync(baton).mtime.toISOString()
    stdout.write(`Latest handoff for ${repo}: ${baton} (written ${written}). Resume with /session-resume.\n`)
  }
} catch (error) {
  stderr.write(`handoff-pointer: ${error instanceof Error ? error.message : String(error)}\n`)
}
