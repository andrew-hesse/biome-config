// Use the installed CLI as a consumer would. An unknown key, missing export,
// nested extends or mistyped override should make this test fail.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const cwd = mkdtempSync(join(tmpdir(), 'biome-consumer-'))

function write(name, content) {
  const target = join(cwd, name)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

function configure(...layers) {
  write('biome.json', JSON.stringify({ extends: layers.map((layer) => `${pkg.name}/${layer}`) }))
}

function check(files, expected = {}) {
  const result = spawnSync('biome', ['check', '--error-on-warnings', '--reporter=json', ...files], {
    cwd,
    encoding: 'utf8',
  })
  if (result.error) throw result.error
  const { diagnostics } = JSON.parse(result.stdout)
  const errors = diagnostics.filter((d) => ['error', 'warning', 'fatal'].includes(d.severity))
  const actual = errors.map((d) => [d.location.path, d.category, d.severity])
  const wanted = Object.entries(expected).map(([path, category]) => [path, category, 'error'])
  assert.deepEqual(actual.sort(), wanted.sort(), JSON.stringify(actual))
  assert.equal(result.status, wanted.length ? 1 : 0, result.stderr)
}

try {
  execFileSync('git', ['init', '--quiet'], { cwd })
  const dep = join(cwd, 'node_modules', pkg.name)
  mkdirSync(dep, { recursive: true })
  for (const f of ['package.json', ...pkg.files]) copyFileSync(join(root, f), join(dep, f))
  write('package.json', '{"name":"consumer","dependencies":{"react":"19.0.0"}}')
  write('.gitignore', 'ignored.ts\n')
  configure('base')
  write('ready.ts', "export const value = 'ok'\n")
  write('ready.test.ts', 'export function fixture(value: any) {\n  return value!.id\n}\n')
  for (const path of ['ignored.ts', 'dist/fail.ts', 'src/generated/fail.ts']) {
    write(path, 'this should never be parsed')
  }
  check(['ready.ts', 'ready.test.ts', 'ignored.ts', 'dist', 'src'])
  const fixtures = [
    ['any', 'export type Example = any', 'suspicious/noExplicitAny'],
    ['deps', "import 'undeclared-package'", 'correctness/noUndeclaredDependencies'],
    ['focus', "test.only('case', () => {})", 'suspicious/noFocusedTests'],
    ['skipped', "test.skip('case', () => {})", 'suspicious/noSkippedTests'],
    ['floating', 'async function work() {}\nwork()', 'nursery/noFloatingPromises'],
    [
      'misused',
      'async function work() {}\nif (work()) console.log(1)',
      'nursery/noMisusedPromises',
    ],
    ['unused', 'const value = 1', 'correctness/noUnusedVariables'],
    ['protocol', "import 'fs'", 'style/useNodejsImportProtocol'],
    [
      'secret',
      "export const example = '" +
        Array.from({ length: 64 }, (_, i) =>
          String.fromCharCode(48 + ((i * 17) % 64)).replace('\\', 'p'),
        ).join('') +
        "'",
      'security/noSecrets',
    ],
  ]
  for (const [name, source, rule] of fixtures) {
    write(`${name}.ts`, `${source}\n`)
    check([`${name}.ts`], { [`${name}.ts`]: `lint/${rule}` })
  }
  write(
    'imports.ts',
    "import { join } from 'node:path'\nimport { tmpdir } from 'node:os'\n\nexport const path = join(tmpdir(), 'test')\n",
  )
  check(['imports.ts'], { 'imports.ts': 'assist/source/organizeImports' })
  write('format.ts', 'export const text = "hello";\n')
  check(['format.ts'], { 'format.ts': 'format' })
  write('icon.tsx', 'export const icon = (\n  <svg>\n    <path d="M0 0" />\n  </svg>\n)\n')
  check(['icon.tsx'], { 'icon.tsx': 'lint/a11y/noSvgWithoutTitle' })
  configure('base', 'hono')
  check(['icon.tsx', 'any.ts'], { 'any.ts': 'lint/suspicious/noExplicitAny' })
  configure('base', 'react')
  write(
    'hook.ts',
    "import { useEffect } from 'react'\n\nexport function useLog(id: string) {\n  useEffect(() => {\n    console.log(id)\n  }, [])\n}\n",
  )
  check(['hook.ts'], { 'hook.ts': 'lint/correctness/useExhaustiveDependencies' })
  console.log('Passed consumer checks for base, Hono and React')
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
