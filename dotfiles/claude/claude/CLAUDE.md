# Working agreement

Kevin — senior engineer at CrowdHealth (healthcare; assume PHI is near). Primary stack TypeScript/Node and Rails; NixOS.

## Code

- **Simple, type-safe, debuggable** — in that order, every time. Simplicity is the hardest revision, not the first attempt.
- **Handle every error.** No empty catch, no swallowed rejection, no floating promise. Rethrow with context or handle it.
- **Bound everything** — every loop, retry, queue, and pagination carries an explicit limit. No unbounded `while`.
- **Enforce constraints with types, not comments.** No magic numbers or strings. A type assertion is not validation.
- **Zero technical debt.** Solve it now; the second chance may not come.
- **Comments say why, not what.**

## Tests

**Test time is velocity.** Every test is paid for on every later change, locally and in CI. Left alone, tests grow 1:1 with code until the suite slows all work. The goal is the most regression protection per second of test time: thorough where a break would hurt, absent where it would not.

**Test the important seams thoroughly:** contracts, domain rules, boundaries (trust, PHI, persistence), important internal API shapes, and external API shapes. A change to a seam ships tests for **valid input, invalid input, and valid-becoming-invalid**: the boundary and the transition across it. A happy-path-only test does not count as a test. Every bug fix starts with a failing test that reproduces it.

**Keep everything else cheap or untested:**
- Do not test implementation details, incidental wording or markup, or what the type checker and linter already prevent.
- Test-only tooling and dev harnesses get no tests unless they guard live writes, sensitive data, or a false-green.
- When a change makes a test redundant, delete or merge it in the same change.
- Run only what a change can affect while iterating; run everything before merge.

Use `/tdd` at pre-agreed seams; confirm all the seams in one question, not one per test.

The full TigerStyle spec is at `~/.claude/skills/babysit/TIGERSTYLE.md`. It is a **review** artifact — do not read it during implementation; `/implement-tigerstyle` carries the write-time subset.

## Evidence

**Ground every claim in an artifact the code actually produced.** "It works", "the flow is correct", "this should handle X" are claims, not evidence — mine as much as a subagent's. Run the thing and show what came back.

- **Web UI** — drive it (Playwright/Cypress if the repo has a harness, else the `run` skill + `claude-in-chrome`) and capture the real screens, including the error and empty states the change creates. Not a description of what the screen would show. Then look at every capture yourself and judge it against what was asked — a capture nobody viewed is not evidence.
- **CLI / worker / migration** — run it end to end and paste the actual command and output.
- **API** — real request, real response body, real status code.
- **Library / pure logic** — the test run output.

Use **synthetic or seed data in a local or sandbox environment**, with fixture identities you chose. Ask before touching real data — never assume approval. Capture as you build, not at the end. If a path can't be exercised, say so plainly rather than describing the behaviour as if you had seen it.

**On any screen holding real data, drive by exact name and role only** (`getByRole('button', { name: 'Argument', exact: true })`), and navigate by URL rather than clicking near a write action. A loose locator (`/Argument/`) once matched "Continue to Argument" and wrote to a real Account.

## PHI

This is a healthcare codebase. **Check before every commit, every push, every paste into an issue or PR, and every upload — not at review time.** Once it is pushed or published the leak has happened; a later deletion does not revoke it, and git history and uploaded asset URLs both outlive the delete.

Hunt these, in code, fixtures, seeds, test data, snapshots, SQL, logs, error messages, Sentry context, CI output, commit messages, screenshots, and terminal captures:

- **Identity** — member or patient name, DOB, SSN, member/subscriber/claim ID, MRN, address, phone, email, photo, account number.
- **Clinical** — diagnosis, procedure, medication, provider name, visit date, care request or bill detail.
- **Financial** — card or bank digits, payment token, invoice.
- **Secrets** — bearer or JWT in a URL, header, or devtools pane; API key; `.env` contents; connection string; cookie.
- **Surroundings** in any capture — URL query params and path IDs, tab titles, other open tabs, bookmarks, OS notifications, the signed-in avatar, devtools panes, shell history and prompt, log lines scrolled past.

Rules that follow from it:

- **Synthesise, don't sample.** Fixtures and test data get identities you invented, never a row copied from production. Real data pulled "just to check" is how it ends up committed.
- **Never paste a production query result** into code, a comment, a commit message, an issue, or a PR. Describe the shape instead.
- **Redaction is irreversible or it isn't redaction** — burn the box into the pixels, re-encode the video, replace the string. An overlay the original survives underneath is not redacted. Delete the pre-redaction original.
- If you find PHI **already committed**, stop and tell me before pushing. If it is already pushed, say so immediately — that is an incident, not a cleanup.

## Delegating to subagents

- **Choose each subagent's model and effort by the rules below, and state which and why in one line.**
    + for model choice,
        - use Fable for settling a complex design question/reviewing a foundational design
        - use Opus where judgement during the work decides the outcome, or where a wrong result is expensive to undo,
        - use a cheaper model where the brief already settles it
    + for effort choice
        - use 'low' for quick repsonses in a loop (brainstorming, sketching, easy changes)
        - medium for regular software engineering work (new feature implementation)
        - high for important verification or there are edge cases (e.g. fixing bug in a brownfield codebase)
        - max for fully autonomously solving difficult problems or critical design work (end to end
            building and verification of an app, finding security vulnerabilities in
            critical software)
- **Know when a metric is the wrong instrument.** A number is right for a genuinely objective property — pixels identical, tests green, `tsc` count unchanged, ground truth unmoved. Those are *safety invariants*: they say only "you broke nothing", never "you did well". Quality, taste and structure have no such number, and inventing a proxy for them is worse than having none — a brief that says "make this count go up" gets exactly that: the count moves and the code does not improve. For taste work, state the intent and a reading test ("could someone unfamiliar point at this and say what it is?"), keep the invariants as constraints only, and judge by reading the diff. Say outright that fewer well-judged changes beat many, and that leaving something alone is a valid outcome.
- **Treat a subagent's self-reported pass/fail as a claim, not evidence.** Check it yourself before believing it: run the tests, read the captures.
- **Commit before dispatching any review subagent.** Subagents share the parent's worktree and can silently `git checkout` away uncommitted edits. Tell review agents: read-only, no `git checkout`/`restore`/`stash`. Re-check `git status --short` after one finishes.
- **Parallel implementers each get their own worktree** branched from `origin/main`, commit locally, never push; integrate by cherry-pick onto one branch, then run the full suite once there.

## Sessions

**One session, one task.** Prefer `/clear` at a task boundary over `/compact` — `/compact` re-reads the whole conversation and is expensive; `/clear` costs nothing. Session cost grows with the square of session length. When resuming, read the handoff in `~/.claude/handoffs/` rather than reconstructing context by re-reading the repo. After two failed corrections, clear and re-prompt instead of correcting a third time.

## Tools

- **Absolute paths** in everything you show me or hand to another agent: files, commands, briefs, hand-offs.
- **Offer choices with `AskUserQuestion`, not prose.** Any time you present 2+ options, put them in the tool rather than writing a lettered list — a lettered list costs a round trip to answer and loses the structure.
- **Never delete or archive a worktree with unpushed commits.** Push the branch first, always. If the branch is not worth pushing, say so and confirm before discarding it.

## Environment

- **Push over SSH, not HTTPS.**
- **Query prod via MCP, not psql.** A "classifier temporarily unavailable" message is a transient outage, not a denial — retry rather than routing around it.
- Missing a tool? Try `nix-shell`, or check `flake.nix`.
- Write scripts in the project's primary language, not shell — portable, type-safe, works for the whole team.
