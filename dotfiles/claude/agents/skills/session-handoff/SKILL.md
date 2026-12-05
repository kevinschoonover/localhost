---
name: session-handoff
description: Write the durable handoff a later session resumes from. Use when asked to create a handoff, before a /clear, before a usage limit, or when a long run must continue in another session or Claude home.
---

A handoff is the **baton**: the one file a cold session reads to continue. It lives at a fixed place, says only what the repo, git and the docs cannot, and every path in it is absolute.

## Steps

1. **Settle the live work.** List background shells, running agents and worktrees this session started. Stop what is finished or orphaned; what must keep running goes in the baton with how to check on it (pid, task, worktree path). Done when nothing is running that the baton does not name.
2. **Recover the human's steering.** For a session longer than an hour, or one resumed after a /clear or usage limit, run `bun /home/kschoon/.agents/skills/session-handoff/extract-steering.ts <session-id>...` over this session and any session it resumed from. It prints typed prompts, AskUserQuestion answers and mid-turn queued messages from both Claude homes. Done when every decision the human made is either recorded in the repo or listed in the baton's Steering section.
3. **Record each decision where it applies.** A decision that steers future work changes the code, test or doc it governs (a why-comment at the code, the repo's UX, terms or standards doc), in a commit whose body quotes the human's words. Write the rule in plain words, never as a ruling ID. The baton links the commit, so the decision outlives the handoff.
4. **Write the baton** at `/home/kschoon/.claude/handoffs/<repo>/HANDOFF-<YYYY-MM-DDTHHMMZ>.md`, where `<repo>` is the basename of the main checkout (`basename "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"`) and the stamp comes from `date -u +%Y-%m-%dT%H%MZ`. Use the template below. Point at specs, commits, PRs and docs by absolute path or URL rather than restating them. Keep it under about 8 KB; a longer baton means work is not yet recorded where it belongs.
5. **Move the pointer**: `ln -sfn <baton> /home/kschoon/.claude/handoffs/<repo>/LATEST.md`. A SessionStart hook prints it to the next session in that repo.
6. **Tell the human** the baton's absolute path and the one-line command to resume: `/session-resume` (or `/session-resume <path>`).

## Template

```markdown
# <goal in one line>
Written <UTC stamp> by <home: ~/.claude or ~/.claude-home>, session <id>.

## State
Branch, head SHA, worktree (absolute path), open PRs (URL), what is pushed.

## Done
Each item with its evidence: commit SHA, test command and result, capture path.

## In flight
Each running shell/agent/worktree: what it does, how to check it, what to do when it ends.

## Next
Ordered steps, each ending on a checkable completion criterion.

## Open questions
Questions for the human, worded to stand alone; the resuming session asks them first.

## Steering
The human's decisions this session, quoted and dated, each marked "recorded in <file>" or "not yet recorded".
```
