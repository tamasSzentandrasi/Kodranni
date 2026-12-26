# Using the standards in this repository

`docs/standards/testing.md` and `docs/standards/records.md` are the rules. This file names the commands, the workflow, the words that also mean something else here, and the way `docs/plans/` is replaced. A word in this file that names a Guidebook term cites `src/content/docs/glossary.md`.

## Same words

| Word | In the standards | In Kodranni |
|---|---|---|
| software requirement | A sentence that has a requirement identifier in `doc/arch/trace.md` | A rule in `src/content/docs`. It is not a software requirement until that identifier exists |
| test procedure | A named test in a `*.test.ts` file | Not a glossary entry. The Automation chapter's "tracks state" is not a test procedure |
| traceability matrix | `doc/arch/trace.md`, from SWE-072 | Not the Tide. Tide is the contest tracker in `glossary.md` |
| Consequence | The ADR section of that name | An Omen-die side-effect. `glossary.md` defines **Consequence** |
| Context | The ADR section of that name. Value-neutral facts | A Trait is "positive or negative by context". Fortune is "ambient context". Neither is an ADR Context |
| force | A fact in an ADR Context | Charisma is "force of personality" in `glossary.md` |
| Status `accepted` | The stakeholders have agreed to that ADR | "Accepted claims" at The Weighing. `glossary.md` defines **Word** with that phrase |
| record | One architecture decision record, `doc/arch/adr-NNN.md` | The Hierarchy Diagram is a "shared Hierarchy record" in `glossary.md` |
| Decision | The ADR section. The sentences use "We will" | A ruling during play is not an ADR |
| container | A runnable program on a C4 container page: an app under `apps/` or an adapter under `adapters/` | Not a Docker container. Not a glossary entry |
| component | A package that one container imports, on a C4 component page | Not an Astro component under `apps/campaign-ui/src/components` |
| state | A node on a dynamic page of a `.tldr` | "Tracks state" in the Automation glossary entry is the bot's stored table, not that page |

When a task uses one of these words, name which column applies.

## Commands that exist

| Check | File | Command | Workflow |
|---|---|---|---|
| Workspace tests | each package `vitest.config.ts` | `npm test` | `.github/workflows/test.yml` |
| Four Guidebook file searches | `scripts/guidebook-integrity.mjs` | `node scripts/guidebook-integrity.mjs` | `.github/workflows/test.yml` |
| Domain tests, then the same script | `package.json` script `test:guidebook` | `npm run test:guidebook` | `.github/workflows/deploy.yml`, because `npm run build` starts with that script |
| Domain types | `packages/domain/tsconfig.json` extends `tsconfig.base.json` (`strict`, `noEmit`) | `npx tsc -p packages/domain/tsconfig.json --noEmit` | Not in a workflow |
| Every workspace that has a `tsconfig.json` | `tsconfig.base.json` and `scripts/typecheck.mjs` | `npm run typecheck` | `.github/workflows/test.yml` |
| `.astro` files | `scripts/astro-check.mjs` | `npm run check:astro` | `.github/workflows/test.yml` |
| Type workarounds | `scripts/no-type-workarounds.mjs` and `scripts/type-workarounds-allow.txt` | `node scripts/no-type-workarounds.mjs` | `.github/workflows/test.yml` |
| Unused files and exports | `knip.json` | `npm run knip` | `.github/workflows/test.yml` |
| Lint | `biome.json` | `npm run lint` | `.github/workflows/test.yml` |
| High npm audit findings | `scripts/npm-audit-high.mjs` and `scripts/npm-audit-allow.txt` | `npm run audit:high` | `.github/workflows/test.yml` |
| Forbidden imports | `.dependency-cruiser.cjs` and `.dependency-cruiser-known-violations.json` | `npm run depcruise` | `.github/workflows/test.yml` |
| Requirement test links | `doc/arch/trace.md` and `scripts/trace-links.mjs` | `npm run trace:links` | `.github/workflows/test.yml` |

`npm test` runs `npm run test --workspaces --if-present`. `@kodranni/chat-port` and `@kodranni/design` have no `test` script. `packages/design` has no `.ts` files and no `tsconfig.json`. `scripts/typecheck.mjs` skips it. The script runs `astro sync` in the Guidebook root and in `apps/campaign-ui` before `tsc`. `.astro/` is gitignored. Without that sync, `astro:middleware` and `astro:content` have no declarations. The Guidebook `tsconfig.json` is included. `npm run check:astro` runs `astro sync` and then `@astrojs/check` in `.` and in `apps/campaign-ui`. `.astro/` is gitignored, so the sync runs before the check. `tsc` does not parse `.astro` files. `src/env.d.ts` references the Starlight locals and virtual modules so `Astro.locals.starlightRoute` and `virtual:starlight/user-config` typecheck. `apps/campaign-ui/src/data/fixture.ts` gives each `FixtureCharacter` an `id` and types `fortunes` as `CommunityRecord['fortunes']`, so a hall page can assign that data to `HallView`. `packages/domain/tsconfig.json` sets `types` to `node` and `vitest/globals`. `vitest/globals` does not declare `crypto`. `packages/domain/src/rng.ts` calls `crypto.getRandomValues`.

`tsconfig.base.json` sets `strict` and these checks, which `strict` does not include. [strict](https://www.typescriptlang.org/tsconfig/strict.html) is the strict family. [noUncheckedIndexedAccess](https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html) adds `undefined` to an undeclared property read through an index signature. [noImplicitOverride](https://www.typescriptlang.org/tsconfig/noImplicitOverride.html) requires `override` on a method that overrides a base method. [noFallthroughCasesInSwitch](https://www.typescriptlang.org/tsconfig/noFallthroughCasesInSwitch.html) rejects a non-empty case that does not `break`, `return`, or `throw`. `noImplicitReturns` rejects a function that does not return on every path. `noUnusedLocals` and `noUnusedParameters` reject an unused declaration.

`skipLibCheck` stays true. It skips `.d.ts` files in dependencies. It does not skip a file in this repository.

`verbatimModuleSyntax` is on in `tsconfig.base.json`, in the Guidebook `tsconfig.json`, and in `apps/campaign-ui/tsconfig.json`. A type-only import is written `import type`. `exactOptionalPropertyTypes` is off. `concept?: string` on `CharacterRecord` means the key may be absent. Reading that property has type `string | undefined`, and writing it back into `concept?: string` is an error under the flag. `packages/app/src/creation.ts` does that with `concept: partial.concept`. The later change omits the property when the value is `undefined`. `noPropertyAccessFromIndexSignature` stays off.

A type error is not fixed with `as any`, `as unknown as`, `@ts-ignore`, or `@ts-nocheck`. `@ts-expect-error` is allowed only when the same line states the reason. `scripts/no-type-workarounds.mjs` fails on any other occurrence. The two lines in `scripts/type-workarounds-allow.txt` are the current exceptions. Remove a line from that file when the cast or the directive is removed. Do not add a line to make `npm run typecheck` exit 0.

`npm run audit:high` runs `scripts/npm-audit-high.mjs`. The script runs `npm audit --json`. It fails when a high or critical advisory id is not listed in `scripts/npm-audit-allow.txt`. It also fails when a listed id is absent from the report. A package that is high only because `via` names another package is judged by the advisory ids on that package. `css-select` is high because `via` names `domutils`. The listed ids are `GHSA-42h4-gpjh-8xhf` and `GHSA-67qx-9g9r-35qr`. Both are on `domutils` at versions `<=4.0.2`. The installed path is `astro` → `svgo@4` → `css-select@6` → `domutils@3`. `css-select@6` depends on `domutils@^3.2.2`. `svgo@4.1.0` depends on `css-select@^6.0.0`. The patched `domutils` release is `4.1.0`. Workspace `package.json` files depend on `vitest@^4.1.12`. That release does not depend on `tinypool`.

`npm run depcruise` runs `depcruise --config .dependency-cruiser.cjs --ignore-known --output-type err` on `packages`, `apps`, `adapters`, and `src`. The cruise does not read `.astro` files. It skips `dist` and `.astro/`. An `astro:` import is a virtual module, and `not-to-unresolvable` does not apply to it. `packages/domain` does not import `packages/app`, `packages/store`, `packages/hall-render`, `packages/chat-ui`, `packages/chat-port`, `packages/publish`, `apps`, or `adapters`. `apps/edge/src` does not import `packages/store/src/index.ts`, `node:fs`, `node:fs/promises`, or `node:sqlite`. `packages/store/src/demo-icons.ts`, `relation-map.ts`, `labels.ts`, and `table.ts` do not import that barrel or those node modules. The cruise records `node:fs` as `fs` and `node:fs/promises` as `fs/promises`. It records `node:sqlite` as `node:sqlite`. The two rules match those resolved names. `adapters/fluxer` is reached from `apps/bot-runtime` and from files inside `adapters/fluxer`. That rule is a direct import. `apps/campaign-ui/src/lib/discord-boot.ts` imports `apps/bot-runtime/src/runtime.ts`, and `runtime.ts` imports `@kodranni/adapter-fluxer`, so a reachable Fluxer rule fails on the Discord boot path. `sqlite-only-from-node-hosts` forbids every other module from reaching `node:sqlite` or `packages/store/src/sqlite.ts`. The modules that may reach them are under `packages/store`, `packages/app`, `packages/publish`, `apps/cli`, `apps/campaign-ui`, `apps/bot-runtime`, and `packages/hall-render/tests`. `packages/hall-render/src` may not. `apps/edge/src` may not, including through `packages/hall-render`. The `fs` ban stays on `apps/edge/src`. `.dependency-cruiser-known-violations.json` names the cycle `packages/store/src/seed.ts` → `packages/store/src/sqlite.ts` → `packages/store/src/seed.ts`. `sqlite.ts` imports `fillDemoItemIcons` and `fillDemoTraits` from `seed.ts`. `seed.ts` imports `emptyCommunity` from `sqlite.ts`. A listed violation that the cruise no longer reports fails the command.

`npm run trace:links` reads `doc/arch/trace.md`. It fails when a test file contains an `R` identifier and that row's test cell is empty. It fails when a filled test cell names no test that contains that identifier. An empty test cell does not fail the command. `.github/workflows/test.yml` runs it.

## Commands that do not exist yet

There is no `eslint` config.

A later pull request adds one. The pull request adds the config file, the script, and one step in `.github/workflows/test.yml` only after the command exits 0 on this branch, or after you name each exception. `npm run typecheck` exits 0 and the workflow runs it. `biome.json` turns the formatter off. `biome check` uses the recommended preset. `noInnerDeclarations`, `noAssignInExpressions`, and `useIterableCallbackReturn` are errors. `apps/campaign-ui/public/map-client.js` is the esbuild output of `apps/campaign-ui/src/lib/map-entry.ts` and is excluded. `npm run lint` is `biome check .`. The workflow runs it. `noFloatingPromises` and `noExplicitAny` are errors. `noFloatingPromises` is a nursery rule. A `Promise` that is not awaited is prefixed with `void` only when the call already handles its own failure, as `post` does in the public scripts. `client.destroy()` in `adapters/discord/src/index.ts` is awaited. `vitest --coverage` is a structural count. It is not a requirement identifier.

`knip.json` names the entries Knip does not see on its own: `scripts/*.mjs`, `.githooks/commit-msg`, `apps/cli/src/archive-serve-main.ts`, `apps/campaign-ui/public/**/*.js`, and `apps/edge/src/index.ts` (`wrangler.toml` `main`). `npm run knip` exits 0. `.github/workflows/test.yml` runs it. `ensureFluxerRuntime` stays exported. The comment on that function says why. A missing entry makes a live file look unused.

## Pull requests

Branch from `main`, or from the pull request the change needs. The branch name and the commit subject follow `docs/standards/commits.md`. Run `node scripts/commit-subject.mjs <message-file>` before `git commit`. Before `git push`, review the commits that are not yet on the remote once. Do not review each commit on its own. The note for that review may be the last commit of the push. Do not push a `bug`, a useful suggestion that is not in the commits, or any other commit the review did not see. One pull request is one of the rows above, one change to `/home/atari/.grok/skills/agyvihar`, or the commit-subject files. Do not put untracked art on the branch.

`.github/workflows/test.yml` must pass before merge. The pre-push review is local. It does not need the `gh` command. `/review --pr <number>` posts a PENDING review on the pull request only after `gh auth login`. You submit it on the Files tab. Do not use `/review --approve` on a pull request opened from this repository's account. `git push` uses the git remote. It does not use `gh`.

A reviewer finding with severity `bug` is fixed on that branch before the push. A suggestion is included on that branch before the push when it shows a check accepting a case the standard forbids, or an instruction that does not name its file. Any other suggestion stays in the note until you say to include it or to leave it.

## Issues

A finding that the push does not fix gets a GitHub issue before the push. The title is a short description. The branch that does the work is `<issue>-<type>-<slug>` from that title. Do not open an issue for a finding the same push fixes. Do not use a note id or an ADR id as the issue number.

The open issues on the repository are the progress list. A pull request names its issue. `Fixes #<issue>` in the pull request body closes it when the pull request reaches `main`.

## Replacing `docs/plans/`

Do not add a new fact to `docs/plans/`.

`doc/arch/README.md` is the index. A new ADR is a new file `doc/arch/adr-NNN.md` plus one row in that index: id, title, Status, path. The index does not restate the Decision.

An architecturally significant decision that today lives only in `docs/plans/` moves in its own pull request. The pull request adds one ADR with Status `proposed` and names the old file and the sentences copied. You set Status to `accepted`. Until then the ADR is not implemented. Sentences not copied stay in the old file. One old file per pull request. The files are `overview.md`, `decisions.md`, `hosting.md`, `chat.md`, `status.md`, `review.md`, `fixes.md`, `capabilities.md`, `manual-test.md`, and `hungarian-lexicon.md`.

A Guidebook sentence becomes a software requirement only when you give the requirement identifier and the expected value. The same change adds the test procedure and the `doc/arch/trace.md` row.

Delete an old file only when you say that file is dropped. Deleting `docs/plans/` in the same change that creates the index removes the only copy of those decisions.

## Notes and records from a review or an audit

A review or an audit is not finished until a note exists and every finding in that note has updated the record it belongs to, or the note says which cell was left empty.

The review-skill subagent does not edit the repository. The session that launched it writes the note after the review file exists. A human review is written by the session that received it.

One note is `doc/arch/notes/N001.md` and upward. Numbers are not reused. The note is not an ADR. It does not use ADR Status values (`proposed`, `accepted`, `deprecated`, `superseded`).

```markdown
# N001

- Date: YYYY-MM-DD
- Kind: review
- Source: PR number, review file path, or command

## Findings

- file:line — what was seen. Record: adr-NNN, a trace row, or empty cell and which identifier was missing.
```

`Kind` is `review` or `audit`. `doc/arch/README.md` gains one row: id, source, path. The index does not restate the finding.

Then the finding updates exactly one of these:

| What was seen | Record to write | Rule that still applies |
|---|---|---|
| An architecturally significant decision that has no ADR | `doc/arch/adr-NNN.md` with Status `proposed`, plus an index row | `docs/standards/records.md`. Do not set `accepted`. Do not implement the ADR |
| A function, a test procedure, or a requirement identifier that already exists | One row in `doc/arch/trace.md`, cells filled only for those identifiers | `docs/standards/testing.md`. An empty cell stays empty. Do not invent a requirement identifier. Do not write `gap`, `none`, or `n/a` |
| A bug or a suggestion that is neither of those | The note only | The bug is still fixed on the branch before merge. A useful suggestion, as defined under Pull requests, is included before push. Any other suggestion stays in the note |

A pull request that is a review or an audit includes its note in that pull request. A later audit reads `doc/arch/notes/` and `doc/arch/README.md` before it reads `docs/plans/`.
