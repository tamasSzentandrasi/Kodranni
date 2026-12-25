# Testing

Follow this file when writing a test, changing a test, or reporting a test result.

If the repository contains `docs/standards/usage.md`, that file names the commands and the workflow, and it defines a word again when the same word appears in `src/content/docs/glossary.md` or in the app.

If the repository contains `docs/standards/testing.md` and that file differs from this file, stop. Report the difference. Do not follow either file until both have the same text.

## Terms

A **software requirement** is a sentence the project has given a requirement identifier. SWE-072 does not treat an untitled sentence as a requirement.

A **requirement identifier** is a unique id the project already uses for that sentence. SWE-072 requires unique identifiers in the matrix. Do not invent an identifier. Do not use a line number as an identifier.

A **test procedure** is a named test that verifies one or more software requirements. SWE-072 uses this term. The name is the test's identifier.

An **extra test** is a test that does not serve to test a software requirement. SWE-072 uses this term for that case.

A **missing test** is a software requirement with no test procedure. SWE-072 uses this term for that case.

**Bidirectional traceability** is an association among two or more logical entities that is discernable in either direction. SWE-072 cites ISO/IEC/IEEE 24765 for this definition.

A **traceability matrix** is the table that records those associations. An empty cell is a missing relationship. SWE-072 says an empty cell indicates a problem with the set of test procedures.

A **linter** enforces the rules in its configuration. It does not read a software requirement. Johnson, "Lint, a C Program Checker" (1978), describes that limit for a mechanical checker.

## Traceability matrix

The matrix path is `doc/arch/trace.md` from the repository root. SWE-072 allows a textual document for a small project and says the document does not update itself when requirements or tests change. If `doc/arch/trace.md` does not exist, say that the matrix is absent. Do not create it unless the user asks for a traceability matrix.

Columns, in this order:

| Requirement identifier | Test procedure identifier | Function identifier |
|---|---|---|

The function identifier is the function the test procedure calls, written as `path` and the function name. SWE-072 says to trace unit tests to source code.

One requirement may have several test procedures. One test procedure may have several requirements. SWE-072 says the relationship is not required to be one-to-one.

Fill a cell only with an identifier that already exists. Leave a cell empty when the identifier does not exist. Say "empty cell" in the reply. Do not write a word such as "gap", "none", or "n/a" in the cell.

## When to write a test procedure

Write a test procedure when the user gives a requirement identifier and the expected value taken from that requirement.

The assertion compares the function result to that expected value. NASA/TM-2001-210876 says the expected output is fixed from the requirements. Do not call the function, copy the return value, and assert that copy.

Put the requirement identifier in the test name. Add one matrix row in the same change. Run the test command named in the root `package.json`. Report the command and the exit code.

If the root `package.json` has no test command, say that. Do not add a test runner in that change.

## When the requirement identifier is missing

Do not write a test that claims to verify a software requirement.

If the user asks for a test and does not give a requirement identifier, ask for the identifier and the expected value. Do not choose them.

If the user then says to add the test without a requirement identifier, the test is an extra test. Add the row with an empty requirement cell. Say that the row is an extra test.

If the user does not ask for a test, do not add one.

## Missing tests

A requirement identifier with an empty test-procedure cell is a missing test. Report the row. Do not write the test procedure unless the user gives the expected value.

## A passing run

Barr, Harman, McMinn, Shahbaz, and Yoo, IEEE TSE 41(5), 2015: the condition in the test is partial. A passing run means that condition held. It does not mean every software requirement has a test procedure. It does not mean an empty cell was filled.

A test generated only by restating the requirement text can be wrong when the reading of the text is wrong. @tComment (Tan, Marinov, Tan, Leavens) found 39 false alarms in 68 reports, 11 of them from a wrong property read out of the text. Do not replace the user's expected value with a paraphrase of the requirement.

## Linters and unused exports

Do not add a linter, a typecheck script, or an unused-export tool unless the user asks.

If the user asks what a pass shows:

- A test command shows that the conditions in the tests held.
- `tsc --noEmit` shows that the TypeScript program satisfied the compiler options in the config it read.
- A linter shows that its configured rules held.
- Knip follows imports from the entry files it is configured with. A file or export is unused when no configured entry reaches it. A missing entry makes a reached file look unused. A dynamic import Knip cannot follow looks unused. The result is a candidate list. Do not delete a file from that list unless the user names the file.

## File checks that are not test procedures

A script that searches source text is not a test procedure. Do not put it in the traceability matrix.

`scripts/guidebook-integrity.mjs` searches `src/content/docs` for four accidents: a `{#id}` slug, the characters `docs/plans/`, a Markdown link on a line that starts with `<`, and a missing file at `src/content/docs/hu/<same path>` for each English chapter. The English set is every markdown file whose path is not under `hu/`. A passing run means those four searches found nothing. It does not mean a software requirement was verified.
