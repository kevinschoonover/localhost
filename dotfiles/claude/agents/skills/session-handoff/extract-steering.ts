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
  /^<(command-|local-command|system-reminder|task-notification)/,
  /^Another Claude session sent a message/,
  /^\[Subagent hand-back\]/,
  /^\[SYSTEM NOTIFICATION/,
  /^Caveat: /,
]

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

/** The entries one transcript line contributes; a line that is not JSON contributes none. */
function entriesOf(line: string, path: string, lineNumber: number): readonly Entry[] {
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

  if (r.type === 'queue-operation' && r.operation === 'enqueue' && typeof r.content === 'string') {
    return isHuman(r.content) ? [{ timestamp, kind: 'queued', text: clip(r.content) }] : []
  }
  if (r.type !== 'user' || r.isSidechain === true) return []
  const message = r.message as { content?: unknown } | undefined
  const content = message?.content
  if (typeof content === 'string') {
    return isHuman(content) ? [{ timestamp, kind: 'typed', text: clip(content) }] : []
  }
  if (!Array.isArray(content)) return []
  return content.flatMap((block: unknown): Entry[] => {
    if (typeof block !== 'object' || block === null) return []
    const b = block as Record<string, unknown>
    if (b.type === 'text' && typeof b.text === 'string' && isHuman(b.text)) {
      return [{ timestamp, kind: 'typed', text: clip(b.text) }]
    }
    const result = typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? '')
    if (b.type === 'tool_result' && result.includes('The user answered')) {
      return [{ timestamp, kind: 'answer', text: clip(result) }]
    }
    return []
  })
}

async function readTranscript(path: string, sink: Entry[]): Promise<void> {
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity })
  let lineNumber = 0
  for await (const line of lines) {
    lineNumber += 1
    for (const entry of entriesOf(line, path, lineNumber)) {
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
  for (const arg of args) await readTranscript(resolvePath(arg), entries)
  entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp))
  for (const e of entries) stdout.write(`${e.timestamp}\t${e.kind}\t${e.text}\n`)
}

main(argv.slice(2)).catch((error: unknown) => {
  stderr.write(`extract-steering: ${error instanceof Error ? error.message : String(error)}\n`)
  exit(1)
})
