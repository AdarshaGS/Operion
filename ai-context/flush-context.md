# Flush Context (playbook)

Invoked before closing a session, after completing a use case, or before a commit. Goal: lose no
context and leave the repo safe to close. This file is instructions only; session notes go in
`ai-context/session-state.md`. Do this, in order:

1. **Run the flusher** (one call): `ai-context/scripts/flush-context.sh`. Read its output. It syncs the
   CodeGraph index, flags whether migrations or Java sources are newer than the graphify graph, and
   prints the exact review scope from `ai-context/scripts/review-scope.sh`: the commits made on this
   branch since it left `origin/main`, conflict resolutions in its merge commits, and uncommitted
   changes. Commits that came in through `git pull` or a merge are not in scope. It does **not**
   advance the checkpoint yet.
2. **Write the handoff.** The branch's PR is the handoff that survives machines: the next session's
   loader prints its description and unresolved review threads. If the branch has a PR, update its
   description (Summary, Scope, Tests run, open items) and leave open questions as PR comments. Also
   OVERWRITE the local scratch note `ai-context/session-state.md` (git-ignored, do not append), kept
   to ~1 screen:
   - **Worked On**: what this session did
   - **Decisions Made**: choices and a brief why
   - **Open TODOs**: what's next (this is what the next session sees first)
   - **Files Touched**: key paths

   Before overwriting, carry forward TODOs that are still open. If another session wrote the note and
   is still active, merge with it instead of replacing its items. A repo-wide decision about how we
   work also goes into `CLAUDE.md`.
3. **If the flusher flagged the graph as missing or stale because of migration changes**: tell me and
   offer to rebuild it with `/graphify`.
4. **Update docs (docs = single source of truth)**: targeted edits only, no rewrite pass.
   - API changed or added → update every doc that describes that endpoint **now**.
   - Architecture-relevant change → `docs/architecture/` or `docs/design/`.
   - Issue found, fixed or awaiting validation → the matching list in `docs/stabilisation/`.
   - Durable decision, current-state change or gotcha → `ai-context/project-state.md`. Keep it
     compact: it is a mandatory read and counts towards the 80 KB budget.
   - Setup or operations steps changed → `docs/setup/` or `docs/runbooks/`.
5. **If this session wrote `requirement_docs/<feature>/**/*.md`, convert them to PDF for manual
   attachment**, whether or not the feature is complete:
   `pandoc <file>.md --pdf-engine=weasyprint -o <file>.pdf`. PDFs land alongside their source `.md`
   (local-only, git-ignored). I attach them to the ticket myself; don't attempt to upload them.
6. **Before the PR is opened, and again when a feature's development is complete, publish its
   `requirement_docs/` trail to its GitHub issue** in this repo, so the PR can link it. The trail is
   local-only (git-ignored), so publish it before the local copy is discarded. Show me the list of
   files and the target issue first, and post (`gh issue comment <n> --body-file <file>.md`) only after
   I say yes. Never post to a closed issue, never post the same doc twice, and list binaries for me to
   upload. Skip if there is no such trail.
7. **Review the changes: run all three** over exactly the output of
   `ai-context/scripts/review-scope.sh --patch` (pass the parent branch for a stacked branch). Hand
   that patch to each review; never let a review pick its own diff, and never review
   `git diff <base>...HEAD`: after a pull or merge it includes other branches' commits. Do not review
   or report on commits outside that patch.
   - **Code review** (the `code-reviewer` agent; `/code-review` only if I type it): correctness bugs,
     reuse, simplification, efficiency.
   - **`/security-review`**: vulnerabilities (injection, authz/authn gaps, queries not scoped by
     `organisationId`, secret/credential handling, unsafe deserialization, SSRF, path traversal, etc.).
   - **Prose review** of that patch (`/humanizer` if it is installed, otherwise by hand): changed docs,
     new or changed code comments and Javadoc, and the commit, PR and ticket text you are about to
     write. Plain, short and accurate.

   Fix confirmed findings from all three, then re-review the fixes. If a change set has no runtime or
   security surface (e.g. docs-only), note that security-review found nothing applicable rather than
   skipping silently. If several sessions share this working tree, say which uncommitted files belong
   to this session.
8. **Advance the checkpoint**: run `ai-context/scripts/flush-context.sh --commit-checkpoint`, but ONLY
   after the reviewed work is committed. If you flushed *before* committing, remind me to re-run this
   step (or re-flush) once the commit lands.
9. **Confirm safe to close**: state written, docs updated, review clean, and checkpoint advanced once
   work is committed. Tell me explicitly whether it's safe to close, and list anything not done.
