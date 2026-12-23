'use strict';

// Per-tool wiring: setup, uninstall and doctor for OpenCode, Claude Code,
// Codex CLI and Muse Code. Design rule: touches ONLY home-directory files
// (~/.config/opencode, ~/.config/ai-agent-bell, ~/.claude, ~/.codex,
// ~/.config/muse). It
// NEVER writes into a project, NEVER adds a dependency, NEVER affects a build,
// and NEVER deletes or rewrites anything it did not create.
//
// Every function returns { ok, line } so the CLI can print one plain line
// per tool and set a non-zero exit code when something needs attention.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('./config');
const engine = require('./engine');
const detectors = require('../detectors');
const sound = require('../notifications/sound');

const KNOWN_TOOLS = ['opencode', 'claude', 'codex', 'muse'];

// Claude Code hook events -> our alarm kinds.
const CLAUDE_EVENTS = [
  ['Stop', 'complete'], // response/turn finished (NOT whole task)
  ['StopFailure', 'error'], // turn ended on an API error
  ['Notification', 'question'], // actionable input only (matcher below)
];
// Notification fires for many non-actionable types too (auth, quota,
// elicitation results...). Ring only for types where the user must act.
const INPUT_NOTIFICATIONS =
  'permission_prompt|idle_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input';

// Muse Code hook events -> our alarm kinds. Muse accepts the Claude/Codex
// ("foreign") hook shape in its user settings, and its payload is
// Claude-compatible, so the same three moments map straight across.
// Verified against muse 1.5.4 via `hook/list` and real hook runs.
//
// Notification is registered WITHOUT a matcher, unlike Claude Code. Muse
// documents Notification as firing "when the agent needs your approval", so
// there is nothing non-actionable to filter out; and an unverified matcher
// would silently drop every ring instead of narrowing them.
const MUSE_EVENTS = [
  ['Stop', 'complete'], // turn finished
  ['StopFailure', 'error'], // turn ended in a final model failure
  ['Notification', 'question'], // agent needs your approval
];

// Muse refuses to start at all when settings.json has no schema_version
// ("malformed settings file"), so a file we create must carry it.
const MUSE_SCHEMA_VERSION = 1;

// Hook timeout, derived (never guessed): the longest pattern at the maximum
// repeat count plus startup headroom. PowerShell can take 10-30 s to start on
// a busy Windows machine (antivirus scans every launch), so the headroom is
// generous; the alarm still ends as soon as its rounds are played.
const STARTUP_HEADROOM_MS = 60000;
const HOOK_TIMEOUT_S = Math.ceil(
  (config.MAX_TIMES * Math.max(...detectors.ALL.map((d) => sound.roundMs(d))) + STARTUP_HEADROOM_MS) / 1000
);

const CODEX_MARK = '# >>> ai-agent-bell (global, safe to delete) >>>';
const CODEX_END = '# <<< ai-agent-bell <<<';
const CODEX_OLD_MARK = '# >>> ai-task-alarm (global, safe to delete) >>>';
const CODEX_OLD_END = '# <<< ai-task-alarm <<<';

// ------------------------------------------------------------- helpers ---

function home() {
  return os.homedir();
}

function paths() {
  return {
    opencodeDir: path.join(home(), '.config', 'opencode'),
    opencodePlugin: path.join(home(), '.config', 'opencode', 'plugins', 'ai-agent-bell.js'),
    claudeDir: path.join(home(), '.claude'),
    claudeSettings: path.join(home(), '.claude', 'settings.json'),
    codexDir: path.join(home(), '.codex'),
    codexConfig: path.join(home(), '.codex', 'config.toml'),
    museDir: path.join(xdgConfigHome(), 'muse'),
    museSettings: path.join(xdgConfigHome(), 'muse', 'settings.json'),
  };
}

/**
 * Where Muse keeps user settings: $XDG_CONFIG_HOME/muse, else ~/.config/muse
 * — on Windows too (it does NOT use %APPDATA% or ~/.muse).
 */
function xdgConfigHome() {
  const xdg = process.env.XDG_CONFIG_HOME;
  return xdg && xdg.trim() ? xdg.trim() : path.join(home(), '.config');
}

function plural(n, one, many) {
  return n === 1 ? one : many;
}

/** Write via temp file + rename so a crash never leaves a half-written file. */
function writeFileAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch (_) {
    // Some editors/tools hold the file open on Windows (rename -> EPERM):
    // fall back to a direct write, which is what every editor does.
    try {
      fs.rmSync(tmp, { force: true });
    } catch (__) {}
    fs.writeFileSync(file, text);
  }
}

/** { data } | { missing: true } | { corrupt: true, error } — never throws. */
function readJson(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { missing: true, data: null };
    return { corrupt: true, error: err && err.message ? err.message : String(err) };
  }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1); // BOM from some Windows editors
  if (raw.trim() === '') return { data: null };
  try {
    return { data: JSON.parse(raw), raw };
  } catch (err) {
    return { corrupt: true, error: err && err.message ? err.message : String(err) };
  }
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isOurHook(h) {
  return isPlainObject(h) && engine.isOurCommand(h.command);
}

function hasOldBrand(s) {
  return typeof s === 'string' && (s.includes('ai-task-alarm') || /\bai-alarm\b/.test(s));
}

/** Script path a hook/plugin points at, or null when it is not a path. */
function cliPathExists(cli) {
  if (!cli) return false;
  try {
    return fs.statSync(cli).isFile();
  } catch (_) {
    return false;
  }
}

// ------------------------------------------------------------ OpenCode ---

function setupOpencode(cli) {
  // Global plugin dir is auto-loaded by opencode at startup. No opencode.json
  // edit needed, no project file touched. The engine CLI path is baked in so
  // the tiny dispatcher always finds the real engine.
  const p = paths();
  const dir = path.dirname(p.opencodePlugin);
  fs.mkdirSync(dir, { recursive: true });
  const src = path.join(__dirname, '..', 'adapters', 'opencode-plugin.js');
  let body = fs.readFileSync(src, 'utf8');
  // Replace the whole quoted tokens so the baked file holds valid JS strings.
  // NODE_BIN is setup's own node binary: the plugin must never spawn
  // process.execPath (inside opencode that is the opencode binary, which
  // cannot run JS and fails silently). An unbaked (hand-copied) file keeps
  // the harmless placeholders and falls back to inline beeps / PATH node.
  body = body.split(`'__CLI_ABS_PATH__'`).join(JSON.stringify(cli));
  body = body.split(`'__NODE_BIN_PATH__'`).join(JSON.stringify(process.execPath));
  const existed = fs.existsSync(p.opencodePlugin);
  const same = existed && fs.readFileSync(p.opencodePlugin, 'utf8') === body;
  if (!same) writeFileAtomic(p.opencodePlugin, body);
  // Remove our own pre-release copy so two plugins never ring twice.
  let legacyNote = '';
  try {
    const legacy = path.join(dir, 'ai-task-alarm.js');
    if (fs.existsSync(legacy)) {
      fs.unlinkSync(legacy);
      legacyNote = ' (old ai-task-alarm.js copy removed)';
    }
  } catch (_) {
    /* best effort */
  }
  // Foreign DIY plugins sometimes spawn `powershell -WindowStyle Hidden`
  // without hiding their own window: that child shares YOUR console and the
  // flag hides/minimizes it on every alarm. Warn only — never delete files
  // we did not create.
  let rogueNote = '';
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f === 'ai-agent-bell.js' || !/\.(js|mjs|ts)$/i.test(f)) continue;
      if (/-WindowStyle/i.test(fs.readFileSync(path.join(dir, f), 'utf8'))) {
        console.error(
          `ai-agent-bell: warning: ${path.join(dir, f)} uses -WindowStyle Hidden, ` +
            `which minimizes your terminal on every alarm. Disable or delete that file ` +
            `(this bell already covers those events).`
        );
        rogueNote = ' (warning: an old plugin is still active — see above)';
        break;
      }
    }
  } catch (_) {
    /* best effort */
  }
  const verb = !existed ? 'installed' : same ? 'already up to date' : 'updated';
  return { ok: true, line: `OpenCode: alarm plugin ${verb} at ${p.opencodePlugin}${legacyNote}${rogueNote}` };
}

function isOurPluginFile(file) {
  try {
    const s = fs.readFileSync(file, 'utf8');
    return s.includes("id: 'ai-agent-bell'") || s.includes('ai-agent-bell — standalone global opencode plugin');
  } catch (_) {
    return false;
  }
}

function uninstallOpencode() {
  const p = paths();
  const removed = [];
  for (const f of [p.opencodePlugin, path.join(path.dirname(p.opencodePlugin), 'ai-task-alarm.js')]) {
    if (fs.existsSync(f) && (isOurPluginFile(f) || path.basename(f) === 'ai-task-alarm.js')) {
      try {
        fs.unlinkSync(f);
        removed.push(f);
      } catch (e) {
        return { ok: false, line: `OpenCode: could not remove ${f} (${e.message})` };
      }
    }
  }
  return {
    ok: true,
    line: removed.length ? `OpenCode: alarm plugin removed (${removed.join(', ')})` : 'OpenCode: nothing to remove',
  };
}

function bakedConst(src, name) {
  const m = new RegExp(`^const ${name} = (".*");$`, 'm').exec(src);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch (_) {
    return null;
  }
}

function doctorOpencode(report) {
  const p = paths();
  if (!fs.existsSync(p.opencodePlugin)) {
    if (fs.existsSync(p.opencodeDir)) report('warn', 'OpenCode: plugin not installed — run: ai-agent-bell setup --tools opencode');
    else report('skip', 'OpenCode: not found on this machine (skipped)');
    return;
  }
  const src = fs.readFileSync(p.opencodePlugin, 'utf8');
  const cli = bakedConst(src, 'CLI_JS');
  const node = bakedConst(src, 'NODE_BIN');
  if (!src.includes('export default {')) {
    report('fail', `OpenCode: ${p.opencodePlugin} is an old plugin shape — run: ai-agent-bell setup`);
  } else if (!cliPathExists(cli)) {
    report('fail', `OpenCode: plugin points at a missing engine (${cli || 'not baked'}) — run: ai-agent-bell setup`);
  } else {
    report('ok', `OpenCode: plugin installed, engine ${cli}`);
  }
  if (node && !fs.existsSync(node)) {
    report('warn', `OpenCode: baked node (${node}) is gone; the plugin falls back to "node" on PATH — re-run setup`);
  }
}

// --------------------------------------------------------- Claude Code ---

/**
 * Replace our hook entries in a Claude hook-group array: the first one is
 * refreshed in place (position and the user's own matcher kept), duplicates
 * are dropped, foreign hooks are never touched. Appends a new group if none.
 */
function upsertClaudeGroups(arr, fresh, matcher) {
  let placed = false;
  let changed = 0;
  let oldBrand = 0;
  const out = [];
  for (const group of arr) {
    if (!isPlainObject(group) || !Array.isArray(group.hooks)) {
      out.push(group);
      continue;
    }
    if (!group.hooks.some(isOurHook)) {
      out.push(group);
      continue;
    }
    const hooks = [];
    let placedHere = false;
    for (const h of group.hooks) {
      if (!isOurHook(h)) {
        hooks.push(h);
        continue;
      }
      if (hasOldBrand(h.command)) oldBrand++;
      if (placed) {
        changed++; // duplicate of ours: drop it so nothing rings twice
        continue;
      }
      placed = true;
      placedHere = true;
      const next = {
        ...h,
        type: 'command',
        command: fresh.command,
        timeout: Math.max(Number(h.timeout) || 0, fresh.timeout),
      };
      if (JSON.stringify(next) !== JSON.stringify(h)) changed++;
      hooks.push(next);
    }
    if (!hooks.length) continue;
    const g = { ...group, hooks };
    if (placedHere && matcher && !g.matcher && hooks.every(isOurHook)) {
      g.matcher = matcher; // backfill current filtering on old entries
      changed++;
    }
    out.push(g);
  }
  let added = false;
  if (!placed) {
    out.push(matcher ? { matcher, hooks: [fresh] } : { hooks: [fresh] });
    added = true;
  }
  return { arr: out, changed, added, oldBrand };
}

/** Remove our hook entries from a group array; returns { arr, removed }. */
function stripClaudeGroups(arr) {
  let removed = 0;
  const out = [];
  for (const group of arr) {
    if (!isPlainObject(group) || !Array.isArray(group.hooks) || !group.hooks.some(isOurHook)) {
      out.push(group);
      continue;
    }
    const hooks = group.hooks.filter((h) => !isOurHook(h));
    removed += group.hooks.length - hooks.length;
    if (hooks.length) out.push({ ...group, hooks });
  }
  return { arr: out, removed };
}

function loadClaude() {
  const file = paths().claudeSettings;
  const loaded = readJson(file);
  if (loaded.corrupt) {
    return {
      file,
      error:
        `Claude Code: skipped — ${file} is not valid JSON (${loaded.error}). ` +
        'Nothing was changed. Fix the file (or delete it), then run setup again.',
    };
  }
  const cfg = loaded.data === null || loaded.data === undefined ? {} : loaded.data;
  if (!isPlainObject(cfg)) {
    return { file, error: `Claude Code: skipped — ${file} is not a JSON object. Nothing was changed.` };
  }
  if (cfg.hooks !== undefined && !isPlainObject(cfg.hooks)) {
    return { file, error: `Claude Code: skipped — "hooks" in ${file} is not an object. Nothing was changed.` };
  }
  return { file, cfg, before: loaded.raw === undefined ? null : JSON.stringify(loaded.data), existed: !loaded.missing };
}

function setupClaude(cli) {
  const st = loadClaude();
  if (st.error) return { ok: false, line: st.error };
  const { file, cfg } = st;
  cfg.hooks = cfg.hooks || {};

  // 1.0.x wrote its groups at the TOP level of settings.json, where Claude
  // Code never reads hooks (so they never rang). Take ours out of there;
  // foreign top-level data stays exactly as it is.
  let moved = 0;
  for (const [key] of CLAUDE_EVENTS) {
    if (!Array.isArray(cfg[key])) continue;
    const { arr, removed } = stripClaudeGroups(cfg[key]);
    if (!removed) continue;
    moved += removed;
    if (arr.length) cfg[key] = arr;
    else delete cfg[key];
  }

  const skipped = [];
  let changed = 0;
  let added = 0;
  let oldBrand = 0;
  for (const [key, kind] of CLAUDE_EVENTS) {
    const cur = cfg.hooks[key];
    if (cur !== undefined && !Array.isArray(cur)) {
      skipped.push(key); // unexpected user shape — leave their data alone
      continue;
    }
    const fresh = { type: 'command', command: engine.hookCommand(kind, cli), timeout: HOOK_TIMEOUT_S };
    const res = upsertClaudeGroups(cur || [], fresh, key === 'Notification' ? INPUT_NOTIFICATIONS : null);
    cfg.hooks[key] = res.arr;
    changed += res.changed;
    oldBrand += res.oldBrand;
    if (res.added) added++;
  }

  const text = JSON.stringify(cfg, null, 2) + '\n';
  const unchanged = st.before !== null && JSON.stringify(cfg) === st.before;
  if (!unchanged) writeFileAtomic(file, text);

  const notes = [];
  if (moved) {
    notes.push(
      `moved ${moved} alarm ${plural(moved, 'entry', 'entries')} into "hooks" — older versions put ` +
        'them where Claude Code never reads them'
    );
  }
  if (oldBrand) notes.push(`updated ${oldBrand} old alarm ${plural(oldBrand, 'entry', 'entries')} to the new name`);
  else if (changed) notes.push(`updated ${changed} old alarm ${plural(changed, 'entry', 'entries')} to the new format`);
  if (skipped.length) notes.push(`left your custom settings untouched: ${skipped.join(', ')}`);
  const extra = notes.length ? ` (${notes.join('; ')})` : '';
  let verb;
  if (unchanged) verb = 'already set up in';
  else if (added === CLAUDE_EVENTS.length && !moved) verb = 'added to';
  else verb = 'updated in';
  return { ok: skipped.length === 0, line: `Claude Code: alarm settings ${verb} ${file}${extra}` };
}

function uninstallClaude() {
  const st = loadClaude();
  if (st.error) return { ok: false, line: st.error.replace('skipped', 'not changed') };
  const { file, cfg } = st;
  if (!st.existed) return { ok: true, line: 'Claude Code: nothing to remove' };
  let removed = 0;
  const containers = [cfg];
  if (isPlainObject(cfg.hooks)) containers.push(cfg.hooks);
  for (const box of containers) {
    for (const [key] of CLAUDE_EVENTS) {
      if (!Array.isArray(box[key])) continue;
      const res = stripClaudeGroups(box[key]);
      if (!res.removed) continue;
      removed += res.removed;
      if (res.arr.length) box[key] = res.arr;
      else delete box[key];
    }
  }
  if (!removed) return { ok: true, line: 'Claude Code: nothing to remove' };
  writeFileAtomic(file, JSON.stringify(cfg, null, 2) + '\n');
  return { ok: true, line: `Claude Code: removed ${removed} alarm ${plural(removed, 'hook', 'hooks')} from ${file}` };
}

function doctorClaude(report) {
  const p = paths();
  if (!fs.existsSync(p.claudeSettings)) {
    if (fs.existsSync(p.claudeDir)) report('warn', 'Claude Code: not set up — run: ai-agent-bell setup --tools claude');
    else report('skip', 'Claude Code: not found on this machine (skipped)');
    return;
  }
  const st = loadClaude();
  if (st.error) {
    report('fail', st.error.replace('skipped — ', ''));
    return;
  }
  const cfg = st.cfg;
  const misplaced = CLAUDE_EVENTS.some(([k]) => Array.isArray(cfg[k]) && cfg[k].some((g) => g && Array.isArray(g.hooks) && g.hooks.some(isOurHook)));
  if (misplaced) report('fail', 'Claude Code: alarm hooks sit outside "hooks" (never run) — run: ai-agent-bell setup');
  const hooks = isPlainObject(cfg.hooks) ? cfg.hooks : {};
  const missing = [];
  const broken = [];
  const npx = [];
  for (const [key] of CLAUDE_EVENTS) {
    const ours = (Array.isArray(hooks[key]) ? hooks[key] : [])
      .flatMap((g) => (g && Array.isArray(g.hooks) ? g.hooks : []))
      .filter(isOurHook);
    if (!ours.length) {
      missing.push(key);
      continue;
    }
    for (const h of ours) {
      const cli = engine.cliFromCommand(h.command);
      if (cli) {
        if (!cliPathExists(cli)) broken.push(key);
      } else if (/\bnpx\b/.test(h.command)) npx.push(key);
    }
  }
  if (missing.length === CLAUDE_EVENTS.length) {
    if (!misplaced) report('warn', 'Claude Code: not set up — run: ai-agent-bell setup --tools claude');
    return;
  }
  if (missing.length) report('warn', `Claude Code: missing ${missing.join(', ')} hook — run: ai-agent-bell setup`);
  if (broken.length) report('fail', `Claude Code: ${broken.join(', ')} hook points at a missing engine — run: ai-agent-bell setup`);
  if (npx.length) report('warn', `Claude Code: ${npx.join(', ')} hook still uses npx (network on every ring) — run: ai-agent-bell setup`);
  if (!broken.length && !misplaced && !missing.length) report('ok', `Claude Code: hooks active in ${p.claudeSettings}`);
}

// --------------------------------------------------------------- Codex ---

function codexBlock(cli) {
  // JSON string syntax is valid TOML basic-string syntax (\" \\ \uXXXX).
  const q = (s) => JSON.stringify(s);
  return [
    CODEX_MARK,
    '[[hooks.Stop]]',
    '[[hooks.Stop.hooks]]',
    'type = "command"',
    `command = ${q(engine.hookCommand('complete', cli))}`,
    '[[hooks.PermissionRequest]]',
    'matcher = ".*"',
    '[[hooks.PermissionRequest.hooks]]',
    'type = "command"',
    `command = ${q(engine.hookCommand('question', cli))}`,
    CODEX_END,
  ];
}

/** Locate our marked block: { start, end } line indexes, or null / { broken }. */
function findCodexBlock(lines) {
  const start = lines.findIndex((l) => l.trim() === CODEX_MARK || l.trim() === CODEX_OLD_MARK);
  if (start < 0) return null;
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === CODEX_END || t === CODEX_OLD_END) {
      end = i;
      break;
    }
    if (t === CODEX_MARK || t === CODEX_OLD_MARK) break;
  }
  return end < 0 ? { broken: true, start } : { start, end };
}

// A top-level `notify` line pointing at us (pre-hooks era) would ring a
// second time next to [[hooks.Stop]]; unrelated user `notify` lines stay.
function isOurNotifyLine(l) {
  return /^\s*notify\s*=/.test(l) && engine.isOurCommand(l);
}

function readText(file) {
  try {
    let s = fs.readFileSync(file, 'utf8');
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    return s;
  } catch (_) {
    return null;
  }
}

function setupCodex(cli) {
  // Global file only: ~/.codex/config.toml. Project .codex/ untouched.
  // A top-level `notify` key is deliberately NOT written: if the user already
  // has one, a second key would be a duplicate-TOML-key parse error.
  const file = paths().codexConfig;
  const cur = readText(file);
  const text = cur === null ? '' : cur;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.split(/\r?\n/);
  const block = codexBlock(cli);
  const found = findCodexBlock(lines);
  if (found && found.broken) {
    return {
      ok: false,
      line: `Codex: skipped — the ai-agent-bell block in ${file} has no end marker. Nothing was changed; delete that block, then run setup again.`,
    };
  }
  let verb;
  if (found) {
    const old = lines.slice(found.start, found.end + 1);
    const wasOld = old.some((l) => hasOldBrand(l) || isOurNotifyLine(l) || /\bnpx\b/.test(l)) || !old.some((l) => l.includes('[[hooks.Stop]]'));
    lines.splice(found.start, found.end - found.start + 1, ...block);
    verb = wasOld ? 'updated to the new format in' : 'refreshed in';
  } else {
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    if (lines.length) lines.push('');
    lines.push(...block, '');
    verb = 'added to';
  }
  const before = lines.length;
  lines = lines.filter((l) => !isOurNotifyLine(l));
  if (lines.length !== before && verb === 'refreshed in') verb = 'updated to the new format in';
  let out = lines.join(eol);
  if (!out.endsWith(eol)) out += eol;
  if (out === text) return { ok: true, line: `Codex: alarm settings already set up in ${file}` };
  writeFileAtomic(file, out);
  const note = verb === 'updated to the new format in' ? ' (old setting removed)' : '';
  return { ok: true, line: `Codex: alarm settings ${verb} ${file}${note}` };
}

function uninstallCodex() {
  const file = paths().codexConfig;
  const text = readText(file);
  if (text === null) return { ok: true, line: 'Codex: nothing to remove' };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.split(/\r?\n/);
  const found = findCodexBlock(lines);
  if (found && found.broken) {
    return { ok: false, line: `Codex: the ai-agent-bell block in ${file} has no end marker — remove it by hand.` };
  }
  let removed = false;
  if (found) {
    let start = found.start;
    if (start > 0 && lines[start - 1].trim() === '') start--; // the blank line setup added
    lines.splice(start, found.end - start + 1);
    removed = true;
  }
  const before = lines.length;
  lines = lines.filter((l) => !isOurNotifyLine(l));
  if (lines.length !== before) removed = true;
  if (!removed) return { ok: true, line: 'Codex: nothing to remove' };
  let out = lines.join(eol);
  if (out.trim() !== '' && !out.endsWith(eol)) out += eol;
  writeFileAtomic(file, out);
  return { ok: true, line: `Codex: alarm block removed from ${file}` };
}

function doctorCodex(report) {
  const p = paths();
  const text = readText(p.codexConfig);
  if (text === null) {
    if (fs.existsSync(p.codexDir)) report('warn', 'Codex: not set up — run: ai-agent-bell setup --tools codex');
    else report('skip', 'Codex: not found on this machine (skipped)');
    return;
  }
  const lines = text.split(/\r?\n/);
  const found = findCodexBlock(lines);
  if (!found) {
    report('warn', 'Codex: not set up — run: ai-agent-bell setup --tools codex');
    return;
  }
  if (found.broken) {
    report('fail', `Codex: the ai-agent-bell block in ${p.codexConfig} has no end marker`);
    return;
  }
  const blockLines = lines.slice(found.start, found.end + 1);
  const cmds = blockLines
    .map((l) => /^\s*command\s*=\s*(".*")\s*$/.exec(l))
    .filter(Boolean)
    .map((m) => {
      try {
        return JSON.parse(m[1]);
      } catch (_) {
        return '';
      }
    });
  const missing = cmds.map(engine.cliFromCommand).filter((c) => c && !cliPathExists(c));
  if (missing.length) report('fail', 'Codex: hooks point at a missing engine — run: ai-agent-bell setup');
  else if (cmds.some((c) => /\bnpx\b/.test(c)) || blockLines.some(hasOldBrand))
    report('warn', 'Codex: old-format hooks (npx, network on every ring) — run: ai-agent-bell setup');
  else report('ok', `Codex: hooks active in ${p.codexConfig}`);
}

// ----------------------------------------------------------- Muse Code ---

// Muse's settings.json also holds the user's provider, model and other real
// settings, so every read is strict (a parse failure skips the tool and
// changes nothing) and every write preserves keys we did not add.
function loadMuse() {
  const file = paths().museSettings;
  const loaded = readJson(file);
  if (loaded.corrupt) {
    return {
      file,
      error:
        `Muse Code: skipped — ${file} is not valid JSON (${loaded.error}). ` +
        'Nothing was changed. Fix the file (or delete it), then run setup again.',
    };
  }
  const cfg = loaded.data === null || loaded.data === undefined ? {} : loaded.data;
  if (!isPlainObject(cfg)) {
    return { file, error: `Muse Code: skipped — ${file} is not a JSON object. Nothing was changed.` };
  }
  if (cfg.hooks !== undefined && !isPlainObject(cfg.hooks)) {
    return { file, error: `Muse Code: skipped — "hooks" in ${file} is not an object. Nothing was changed.` };
  }
  return { file, cfg, before: loaded.raw === undefined ? null : JSON.stringify(loaded.data), existed: !loaded.missing };
}

function setupMuse(cli) {
  const st = loadMuse();
  if (st.error) return { ok: false, line: st.error };
  const { file, cfg } = st;

  // Build every command up front: if the engine path cannot be spelled in a
  // way Muse can run, write nothing rather than a hook that never fires.
  const commands = {};
  for (const [key, kind] of MUSE_EVENTS) {
    const cmd = engine.museHookCommand(kind, cli);
    if (!cmd) {
      return {
        ok: false,
        line:
          `Muse Code: skipped — Muse splits hook commands on spaces and ignores quotes, and the engine path ` +
          `(${cli}) contains a space with no 8.3 short name available. Nothing was changed. ` +
          'The other tools are unaffected; OpenCode, Claude Code and Codex still ring.',
      };
    }
    commands[key] = cmd;
  }

  cfg.hooks = cfg.hooks || {};
  let schemaNote = false;
  if (cfg.schema_version === undefined) {
    // Required by Muse itself: without it Muse rejects the whole file, so a
    // hook written into it could never ring.
    cfg.schema_version = MUSE_SCHEMA_VERSION;
    schemaNote = true;
  }

  const skipped = [];
  let changed = 0;
  let added = 0;
  let oldBrand = 0;
  for (const [key] of MUSE_EVENTS) {
    const cur = cfg.hooks[key];
    if (cur !== undefined && !Array.isArray(cur)) {
      skipped.push(key); // unexpected user shape — leave their data alone
      continue;
    }
    const fresh = { type: 'command', command: commands[key], timeout: HOOK_TIMEOUT_S };
    const res = upsertClaudeGroups(cur || [], fresh, null);
    cfg.hooks[key] = res.arr;
    changed += res.changed;
    oldBrand += res.oldBrand;
    if (res.added) added++;
  }

  const unchanged = st.before !== null && JSON.stringify(cfg) === st.before;
  if (!unchanged) writeFileAtomic(file, JSON.stringify(cfg, null, 2) + '\n');

  const notes = [];
  if (schemaNote && st.existed) notes.push('added the "schema_version" Muse requires');
  if (oldBrand) notes.push(`updated ${oldBrand} old alarm ${plural(oldBrand, 'entry', 'entries')} to the new name`);
  else if (changed) notes.push(`updated ${changed} old alarm ${plural(changed, 'entry', 'entries')} to the new format`);
  if (skipped.length) notes.push(`left your custom settings untouched: ${skipped.join(', ')}`);
  const extra = notes.length ? ` (${notes.join('; ')})` : '';
  let verb;
  if (unchanged) verb = 'already set up in';
  else if (added === MUSE_EVENTS.length) verb = 'added to';
  else verb = 'updated in';
  return { ok: skipped.length === 0, line: `Muse Code: alarm settings ${verb} ${file}${extra}` };
}

function uninstallMuse() {
  const st = loadMuse();
  if (st.error) return { ok: false, line: st.error.replace('skipped', 'not changed') };
  const { file, cfg } = st;
  if (!st.existed) return { ok: true, line: 'Muse Code: nothing to remove' };
  let removed = 0;
  if (isPlainObject(cfg.hooks)) {
    for (const [key] of MUSE_EVENTS) {
      if (!Array.isArray(cfg.hooks[key])) continue;
      const res = stripClaudeGroups(cfg.hooks[key]);
      if (!res.removed) continue;
      removed += res.removed;
      if (res.arr.length) cfg.hooks[key] = res.arr;
      else delete cfg.hooks[key];
    }
    // Drop an empty "hooks" we are the last occupant of; never the file
    // itself, which holds the user's provider and model.
    if (Object.keys(cfg.hooks).length === 0) delete cfg.hooks;
  }
  if (!removed) return { ok: true, line: 'Muse Code: nothing to remove' };
  writeFileAtomic(file, JSON.stringify(cfg, null, 2) + '\n');
  return { ok: true, line: `Muse Code: removed ${removed} alarm ${plural(removed, 'hook', 'hooks')} from ${file}` };
}

function doctorMuse(report) {
  const p = paths();
  if (!fs.existsSync(p.museSettings)) {
    if (fs.existsSync(p.museDir)) report('warn', 'Muse Code: not set up — run: ai-agent-bell setup --tools muse');
    else report('skip', 'Muse Code: not found on this machine (skipped)');
    return;
  }
  const st = loadMuse();
  if (st.error) {
    report('fail', st.error.replace('skipped — ', ''));
    return;
  }
  const cfg = st.cfg;
  if (cfg.schema_version === undefined) {
    report('fail', `Muse Code: ${p.museSettings} has no "schema_version" — Muse rejects the file, so no hook can ring; run: ai-agent-bell setup --tools muse`);
  }
  const hooks = isPlainObject(cfg.hooks) ? cfg.hooks : {};
  const missing = [];
  const broken = [];
  const spaced = [];
  const npx = [];
  for (const [key] of MUSE_EVENTS) {
    const ours = (Array.isArray(hooks[key]) ? hooks[key] : [])
      .flatMap((g) => (g && Array.isArray(g.hooks) ? g.hooks : []))
      .filter(isOurHook);
    if (!ours.length) {
      missing.push(key);
      continue;
    }
    for (const h of ours) {
      // A quoted or space-bearing path is the one mistake Muse fails
      // silently on, so name it rather than only checking the file exists.
      if (/^node\s+"/.test(String(h.command || ''))) spaced.push(key);
      const cli = engine.cliFromCommand(h.command);
      if (cli) {
        if (!cliPathExists(cli)) broken.push(key);
      } else if (/\bnpx\b/.test(h.command)) npx.push(key);
    }
  }
  if (missing.length === MUSE_EVENTS.length) {
    report('warn', 'Muse Code: not set up — run: ai-agent-bell setup --tools muse');
    return;
  }
  if (missing.length) report('warn', `Muse Code: missing ${missing.join(', ')} hook — run: ai-agent-bell setup`);
  if (spaced.length) report('fail', `Muse Code: ${spaced.join(', ')} hook has a quoted path, which Muse never runs — run: ai-agent-bell setup`);
  if (broken.length) report('fail', `Muse Code: ${broken.join(', ')} hook points at a missing engine — run: ai-agent-bell setup`);
  if (npx.length) report('warn', `Muse Code: ${npx.join(', ')} hook still uses npx (network on every ring) — run: ai-agent-bell setup`);
  if (!broken.length && !spaced.length && !missing.length) report('ok', `Muse Code: hooks active in ${p.museSettings}`);
}

// ---------------------------------------------------------- dispatch -----

const SETUP = { opencode: setupOpencode, claude: setupClaude, codex: setupCodex, muse: setupMuse };
const UNINSTALL = { opencode: uninstallOpencode, claude: uninstallClaude, codex: uninstallCodex, muse: uninstallMuse };
const DOCTOR = { opencode: doctorOpencode, claude: doctorClaude, codex: doctorCodex, muse: doctorMuse };

/** Run fn but turn an unexpected throw into a failed result line. */
function guarded(label, fn) {
  try {
    return fn();
  } catch (e) {
    return { ok: false, line: `${label}: failed — ${e && e.message ? e.message : e}` };
  }
}

const LABEL = { opencode: 'OpenCode', claude: 'Claude Code', codex: 'Codex', muse: 'Muse Code' };

function setupTools(tools) {
  const eng = engine.installEngine();
  const results = [
    {
      ok: true,
      line: `Engine: ${eng.updated ? 'refreshed' : 'installed'} v${eng.version} at ${eng.dir}`,
    },
  ];
  for (const t of tools) results.push(guarded(LABEL[t], () => SETUP[t](eng.cli)));
  return results;
}

function uninstallTools(tools, { all }) {
  const results = tools.map((t) => guarded(LABEL[t], () => UNINSTALL[t]()));
  if (all) {
    const dir = engine.appDir();
    try {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
        results.push({ ok: true, line: `Engine and settings removed (${dir})` });
      }
    } catch (e) {
      results.push({ ok: false, line: `Could not remove ${dir} (${e.message})` });
    }
    try {
      fs.rmSync(path.join(os.tmpdir(), 'ai-agent-bell-locks'), { recursive: true, force: true });
    } catch (_) {}
  }
  return results;
}

function onPath(cmd) {
  const dirs = String(process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? String(process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const d of dirs) {
    for (const e of exts) {
      try {
        if (fs.statSync(path.join(d, cmd + e)).isFile()) return true;
      } catch (_) {}
    }
  }
  return false;
}

function doctor(tools, report) {
  const major = Number(process.versions.node.split('.')[0]);
  report(major >= 18 ? 'ok' : 'fail', `Node.js ${process.version}${major >= 18 ? '' : ' — needs 18 or newer'}`);
  if (!onPath('node')) report('warn', '"node" is not on PATH — hooks run "node", so install Node.js system-wide');

  const cfg = config.load();
  report('ok', `Settings: rings x${cfg.times}, click/key stop ${cfg.keyStop ? 'on' : 'off'} (${config.configPath()})`);

  const cli = engine.engineCli();
  if (cliPathExists(cli)) {
    const v = engine.pkgVersion(engine.engineDir());
    const mine = engine.pkgVersion();
    if (v && mine && v !== mine) report('warn', `Engine: v${v} installed, this package is v${mine} — run: ai-agent-bell setup`);
    else report('ok', `Engine: v${v || '?'} at ${engine.engineDir()}`);
  } else {
    report('warn', 'Engine: not installed yet — run: ai-agent-bell setup');
  }

  // Sound backend for this OS.
  if (process.platform === 'win32') {
    if (onPath('powershell') || onPath('pwsh')) report('ok', 'Sound: PowerShell beeps available');
    else report('fail', 'Sound: no PowerShell found — only the terminal bell can ring');
  } else if (process.platform === 'darwin') {
    report(onPath('afplay') ? 'ok' : 'warn', onPath('afplay') ? 'Sound: afplay available' : 'Sound: afplay missing — terminal bell only');
  } else if (sound.isWsl() && onPath('powershell.exe')) {
    report('ok', 'Sound: WSL detected, using Windows PowerShell beeps');
  } else {
    const players = ['paplay', 'pw-play', 'canberra-gtk-play', 'beep'].filter(onPath);
    if (players.length) report('ok', `Sound: ${players.join(', ')} available`);
    else report('warn', 'Sound: no player found (install pulseaudio-utils or pipewire) — terminal bell only');
  }

  for (const t of tools) {
    try {
      DOCTOR[t](report);
    } catch (e) {
      report('fail', `${LABEL[t]}: check failed — ${e.message}`);
    }
  }
}

module.exports = {
  KNOWN_TOOLS,
  HOOK_TIMEOUT_S,
  INPUT_NOTIFICATIONS,
  MUSE_EVENTS,
  setupTools,
  uninstallTools,
  doctor,
  // exported for tests
  upsertClaudeGroups,
  stripClaudeGroups,
  codexBlock,
};
