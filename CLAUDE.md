# CLAUDE.md - `andrew-hesse/biome-config`

The shared Biome preset for every JS/TS repo, consumed as a tag-pinned `github:`
dependency (`@ahesse/biome-config`). Three entry points: `base.jsonc`
(the universal formatter + linter baseline), `hono.jsonc` (Hono/Alpine JSX)
and `react.jsonc` (hook dependencies). `README.md` is the full consumer guide; this file
covers editing the presets.

## Editing the presets

- `hono.jsonc` is a DELTA overlay layered AFTER `base` at the consumer
  (`extends: [base, hono]`); it must NOT `extends` base itself. Biome does not
  resolve a nested `extends` reached through a package export, so a self-extending
  overlay silently drops base's rules.
- Put stack-specific exceptions in `hono.jsonc` or the consuming repo, never in
  `base`. `base` is the universal high bar; widening it loosens every repo.
- Keep `$schema` out of the presets. Biome 2.6 checks a preset's `$schema`
  version against the CLI and prints a notice in every consuming repo on any
  mismatch, even a patch release (see README "Consume it"). To validate an edit,
  run `biome check .` in a consuming repo with the change linked in.
- `files.includes` arrays CONCATENATE on extend (base first, last match wins), so
  a consumer's positive glob does not narrow what base lints, and a broad positive
  glob re-includes what base excluded (repeat negatives like `!**/*.svg`).

## Releasing

Any rule or format change is a breaking surface for every consuming repo, so it
ships as a version bump + tag: bump `version` in `package.json`, `git tag vX.Y.Z`,
push the tag. Consumers pick it up via Renovate or a manual dep bump. See
`README.md` Release.

## Conventions

- Run `tests/presets.mjs` with each CLI in the CI matrix before release.
  Include passing and failing consumer examples for any rule change.
- Keep Renovate self-contained. The public repo cannot access a private preset.
- Land changes via a `gh` PR; `main` is not branch-protected. Describe changes as
  a human dev (no AI attribution, no em-dashes).
