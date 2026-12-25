# Commit and branch names

The subject line is the whole check. The body is the longer text. A GitHub issue number is not a note id (`N001`) and not an ADR id (`adr-001`). Do not invent an issue number. Open the issue first.

## Subject

```text
<issue>-<type>-<slug>
```

| Part | Rule |
|---|---|
| issue | The GitHub issue number. Digits only |
| type | One of `feat`, `fix`, `impr`, `chore`, `docs`, `test`, `ci` |
| slug | Lowercase words separated by `-`. A Guidebook word is allowed here in lowercase. `tide` in a slug is the contest tracker. The type `fix` is not that word |

The subject is at most 72 characters. It has no spaces.

| type | The change |
|---|---|
| `feat` | New behavior |
| `fix` | Behavior that was wrong |
| `impr` | The same behavior, clearer or smaller |
| `chore` | Tooling or dependencies, no product behavior |
| `docs` | Documentation only |
| `test` | Tests only |
| `ci` | A workflow or the subject checker |

`hotfix` is not a type. A repair on a release tag is `fix`.

`1237-fix-tide-hover-stays-on-old-rating` is a subject. `1237-fix-Tide bug fix` is not: it repeats `fix`, it has spaces, and it uses a capital.

## Body

Leave one blank line after the subject. The body contains `Refs #<issue>` with the same number as the subject, on a line that does not start with `#`. Git deletes a `#` line when the message is edited, and keeps it when the message is passed with `-F` or `-m`. A `Refs` that exists only on a `#` line is not in the edited commit. The body does not contain a GitHub closing keyword before an issue reference, on any line, including a `#` line. `-F` would store that line. The keywords are `close`, `closes`, `closed`, `fix`, `fixes`, `fixed`, `resolve`, `resolves`, and `resolved`, in any case, with an optional colon. An issue reference is `#` plus digits, or `owner/repo#` plus digits. GitHub lists them in [Linking a pull request to an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue). The pull request that finishes the issue is the place for those keywords.

## Branch

The branch name is the subject of the change: the same `<issue>-<type>-<slug>`. One issue per branch. A later commit on that branch uses the same issue and type. Its slug names that commit.

## Check

`node scripts/commit-subject.mjs <message-file>` exits 0 when the message matches. `.githooks/commit-msg` runs that script. Git uses it after `git config core.hooksPath .githooks` in this clone. This repository does not set that config for you.

## Push

Review the commits that are not yet on the remote once, before `git push`. Do not review each commit on its own. A later commit that only records that review is part of the same push and does not need another review.

Do not push if that review has a finding of severity `bug`, or if a useful suggestion from it is not already in the commits. Do not push any other commit the review did not see. `docs/standards/usage.md` says which suggestions are useful, and when a finding becomes a GitHub issue.
