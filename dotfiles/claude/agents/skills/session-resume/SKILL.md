---
name: session-resume
description: Resume work from a handoff written by session-handoff. Use when asked to resume, continue, or pick up where a session or the other Claude home left off.
---

The baton is a claim about the world when it was written; git, the process table and the human are the world now. Resume by checking the claim, then continuing.

## Steps

1. **Find the baton.** The path the human gave; otherwise `/home/kschoon/.claude/handoffs/<repo>/LATEST.md` (the SessionStart hook names it). Read it whole. Done when you hold the goal, State, In flight, Next, Open questions and Steering.
2. **Check State and In flight against the world.** For each branch: `git log -1 <branch>` matches the SHA? Each worktree exists? Each pid (`ps -p`) or task still running? Each PR's state (`gh pr view`)? Where the world differs, the world wins: say what moved and adjust Next. Done when every State and In-flight line is marked confirmed or changed.
3. **Ask the Open questions** with AskUserQuestion, all in one call, before starting work they gate.
4. **Load the steering.** Read the repo's ruling record (`docs/RULINGS.md` when present) and the baton's Steering section; a "not yet recorded" decision gets recorded now, as session-handoff step 3 describes.
5. **Continue with Next**, in order, holding each step to its completion criterion.
