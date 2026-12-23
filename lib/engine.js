'use strict';

// Stable engine copy + hook commands.
//
// Hooks and the OpenCode plugin must never depend on WHERE the package was
// run from: `npx ai-agent-bell setup` runs from a throwaway npm cache, and a
// global install moves whenever the user switches Node versions. So `setup`
// copies the runtime files into ONE stable home-directory folder:
//
//   ~/.config/ai-agent-bell/engine/
//
// and every hook runs `node "<that folder>/bin/ai-agent-bell.js" --event X`.
// That is local (no npx, no registry lookup, no network on every turn), works
// in cmd, PowerShell, bash and zsh alike (the only quoted token is an
// argument), and keeps ringing even if the npm cache is cleaned.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PKG_ROOT = path.join(__dirname, '..');

// Runtime pieces the engine needs. package.json is required: it pins
// "type": "commonjs" for the copied .js files (a stray package.json higher up
// in the home folder can never flip them to ESM) and carries the version.
const ENGINE_ITEMS = ['package.json', 'LICENSE', 'bin', 'lib', 'detectors', 'notifications', 'adapters'];

function appDir() {
  return path.join(os.homedir(), '.config', 'ai-agent-bell');
}

function engineDir() {
  return path.join(appDir(), 'engine');
}

function engineCli() {
  return path.join(engineDir(), 'bin', 'ai-agent-bell.js');
}

function pkgVersion(root = PKG_ROOT) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || '';
  } catch (_) {
    return '';
  }
}

function copyRecursive(src, dest) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const name of fs.readdirSync(src)) copyRecursive(path.join(src, name), path.join(dest, name));
  } else if (st.isFile()) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function samePath(a, b) {
  const norm = (p) => {
    const r = path.resolve(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  return norm(a) === norm(b);
}

/**
 * Copy (or refresh) the engine. Staged into a temp sibling and swapped in,
 * so a half-written engine is never what a hook runs. Returns
 * { dir, cli, version, updated }.
 */
function installEngine() {
  const dest = engineDir();
  const version = pkgVersion();
  if (samePath(PKG_ROOT, dest)) {
    // setup was run from the engine itself: nothing to copy.
    return { dir: dest, cli: engineCli(), version, updated: false };
  }
  const existed = fs.existsSync(dest);
  const stage = `${dest}.stage-${process.pid}-${Date.now()}`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  // Leftovers from an interrupted earlier run (power loss, killed process).
  try {
    const base = path.basename(dest);
    for (const name of fs.readdirSync(path.dirname(dest))) {
      if (name.startsWith(`${base}.stage-`) || name.startsWith(`${base}.old-`)) {
        fs.rmSync(path.join(path.dirname(dest), name), { recursive: true, force: true });
      }
    }
  } catch (_) {
    /* best effort */
  }
  try {
    for (const item of ENGINE_ITEMS) {
      const src = path.join(PKG_ROOT, item);
      if (fs.existsSync(src)) copyRecursive(src, path.join(stage, item));
    }
    let swapped = false;
    if (existed) {
      const old = `${dest}.old-${process.pid}-${Date.now()}`;
      try {
        fs.renameSync(dest, old);
        try {
          fs.renameSync(stage, dest);
          swapped = true;
        } catch (e) {
          fs.renameSync(old, dest); // put the working engine back
          throw e;
        }
        fs.rmSync(old, { recursive: true, force: true });
      } catch (_) {
        // A locked folder (antivirus, indexer) refuses the rename: overwrite
        // in place instead. Files are small and copied whole.
        if (!swapped) copyRecursive(stage, dest);
      }
    } else {
      fs.renameSync(stage, dest);
      swapped = true;
    }
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
  return { dir: dest, cli: engineCli(), version, updated: existed };
}

/**
 * The shell command a hook runs. Forward slashes work for node on every OS
 * and need no escaping in any shell. A path holding characters some shell
 * would expand (" $ ` % !) falls back to a version-PINNED npx call, never
 * an unpinned "latest".
 */
function hookCommand(event, cli = engineCli()) {
  const p = String(cli).replace(/\\/g, '/');
  if (/["$`%!\r\n]/.test(p)) return `npx -y ai-agent-bell@${pkgVersion() || 'latest'} --event ${event}`;
  return `node "${p}" --event ${event}`;
}

/**
 * Windows 8.3 short path for `p`, or null when there is none.
 *
 * Only used to squeeze a space out of the engine path for Muse Code (see
 * museHookCommand). PowerShell is already this package's Windows sound
 * backend, so this adds no new dependency. 8.3 names can be switched off
 * per volume, so the result is verified (space-free and on disk) before use.
 */
function shortPathWin(p) {
  if (process.platform !== 'win32') return null;
  const target = path.resolve(p).replace(/\//g, '\\');
  const ps =
    'try{$f=New-Object -ComObject Scripting.FileSystemObject;' +
    '[Console]::Out.Write($f.GetFile([Environment]::GetEnvironmentVariable("AAB_TARGET")).ShortPath)}catch{exit 1}';
  let out;
  try {
    out = require('node:child_process').execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { encoding: 'utf8', env: { ...process.env, AAB_TARGET: target }, timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] }
    );
  } catch (_) {
    return null;
  }
  const short = String(out || '').trim();
  if (!short || /\s/.test(short)) return null;
  try {
    return fs.statSync(short).isFile() ? short : null;
  } catch (_) {
    return null;
  }
}

/**
 * The hook command for Muse Code, which is NOT the same as hookCommand().
 *
 * Verified against muse 1.5.4: Muse splits a hook command on whitespace and
 * does NOT honour quotes of any kind — a quoted path arrives at node with the
 * quote characters still in it ("Cannot find module '...\"C:\\...\"'"). So the
 * script path must be bare, and must itself contain no space. When the engine
 * path does hold a space (a Windows account name like "John Smith"), the 8.3
 * short path is tried; if that is unavailable there is no spelling Muse can
 * run, and the caller reports that instead of writing a hook that never fires.
 *
 * `--quiet` is not cosmetic: Muse reads a hook's stdout and, when it STARTS
 * with JSON punctuation, parses it as hook output. The normal status line
 * begins "[ai-agent-bell] ...", so Muse rejected it ("malformed_output: hook
 * stdout started as JSON but did not parse") and marked every ring a failed
 * hook. Muse captures that stdout rather than showing it, so silencing it
 * costs the user nothing.
 *
 * @returns {string|null} the command, or null when none can be built.
 */
function museHookCommand(event, cli = engineCli()) {
  let p = String(cli).replace(/\\/g, '/');
  if (/\s/.test(p)) {
    const short = shortPathWin(cli);
    if (!short) return null;
    p = short.replace(/\\/g, '/');
  }
  // Nothing below is expected after the space check above, but a shell
  // metacharacter in the path would still break the command.
  if (/["\'$`%!;&|<>\r\n]/.test(p)) return null;
  return `node ${p} --event ${event} --quiet`;
}

/** Does a hook command string belong to this package (any brand, any era)? */
function isOurCommand(cmd) {
  return typeof cmd === 'string' && /ai-agent-bell|ai-task-alarm|\bai-alarm\b/.test(cmd);
}

/** Pull the script path back out of a command written by hookCommand(). */
function cliFromCommand(cmd) {
  const s = String(cmd || '');
  const quoted = /^node\s+"([^"]+)"/.exec(s);
  if (quoted) return quoted[1];
  // Muse's unquoted form: node <path> --event <name>.
  const bare = /^node\s+(\S+)\s+--event\b/.exec(s);
  return bare ? bare[1] : null;
}

module.exports = {
  ENGINE_ITEMS,
  appDir,
  engineDir,
  engineCli,
  pkgVersion,
  installEngine,
  hookCommand,
  museHookCommand,
  isOurCommand,
  cliFromCommand,
};
