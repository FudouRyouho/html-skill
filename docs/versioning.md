# Versioning

One version covers the whole repository: the skill, the generator and the UI library are used together and released together.

The root `package.json` is the source. The packages, their lockfiles, the skill and the newest [changelog](../CHANGELOG.md) entry repeat the number, and `packages/generator/test/version.test.mjs` fails when one differs.

## What the number promises

The JSON you wrote for a page keeps generating that page. The appearance of the page may change in any version, and the changelog says when it does.

While the version is `0.x`:

| Change | Raises | Example |
| --- | --- | --- |
| A fix; the accepted JSON stays the same | The third number | A table no longer cut off on a phone |
| Something new | The second number | A new component or field |
| JSON or a command that worked stops working | The second number, marked **Breaking, while on 0.x** in the changelog | A renamed field |

Changes that only touch tests, docs or tooling need no release. `1.0.0` comes when the JSON format is stable enough that breaking it requires `2.0.0`.

## Milestones

A version that raises the second number is a milestone: one sentence as its goal, plus exit criteria that can be checked. Only one is active at a time. Work enters it only if it serves the sentence. Fix releases need no milestone.

| Milestone | Goal | Exit criteria |
| --- | --- | --- |
| `v0.1.0` | An agent can turn content into one offline page, agreed with the person first | The skill covers the work from the first questions to the visual check; one committed example per component matches its source; a real page was made for a reader outside the project |
| `v0.2.0` | The skill generates code and diagrams with no install step | A copy of `packages/` without `node_modules` generates both; `vendor/` matches the lockfile; `fudou-ryouho-workflow` installs it with no code change |

## Release

1. Check the exit criteria and run the [tests](../README.md#tests).
2. Create the branch `release/vX.Y.Z` from `master`.
3. Set the number in every place the version test checks, and add the changelog entry with its known limits.
4. Commit as `chore(release): vX.Y.Z`, open the pull request and merge it.
5. Tag the merge commit on `master` as `vX.Y.Z`. The owner orders the tag.
