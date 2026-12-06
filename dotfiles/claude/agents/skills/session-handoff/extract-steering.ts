#!/usr/bin/env bun
/**
 * Print the human's own words from Claude Code session transcripts: typed
 * prompts, AskUserQuestion answers, and messages queued mid-turn. Subagent
 * hand-backs, task notifications and slash-command echoes are skipped, so the
 * output is steering, not chatter.
 *
 *   bun extract-steering.ts <session.jsonl | session-id>...
 *
 * A bare session id is looked up under both Claude homes, because sessions
 * move between ~/.claude and ~/.claude-home when one account hits its limit.
 * Output: one line per entry, `<timestamp>\t<kind>\t<text>`, oldest first.
 */
import { createReadStream, existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { argv, exit, stderr, stdout } from 'node:process'
import { createInterface } from 'node:readline'

const HOMES = ['.claude', '.claude-home'] as const
/** One entry longer than this is a paste, not steering; the head carries the ask. */
const MAX_TEXT_CHARS = 2_000
/** Bounds a runaway transcript; a month of one project held ~2,400 entries. */
const MAX_ENTRIES = 20_000

type Kind = 'typed' | 'answer' | 'queued'

interface Entry {
  readonly timestamp: string
  readonly kind: Kind
  readonly text: string
}

/** Text that reaches the transcript as a user turn but was not typed by the human. */
const NOT_HUMAN = [
  // Every harness wrapper is a tag: agent hand-backs, cross-session messages, command echoes, reminders.
  /^<[a-z][a-z-]*[ >]/,
  /^Another Claude session sent a message/,
  /^\[(Subagent hand-back|SYSTEM NOTIFICATION|Usage limit reached|Request interrupted|Cross-session)/,
  /^Background (agent|command) /,
  /^Caveat: /,
]
/** Tools whose `prompt` the agent writes for a later turn: when it fires it arrives as a user turn. */
const SCHEDULING_TOOLS = new Set(['CronCreate', 'ScheduleWakeup'])
/** A scheduled prompt is recognised by its opening words. */
const PROMPT_KEY_CHARS = 60
/** A queued message is written again when it is delivered; the copy follows within this many entries. */
const DUPLICATE_WINDOW = 6

const isHuman = (text: string): boolean =>
  text.trim() !== '' && !NOT_HUMAN.some((pattern) => pattern.test(text.trimStart()))

const clip = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= MAX_TEXT_CHARS ? flat : `${flat.slice(0, MAX_TEXT_CHARS)} […]`
}

function resolvePath(arg: string): string {
  if (arg.endsWith('.jsonl')) return arg
  for (const home of HOMES) {
    const projects = join(homedir(), home, 'projects')
    if (!existsSync(projects)) continue
    for (const project of readdirSync(projects)) {
      const candidate = join(projects, project, `${arg}.jsonl`)
      if (existsSync(candidate)) return candidate
    }
  }
  throw new Error(`no transcript named ${arg}.jsonl under ~/${HOMES.join(' or ~/')}/projects`)
}

interface Seen {
  readonly askIds: Set<string>
  readonly scheduled: Set<string>
}

const promptKey = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, PROMPT_KEY_CHARS)

/** Remember what the assistant asked and what it scheduled, so their echoes are told apart from the human. */
function noteAssistant(record: Record<string, unknown>, seen: Seen): void {
  const content = (record.message as { content?: unknown } | undefined)?.content
  if (!Array.isArray(content)) return
  for (const block of content) {
    if (typeof block !== 'object' || block === null) continue
    const b = block as { type?: unknown; name?: unknown; id?: unknown; input?: { prompt?: unknown } }
    if (b.type !== 'tool_use' || typeof b.name !== 'string') continue
    if (b.name === 'AskUserQuestion' && typeof b.id === 'string') seen.askIds.add(b.id)
    if (SCHEDULING_TOOLS.has(b.name) && typeof b.input?.prompt === 'string') seen.scheduled.add(promptKey(b.input.prompt))
  }
}

/** The entries one transcript line contributes; a line that is not JSON contributes none. */
function entriesOf(line: string, path: string, lineNumber: number, seen: Seen): readonly Entry[] {
  let record: unknown
  try {
    record = JSON.parse(line)
  } catch (error) {
    stderr.write(`skip ${path}:${lineNumber}: ${(error as Error).message}\n`)
    return []
  }
  if (typeof record !== 'object' || record === null) return []
  const r = record as Record<string, unknown>
  const timestamp = typeof r.timestamp === 'string' ? r.timestamp : ''
  if (r.type === 'assistant') {
    noteAssistant(r, seen)
    return []
  }
  const human = (text: string): boolean => isHuman(text) && !seen.scheduled.has(promptKey(text))

  if (r.type === 'queue-operation' && r.operation === 'enqueue' && typeof r.content === 'string') {
    return human(r.content) ? [{ timestamp, kind: 'queued', text: clip(r.content) }] : []
  }
  if (r.type !== 'user' || r.isSidechain === true) return []
  const message = r.message as { content?: unknown } | undefined
  const content = message?.content
  if (typeof content === 'string') {
    return human(content) ? [{ timestamp, kind: 'typed', text: clip(content) }] : []
  }
  if (!Array.isArray(content)) return []
  return content.flatMap((block: unknown): Entry[] => {
    if (typeof block !== 'object' || block === null) return []
    const b = block as Record<string, unknown>
    if (b.type === 'text' && typeof b.text === 'string' && human(b.text)) {
      return [{ timestamp, kind: 'typed', text: clip(b.text) }]
    }
    const result = typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? '')
    // Only the result of an AskUserQuestion call is an answer; the phrase alone also appears in files and logs.
    if (b.type === 'tool_result' && typeof b.tool_use_id === 'string' && seen.askIds.has(b.tool_use_id)) {
      return [{ timestamp, kind: 'answer', text: clip(result) }]
    }
    return []
  })
}

async function readTranscript(path: string, sink: Entry[], scheduled: Set<string>): Promise<void> {
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity })
  const seen: Seen = { askIds: new Set(), scheduled }
  let lineNumber = 0
  for await (const line of lines) {
    lineNumber += 1
    for (const entry of entriesOf(line, path, lineNumber, seen)) {
      const recent = sink.slice(-DUPLICATE_WINDOW)
      if (entry.kind === 'typed' && recent.some((e) => e.kind === 'queued' && e.text === entry.text)) continue
      if (sink.length >= MAX_ENTRIES) {
        throw new Error(`more than ${MAX_ENTRIES} entries; pass fewer transcripts`)
      }
      sink.push(entry)
    }
  }
}

async function main(args: readonly string[]): Promise<void> {
  if (args.length === 0) {
    throw new Error('usage: bun extract-steering.ts <session.jsonl | session-id>...')
  }
  const entries: Entry[] = []
  // Oldest transcript first, so a prompt is known before the session in which it fires.
  const scheduled = new Set<string>()
  for (const arg of args) await readTranscript(resolvePath(arg), entries, scheduled)
  entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp))
  for (const e of entries) stdout.write(`${e.timestamp}\t${e.kind}\t${e.text}\n`)
}

main(argv.slice(2)).catch((error: unknown) => {
  stderr.write(`extract-steering: ${error instanceof Error ? error.message : String(error)}\n`)
  exit(1)
})
