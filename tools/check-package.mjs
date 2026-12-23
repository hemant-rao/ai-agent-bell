#!/usr/bin/env node
/**
 * Publish-surface guard.
 *
 * Runs `npm pack --dry-run`, then checks that:
 *   1. every public entry point declared in package.json is inside the tarball;
 *   2. required runtime, doc and adapter files are present;
 *   3. development-only files (tests, tools, CI, notes) never leak.
 *
 * A CLI that hooks into someone's agent has to ship exactly what it claims to:
 * a missing adapter or lib file breaks `setup` on a stranger's machine, and a
 * leaked test directory is dead weight in every global install.
 */
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))

function fail(message) {
  console.error(`\n✗ ${message}`)
  process.exitCode = 1
}

console.log('Packing the publish surface (dry run)…\n')

let raw
try {
  raw = execSync('npm pack --dry-run --json --ignore-scripts', {
    cwd: repoRoot,
    encoding: 'utf8',
  })
} catch (error) {
  fail(`npm pack failed.\n${error.stdout || error.message}`)
  process.exit(1)
}

const jsonStart = raw.indexOf('[')
if (jsonStart === -1) {
  fail(`Could not find JSON in npm pack output:\n${raw}`)
  process.exit(1)
}

let pack
try {
  pack = JSON.parse(raw.slice(jsonStart))[0]
} catch (error) {
  fail(`Could not parse npm pack output: ${error.message}`)
  process.exit(1)
}

const files = new Set((pack.files || []).map((file) => file.path.replace(/\\/g, '/')))
const normalized = (value) => String(value || '').replace(/^\.\//, '').replace(/\\/g, '/')

// Everything the CLI reads at runtime, plus the docs humans and agents read.
const required = [
  'package.json',
  'README.md',
  'LICENSE',
  'SECURITY.md',
  'AGENTS.md',
  'llms.txt',
  'index.mjs',
  'bin/ai-agent-bell.js',
  'lib/alarm.js',
  'lib/config.js',
  'lib/engine.js',
  'lib/integrations.js',
  'lib/recommend.js',
  'detectors/index.js',
  'detectors/completion.js',
  'detectors/input-required.js',
  'detectors/error.js',
  'detectors/warning.js',
  'notifications/sound.js',
  'notifications/desktop.js',
  'notifications/terminal.js',
  'adapters/opencode-plugin.js',
  'adapters/claude-settings-snippet.json',
  'adapters/codex-config-snippet.toml',
  'adapters/no-node-fallback.md',
]

const surface = new Set()
function addSurface(value) {
  if (typeof value === 'string' && value && !value.includes('*')) {
    surface.add(normalized(value))
  }
}

addSurface(pkg.main)

const rootExport = pkg.exports && pkg.exports['.']
if (typeof rootExport === 'string') {
  addSurface(rootExport)
} else if (rootExport && typeof rootExport === 'object') {
  Object.values(rootExport).forEach(addSurface)
}
if (pkg.exports && typeof pkg.exports['./package.json'] === 'string') {
  addSurface(pkg.exports['./package.json'])
}

// Every bin target must exist, or `npm i -g` installs a broken command.
Object.values(pkg.bin || {}).forEach(addSurface)

const forbiddenPrefixes = [
  'tests/',
  'tools/',
  'node_modules/',
  'memory/',
  '.github/',
  'playground/',
]
const forbiddenFiles = new Set([
  'MEMORY.md',
  '.gitignore',
  'jsconfig.json',
])

const missingRequired = required.filter((file) => !files.has(file))
const missingSurface = [...surface].filter((file) => !files.has(file))
const leaks = [...files].filter(
  (file) =>
    forbiddenPrefixes.some((prefix) => file.startsWith(prefix)) ||
    forbiddenFiles.has(file)
)

console.log(`Tarball: ${pkg.name}@${pkg.version}`)
console.log(
  `Files:   ${files.size} · packed ${(pack.size / 1024).toFixed(1)} kB · unpacked ${(
    pack.unpackedSize / 1024
  ).toFixed(1)} kB\n`
)

if (missingRequired.length) {
  fail(`Missing required publish files:\n  - ${missingRequired.join('\n  - ')}`)
} else {
  console.log(`✓ Required files present (${required.length})`)
}

if (missingSurface.length) {
  fail(
    `package.json points at files that are not in the tarball:\n  - ${missingSurface.join(
      '\n  - '
    )}`
  )
} else {
  console.log(`✓ Every entry point and bin target resolves inside the tarball (${surface.size})`)
}

if (leaks.length) {
  fail(`Development files leaked into the tarball:\n  - ${leaks.join('\n  - ')}`)
} else {
  console.log('✓ tests/, tools/, CI and notes are excluded')
}

if (process.exitCode) {
  console.error('\nPackage check failed.')
} else {
  console.log('\nPackage check passed. Safe to publish.')
}
