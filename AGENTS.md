# Kodranni

Read `docs/standards/usage.md` before the other standards files. That file names the commands, the workflow, and the words that also mean something else in this repository. Before `git commit`, follow `docs/standards/commits.md` and run `node scripts/commit-subject.mjs` on the message file. Do not push until a review of those commits has zero findings of severity `bug` and the note for that review is in `doc/arch/notes/`.

Follow `docs/standards/testing.md` when writing or judging a test.

Follow `docs/standards/records.md` when reading or writing an ADR. The ADR directory is `doc/arch/`. The file name is `adr-NNN.md`.

`docs/plans/` is not an ADR directory.

A diagram is not an ADR and is not a row in `doc/arch/trace.md`.

A review or an audit writes `doc/arch/notes/N00n.md` before it ends, then updates `doc/arch/README.md`. An architecturally significant decision found in that work also adds `doc/arch/adr-NNN.md` with Status `proposed`. A link between a requirement identifier, a test procedure, and a function that already exist also updates `doc/arch/trace.md`. Do not invent a requirement identifier. Do not set ADR Status to `accepted`. The steps are `docs/standards/usage.md`.
