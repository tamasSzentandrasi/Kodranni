# Records

Follow this file when reading, adding, or changing an architecture decision record.

If the repository contains `docs/standards/usage.md`, that file names the commands and the workflow, and it defines a word again when the same word appears in `src/content/docs/glossary.md` or in the app.

If the repository contains `docs/standards/records.md` and that file differs from this file, stop. Report the difference. Do not follow either file until both have the same text.

These terms are from Michael Nygard, "Documenting Architecture Decisions", 15 November 2011, unless a sentence names another source.

## Terms

An **architecture decision record** (ADR) is one short text file for one architecturally significant decision.

An **architecturally significant** decision affects the structure, non-functional characteristics, dependencies, interfaces, or construction techniques.

**Title** is a short noun phrase.

**Context** states the forces. The forces may be in tension. The sentences are value-neutral facts.

**Decision** states the response to those forces in full sentences and active voice. Use the form "We will".

**Status** is one of these values:

| Status | Meaning in Nygard |
|---|---|
| `proposed` | The project stakeholders have not agreed. |
| `accepted` | The project stakeholders have agreed. |
| `deprecated` | The decision should not be followed, and this ADR names no replacement. |
| `superseded` | A later ADR reverses or changes this decision. The Status section names that ADR. |

**Consequences** state the resulting context after the decision. List positive, negative, and neutral consequences.

A file that is not an ADR does not use these status values.

## Where an ADR is stored

Nygard keeps ADRs at `doc/arch/adr-NNN.md` from the repository root.

`NNN` is a three-digit decimal, from `001` upward. Numbers increase by one. Numbers are not reused.

The file is Markdown. The sections are Title, Status, Context, Decision, and Consequences, in that order. The document is one or two pages.

A decision that is not architecturally significant does not get an ADR. A bug report does not get an ADR. A test does not get an ADR.

## How to read ADRs

List `doc/arch/adr-*.md`. Read the Status section of each file the task touches.

Follow an ADR whose Status is `accepted`.

Do not implement an ADR whose Status is `proposed`, `deprecated`, or `superseded`.

Do not edit the Context, Decision, or Consequences of an ADR whose Status is `accepted`. Nygard keeps the old record and marks it superseded when a later ADR reverses it. Add a new ADR with Status `proposed`. In its Context, name the earlier ADR. Do not change the earlier ADR's Status to `superseded` until the user says the new ADR is `accepted`.

Do not set Status to `accepted`, `deprecated`, or `superseded` yourself. The user sets those. A new ADR starts as `proposed`.

## What is not an ADR

A Markdown file outside `doc/arch/adr-NNN.md` is not an ADR. Do not treat a sentence in it as an accepted decision.

`doc/arch/trace.md` is a traceability matrix, as defined in the `testing.md` file in the same directory as this file. It is not an ADR.

`docs/plans/` is not an ADR directory. Do not copy a file from `docs/plans/` into `doc/arch/` unless the user names the decision and asks for the ADR.

A diagram is not an ADR. Do not read a diagram as Status, Context, Decision, or Consequences.

## When `doc/arch/` does not exist

Do not create `doc/arch/` unless the user asks for an ADR or a traceability matrix.

When the user asks for an ADR and the directory is missing, create `doc/arch/` and `doc/arch/adr-001.md` with Status `proposed`. Leave Context, Decision, and Consequences for the words the user gives. Do not invent the decision.
