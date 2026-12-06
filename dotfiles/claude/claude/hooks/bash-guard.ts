/**
 * PreToolUse hook for Bash: refuse a foreground poll loop (`until/while …
 * sleep`, a `pgrep` wait), naming the tool to use. In a month of agent logs
 * (2026-11) these held turns for 48.7 h and cost 7,655 API calls.
 *
 * `cat >` writes are deliberately not refused: 97% of their failures were the
 * worktree-isolation check, not quoting, and a refusal would have blocked about
 * 5,419 working commands a month.
 *
 * Any error reading the event allows the command: this guard steers, it is not
 * a security boundary, and a broken guard must not stop all shell work.
 */
import { readFileSync } from 'node:fs'
import { stderr, stdout } from 'node:process'

interface Refusal {
  readonly pattern: RegExp
  readonly reason: string
}

const REFUSALS: readonly Refusal[] = [
  {
    pattern: /\b(?:until|while)\b[^\n]*?(?:;|\n)\s*do\b[\s\S]*?\bsleep\s+[\d.$]/,
    reason:
      'Foreground poll loop refused. Start the long command with run_in_background: true and wait for its exit notification, or use the Monitor tool with an until-condition.',
  },
  {
    pattern: /\bpgrep\b[\s\S]*?\bsleep\s+[\d.$]|\bsleep\s+[\d.$][\s\S]*?\bpgrep\b/,
    reason:
      'pgrep wait refused. Wait for the background command’s own exit notification (run_in_background: true), or use the Monitor tool.',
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
  if (background) return null
  for (const refusal of REFUSALS) {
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
