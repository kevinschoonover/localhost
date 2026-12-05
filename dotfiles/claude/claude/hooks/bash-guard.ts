/**
 * PreToolUse hook for Bash: refuse two command shapes that cost the most
 * avoidable time in a month of agent logs (2026-11), naming the tool to use.
 *
 * - A foreground poll loop (`until/while … sleep`, a `pgrep` wait): ~4,160
 *   minutes of blocked turns; subagent sleep loops failed 41% of the time.
 * - A file write through `cat >` / `cat <<EOF >`: failed 31% of the time on
 *   quoting, against ~1.5% for the Write and Edit tools.
 *
 * Any error reading the event allows the command: this guard steers, it is not
 * a security boundary, and a broken guard must not stop all shell work.
 */
import { readFileSync } from 'node:fs'
import { stderr, stdout } from 'node:process'

interface Refusal {
  /** A wait blocks a turn only in the foreground; a write is refused either way. */
  readonly kind: 'wait' | 'write'
  readonly pattern: RegExp
  readonly reason: string
}

const REFUSALS: readonly Refusal[] = [
  {
    kind: 'wait',
    pattern: /\b(?:until|while)\b[^\n]*?(?:;|\n)\s*do\b[\s\S]*?\bsleep\s+[\d.$]/,
    reason:
      'Foreground poll loop refused. Start the long command with run_in_background: true and wait for its exit notification, or use the Monitor tool with an until-condition.',
  },
  {
    kind: 'wait',
    pattern: /\bpgrep\b[\s\S]*?\bsleep\s+[\d.$]|\bsleep\s+[\d.$][\s\S]*?\bpgrep\b/,
    reason:
      'pgrep wait refused. Wait for the background command’s own exit notification (run_in_background: true), or use the Monitor tool.',
  },
  {
    kind: 'write',
    pattern: /\bcat\s+(?:<<-?\s*['"]?\w+['"]?\s*)?>>?\s*(?!\/dev\/)[^\s&|;]/,
    reason:
      'File write through cat refused. Use the Write tool for a new file or Edit for a change; for many files, a script in the project language.',
  },
]

interface BashEvent {
  readonly tool_input?: { readonly command?: unknown; readonly run_in_background?: unknown }
}

function decide(event: BashEvent): string | null {
  const command = event.tool_input?.command
  if (typeof command !== 'string') return null
  // A backgrounded command blocks no turn, so a wait inside it is fine.
  const background = event.tool_input?.run_in_background === true
  for (const refusal of REFUSALS) {
    if (refusal.kind === 'wait' && background) continue
    if (refusal.pattern.test(command)) return refusal.reason
  }
  return null
}

try {
  const event = JSON.parse(readFileSync(0, 'utf8')) as BashEvent
  const reason = decide(event)
  if (reason !== null) {
    stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      }),
    )
  }
} catch (error) {
  stderr.write(`bash-guard: allowed after a read error: ${error instanceof Error ? error.message : String(error)}\n`)
}
