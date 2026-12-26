# @ahesse/biome-config

Shared [Biome](https://biomejs.dev) formatting and lint rules for JS and TS projects.
Consumers install the release as a development dependency and compose presets in
their root Biome config.

Quoted YAML scalars use double quotes across consumers.

## Presets

Choose layers to match the stack.

- **`@ahesse/biome-config/base`** is the universal style and linter baseline for
  any stack (plain TS, CLIs, cron jobs, Astro, Next, ...). It keeps Biome's
  recommended a11y rules on. Most repos use just this.
- **`@ahesse/biome-config/hono`** is a small **delta overlay** for Hono + Alpine
  Workers (the cloudflare org). It is NOT a standalone config: it only switches
  off a handful of a11y/style rules that false-positive on Hono's JSX and Alpine
  attributes, and must be layered **on top of** `base` (see below).

- **`@ahesse/biome-config/react`** requires exhaustive dependencies for React
  hooks. Layer it after `base`, including in apps that also render Hono JSX.

Biome does not resolve a nested `extends` when a config is pulled in through a
package export, so the overlay cannot extend `base` itself — composition happens
in the consuming repo by listing both presets.

## Consume it

Add it as a dev dependency (pnpm git dependency, with a major range and a committed lockfile):

```jsonc
// package.json
{
  "devDependencies": {
    "@ahesse/biome-config": "github:andrew-hesse/biome-config#semver:^2.0.0"
  }
}
```

Then reduce the repo's Biome config to the extend (plus any genuinely
unavoidable per-repo override below it). Start with `base` alone.

```jsonc
// biome.jsonc
{
  "$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
  "extends": ["@ahesse/biome-config/base"]
}
```

Hono/cloudflare repos layer the overlay on top — order matters (base first):

```jsonc
// biome.jsonc
{
  "$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
  "extends": ["@ahesse/biome-config/base", "@ahesse/biome-config/hono"]
}
```

Point `$schema` at the schema file that ships inside the installed
`@biomejs/biome` package, not at a versioned `biomejs.dev/schemas/<version>/`
URL. The versioned URL is a copy of one release that no dependency update
touches: Renovate bumps `@biomejs/biome`, the URL stays behind, and every
`biome check` then prints a "configuration schema version does not match"
notice. The local file always matches the CLI that actually runs, which is
what Biome's configuration reference recommends. Editors resolve it once
`pnpm install` has run. If an editor cannot resolve the local path, the
versioned URL is the documented fallback, but then its version has to be kept
in step with the installed CLI by hand.

The presets themselves carry no `$schema`. Biome 2.6 compares a preset's
`$schema` version with the CLI when the preset is loaded through `extends`, and
prints the same notice in every consuming repo when they differ, even by a
patch release; a preset has no local schema file to point at instead. The rules
use `"preset": "recommended"`, the Biome 2.6 spelling: Biome 2.6 marks
`"recommended": true` as deprecated, and Biome 2.5 enables the same rules with
either.

### Reachability

The repo is public, so the dependency resolves anywhere with internet access:
developer machines, self-hosted runners, and cloud CI (github.com, gitlab.com)
alike. Nothing needs a token, and no consumer needs an inlined copy of the config.

Use the `github:` shorthand rather than a `git+https://` URL. pnpm resolves
`github:` specs to a **codeload tarball** over its own HTTPS client, so a Docker
build stage running `pnpm install` needs neither `git` on `PATH` nor a system CA
bundle. A `git+https://` spec makes pnpm shell out to `git` instead, which fails
`spawn git ENOENT` on a slim base and `server certificate verification failed
(CAfile: none)` without `ca-certificates`.

The lockfile records the resolved commit SHA, not the tag, so a consumer's install
stays reproducible even if a tag is moved.

### A repo with its own files.includes

Biome **concatenates** the `files.includes` arrays on extend (base's patterns
first, then the consumer's) and evaluates them in order, last match winning.
Two consequences:

- Base's `"**"` stays in effect, so a consumer's positive globs (e.g.
  `"src/**"`) do **not** narrow what is linted. To keep something out, add a
  negative pattern; do not rely on an allowlist of positive globs.
- A broad positive pattern listed after base's excludes re-includes what they
  excluded. `"**"` (or `"src/**"`) placed after base's `"!**/*.svg"` pulls SVGs
  back in, so a consumer that wants them kept out must repeat `"!**/*.svg"`
  after its own broad patterns (Biome 2.5 parses `.svg` and chokes on valid SVG
  markup).

```jsonc
{
  "extends": ["@ahesse/biome-config/base"],
  "files": { "includes": ["**", "!docs/vendor", "!**/*.svg"] }
}
```

- A folder base excludes (`!public`, `!dist`) comes back only as a whole: base's
  `!public` stops Biome walking into the folder, so a consumer's `"public/sw.js"` or
  `"public/**"` checks nothing there. List the folder itself, `"public"`, then
  exclude what should stay out (`"!public/vendor"`). Verified with Biome 2.6.6: of
  those three patterns only `"public"` added the folder's files.

Linter rules also merge (deep, last match wins), so a repo can add or override
individual rules without restating the baseline.

### Claude Code worktrees

The base preset excludes Claude Code's own committed configuration, including
direct `.claude/*.json` files and the `.claude/agents`, `.claude/commands`,
`.claude/hooks`, `.claude/rules`, and `.claude/skills` directories. It does not
exclude `.claude` itself.

This distinction keeps native worktrees under `.claude/worktrees/<name>`
lintable. A whole-directory `!**/.claude` exclusion also matches the worktree's
absolute path when `biome check .` runs inside it, causing Biome to process zero
files and fail the command.

Because those exclusions are now file-level rather than a whole directory, the
concatenation rule above applies to them: a consumer whose own `files.includes`
lists a broad positive like `"**/*.json"` re-includes `.claude/settings.json` and
starts failing `biome check .` on a file Claude Code owns and formats. Repeat the
negative after the consumer's positive globs:

```jsonc
{
  "extends": ["@ahesse/biome-config/base"],
  "files": { "includes": ["**/*.ts", "**/*.json", "!**/.claude/*.json"] }
}
```

### Comments belong in biome.jsonc, not biome.json

Biome parses `biome.json` as strict JSON. A `//` comment there is a parse error
and Biome falls back to its **default** configuration rather than stopping, so
the visible symptom is a large unexplained formatting diff (tabs, different line
widths) rather than a config complaint. The parse diagnostic is printed, but at
the top of the output, above the flood of format errors it causes. Rename the
file to `biome.jsonc` if a comment is worth having.

## Migrating to v2

Run `pnpm exec biome check --error-on-warnings .` after upgrading. Keep the
flag in the project's lint script. Fix formatting and import order with
`pnpm exec biome check --write .` and review the diff. Avoid blanket unsafe fixes.

- The base keeps the existing formatter and recommended rules. It rejects
  unused imports and variables, untyped `any`, missing type-only imports or
  exports, and Node builtins without `node:`. Tests retain their narrow
  allowances for mock casts and non-null assertions.
- Declare imports directly. Handle discarded promises by awaiting them,
  returning them or explicitly handling rejection in the background. A bare
  `void` cannot handle errors. Check async callbacks used in sync positions.
- Remove focused or disabled tests. Explain a genuinely conditional Playwright
  skip at the call site with a narrow suppression.
- The secret rule uses an entropy threshold of 53 to reduce false positives on
  paths and ordinary strings. Use synthetic fixtures, never real credentials.
  Check remaining findings with redaction and explain false positives inline.
  Keep Gitleaks in the commit and CI checks.
- Hono retains its four exceptions for declaration merging and Alpine JSX.
  React code must include all captured values in hook dependency arrays.

## Test and release

Run the consumer tests with each CLI version in the CI matrix. The suite copies
only exported package files into a temporary Git repo, runs the real CLI and
checks both passing inputs and expected failures.

```sh
npx --yes --ignore-scripts --package @biomejs/biome@2.6.11 -- node tests/presets.mjs
```

Bump `version` in `package.json`. Use a major for newly blocking rules. Tag
the tested merge commit after the PR passes and push the matching tag, for
example `v2.0.0`. Consumers update the range and refresh their lockfiles.
