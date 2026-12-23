#!/usr/bin/env node
'use strict';

/**
 * ai-agent-bell / ai-agent-bell CLI.
 *
 *   ai-agent-bell                              -> complete alarm (repeats from config file)
 *   ai-agent-bell --event question --times 5   -> input-needed alarm, 5 rounds, one-shot
 *   ai-agent-bell --event error                -> failed-task alarm (repeats from config file)
 *   ai-agent-bell test                         -> ring your saved count (proves a change worked)
 *   ai-agent-bell config                       -> show the repeat-count file and value
 *   ai-agent-bell config --times 8             -> ring 8 times from now on
 *   ai-agent-bell 5  (= --times 5)             -> friendly shortcut, works after
 *      setup / config too; filler words (alarm, repeats, ...) are ignored
 *   ai-agent-bell setup [--tools opencode,claude,codex,muse] [--times 8]
 *   ai-agent-bell doctor                       -> check every integration, say what to fix
 *   ai-agent-bell recommend [--write] [--file AGENTS.md]
 *                                              -> teach any agent (Gemini, Cursor,
 *                                                 aider...) to ring the bell itself
 *   ai-agent-bell uninstall [--tools ...]      -> remove every hook/plugin it added
 *   ai-agent-bell --help
 *
 * How many times it rings lives in ONE file:
 *   ~/.config/ai-agent-bell/config.json   { "times": 5 }
 * Hooks call the CLI without any count, so editing that file (or one
 * `setup --times N`) changes every tool at once — no re-setup needed.
 *
 * Design rule: `setup` touches ONLY home-directory configs
 * (~/.config/opencode, ~/.config/ai-agent-bell, ~/.claude, ~/.codex,
 * ~/.config/muse).
 * It NEVER writes into the current project, NEVER adds a dependency,
 * NEVER affects any build. The per-tool wiring lives in lib/integrations.js.
 */

const { playAlarm } = require('../lib/alarm');
const detectors = require('../detectors');
const config = require('../lib/config');
const integrations = require('../lib/integrations');
const recommend = require('../lib/recommend');

const VERSION = (() => {
  // Single source of truth: package.json (npm always ships it, even though
  // files[] does not list it). Never hardcode here — a stale constant makes
  // --version lie about which code is actually running.
  try {
    return require('../package.json').version || '1.0.2';
  } catch (_) {
    return '1.0.2';
  }
})();
const KNOWN_TOOLS = integrations.KNOWN_TOOLS;

// Green onboarding banner. Colors only on a real terminal, so piped output
// (hooks, CI, logs, tests) stays plain and machine-readable.
function useColor() {
  if (process.env.FORCE_COLOR !== undefined) return process.env.FORCE_COLOR !== '0';
  if (process.env.NO_COLOR || process.env.CI) return false;
  return Boolean(process.stdout.isTTY) && process.env.TERM !== 'dumb';
}

function green(text) {
  return useColor() ? `\x1b[32m${text}\x1b[0m` : text;
}

function printSetupSuccess(current, results) {
  const allOk = results.every((r) => r.ok);
  const lines = [
    '================================================',
    '        A I   A G E N T   B E L L',
    `                 v${VERSION}`,
    '================================================',
    '',
    allOk ? '  SUCCESS: AI Agent Bell is ready.' : '  DONE, WITH WARNINGS: some tools need a look (see below).',
    '  Setup is complete. Your project was not touched.',
    '',
    '  - ' + results.map((r) => (r.ok ? r.line : `WARNING: ${r.line}`)).join('\n  - '),
    `  - Alarm repeats: ${current.times} times`,
    `  - Click/key stop: ${current.keyStop ? 'on' : 'off'}`,
    '',
    '  Safe by design: no network calls, no usage tracking,',
    '  no install scripts, and no project files touched.',
    '',
    '  Next step: restart your AI tool,',
    '  then run: ai-agent-bell test',
    '',
    '  Using Gemini CLI, Cursor, aider or another agent',
    '  with no hooks? Run this inside that project:',
    '      ai-agent-bell recommend --write',
    '',
    '  To change the number of rings: ai-agent-bell config --times N',
    '  Something not ringing? Run:      ai-agent-bell doctor',
    '================================================',
  ];
  console.log(allOk ? green(lines.join('\n')) : lines.join('\n'));
}

function printHelp() {
  console.log(`
ai-agent-bell v${VERSION} — audible alarm for AI coding agents (CMD only)

USAGE
  ai-agent-bell [options]                Play alarm (repeats read from config file)
  ai-agent-bell test                     Ring your saved count (verify a change took effect)
  ai-agent-bell config                   Show repeat-count file and current value
  ai-agent-bell config --times N         Ring N times from now on (1..30)
  ai-agent-bell config --key-stop off    Disable the Windows global click/key stop
  ai-agent-bell setup [options]          Wire global configs (home dir ONLY, project untouched)
  ai-agent-bell doctor                   Check every integration and say exactly what to fix
  ai-agent-bell recommend [--write]      Print (or write) the AGENTS.md block that tells
                                         ANY AI agent to ring the bell itself
  ai-agent-bell uninstall [--tools ...]  Remove every hook/plugin setup added (yours are kept)

OPTIONS
  --event <name>        complete | question | warning | error   (default: complete)
  --times <N>           1..30, one-shot override (default: value from config file)
  --duration <N>        deprecated alias of --times (kept for old hooks)
  --tools <list>        setup/doctor/uninstall: opencode,claude,codex,muse (default: all)
  --write               recommend: write the block into the agent file (the only
                        command that ever writes inside your project)
  --file <path>         recommend: which agent file to write (default: AGENTS.md)
  --key-stop on|off     Global click/key stop (default: on)
  --no-key-stop         Same as --key-stop off (one alarm or saved for hooks)
  --quiet               Less console output (sound still plays)
  -h, --help            Show this help
  -v, --version         Show version

EACH EVENT SOUNDS DIFFERENT
  complete        steady chime            (task finished)
  question        urgent two-tone siren   (agent needs input — answer it)
  error           low double-beep         (run failed)
  warning         slow spaced beeps

STOPPING EARLY
  Click any mouse button (Windows), press any key in the terminal,
  or just let all N rounds play. Turn the global watcher off with
  "ai-agent-bell config --key-stop off" (or --no-key-stop for one alarm).

EXAMPLES
  ai-agent-bell
  ai-agent-bell --event question --times 5
  ai-agent-bell setup --times 8
  ai-agent-bell config --times 8
  ai-agent-bell config --key-stop off
  ai-agent-bell --no-key-stop
  ai-agent-bell 5                        Ring 5 times (same as --times 5)
  ai-agent-bell setup 8                  Same as setup --times 8

TIP
  A bare number means --times N, and filler words (alarm, repeats, ...)
  are ignored, so plain attempts just work: "ai-agent-bell alarm repeats 3".

ZERO PROJECT IMPACT
  setup edits only:  ~/.config/ai-agent-bell/      (engine copy + config.json)
                     ~/.config/opencode/plugins/ai-agent-bell.js
                     ~/.claude/settings.json      (global hooks only)
                     ~/.codex/config.toml         (one marked block only)
                     ~/.config/muse/settings.json (hooks block only)
  It never creates files in your project and never changes your build.
  Hooks run the local engine with node: no npx, no network on any ring.
`);
}

function fail(msg) {
  console.error(`ai-agent-bell: ${msg}\nRun "ai-agent-bell --help" for usage.`);
  process.exit(2);
}

function takeValue(argv, i, flag) {
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('-')) fail(`${flag} needs a value`);
  return v;
}

function parseTimes(raw, flag) {
  if (String(raw).trim() === '') fail(`${flag} needs a value`);
  const n = Number(raw);
  if (!Number.isInteger(n) || n < config.MIN_TIMES || n > config.MAX_TIMES) {
    fail(`${flag} must be a whole number ${config.MIN_TIMES}..${config.MAX_TIMES}`);
  }
  return n;
}

function parseKeyStop(raw) {
  const v = String(raw).trim().toLowerCase();
  if (['on', 'true', '1', 'yes', 'enable', 'enabled'].includes(v)) return true;
  if (['off', 'false', '0', 'no', 'disable', 'disabled'].includes(v)) return false;
  fail('--key-stop must be on or off');
}

// Filler words users naturally type ("ai-agent-bell alarm repeats 3").
// parseArgs ignores them so the attempt just works instead of erroring.
const FILLER_WORDS = new Set(['alarm', 'bell', 'repeat', 'repeats', 'time', 'times', 'ring', 'rings']);

function parseArgs(argv) {
  const out = { event: 'complete', times: undefined, quiet: false, tools: null, keyStop: undefined, write: false, file: null, cmd: 'alarm' };
  let cmdSeen = null;
  let deprecatedWarned = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === 'setup' || a === 'test' || a === 'config' || a === 'doctor' || a === 'uninstall' || a === 'recommend') {
      if (cmdSeen) fail(`only one command allowed (saw "${cmdSeen}" and "${a}")`);
      cmdSeen = a;
      out.cmd = a;
    } else if (/^\d+$/.test(a)) {
      // Friendly shortcut: a bare number means --times N, so plain attempts
      // just work:  ai-agent-bell 5  |  setup 5  |  config 5  |  test 3
      if (out.times !== undefined) fail('only one repeat count allowed (use --times N or a bare number, not both)');
      out.times = parseTimes(a, 'repeat count');
    } else if (a === '--event' || a.startsWith('--event=')) {
      out.event = a.includes('=') ? a.split('=').slice(1).join('=') : takeValue(argv, i, '--event');
      if (!a.includes('=')) i++;
      if (!out.event) fail('--event needs a value');
    } else if (a === '--times' || a.startsWith('--times=')) {
      const raw = a.includes('=') ? a.split('=').slice(1).join('=') : takeValue(argv, i, '--times');
      if (!a.includes('=')) i++;
      out.times = parseTimes(raw, '--times');
    } else if (a === '--duration' || a.startsWith('--duration=')) {
      // Deprecated alias from v1 duration-seconds era (1s ~= 1 round).
      if (!deprecatedWarned) {
        console.error('ai-agent-bell: warning: --duration is deprecated, use --times (same numbers).');
        deprecatedWarned = true;
      }
      const raw = a.includes('=') ? a.split('=').slice(1).join('=') : takeValue(argv, i, '--duration');
      if (!a.includes('=')) i++;
      out.times = parseTimes(raw, '--duration');
    } else if (a === '--tools' || a.startsWith('--tools=')) {
      const raw = a.includes('=') ? a.split('=').slice(1).join('=') : takeValue(argv, i, '--tools');
      if (!a.includes('=')) i++;
      out.tools = String(raw).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    } else if (a === '--no-key-stop') {
      out.keyStop = false;
    } else if (a === '--key-stop' || a.startsWith('--key-stop=')) {
      const raw = a.includes('=') ? a.split('=').slice(1).join('=') : takeValue(argv, i, '--key-stop');
      if (!a.includes('=')) i++;
      out.keyStop = parseKeyStop(raw);
    } else if (a === '--write') {
      out.write = true;
    } else if (a === '--file' || a.startsWith('--file=')) {
      out.file = a.includes('=') ? a.split('=').slice(1).join('=') : takeValue(argv, i, '--file');
      if (!a.includes('=')) i++;
    } else if (a === '--quiet') out.quiet = true;
    else if (a === '-h' || a === '--help') return { ...out, cmd: 'help' };
    else if (a === '-v' || a === '--version') return { ...out, cmd: 'version' };
    else if (FILLER_WORDS.has(a.toLowerCase())) {
      // Ignored filler so plain-English attempts just work:
      //   ai-agent-bell alarm repeats 3        -> ring 3 times
      //   ai-agent-bell setup alarm repeats 3  -> setup + save 3
    } else fail(`unknown argument "${a}"`);
  }
  if (out.cmd === 'alarm' && !detectors.byId(out.event)) {
    fail(`unknown event "${out.event}". Use: ${detectors.ALL.map((d) => d.id).join(', ')}`);
  }
  if (!['setup', 'config', 'doctor', 'uninstall'].includes(out.cmd) && out.tools) {
    console.error('ai-agent-bell: warning: --tools only affects "setup", "doctor" and "uninstall", ignoring it here.');
    out.tools = null;
  }
  if (out.cmd !== 'recommend' && (out.write || out.file)) {
    console.error('ai-agent-bell: warning: --write and --file only affect "recommend", ignoring them here.');
    out.write = false;
    out.file = null;
  }
  return out;
}

// ---------------------------------------------------------------- setup ---

function pickTools(opts, verb) {
  const tools = opts.tools || [...KNOWN_TOOLS];
  const unknown = tools.filter((t) => !KNOWN_TOOLS.includes(t));
  for (const u of unknown) console.error(`ai-agent-bell: warning: unknown tool "${u}" (known: ${KNOWN_TOOLS.join(', ')}), skipping.`);
  const picked = tools.filter((t) => KNOWN_TOOLS.includes(t));
  if (!picked.length) {
    console.error(`ai-agent-bell: nothing to ${verb}. Use --tools with any of: ${KNOWN_TOOLS.join(', ')}.`);
    process.exit(2);
  }
  return picked;
}

function runSetup(opts) {
  const picked = pickTools(opts, 'set up');
  if (opts.times !== undefined || opts.keyStop !== undefined) {
    try {
      config.save(opts.times ?? config.load().times, opts.keyStop);
    } catch (e) {
      fail(e.message);
    }
  }
  const results = integrations.setupTools(picked);
  const current = config.load();
  printSetupSuccess(current, results);
  if (!results.every((r) => r.ok)) process.exitCode = 1;
}

function runUninstall(opts) {
  const picked = pickTools(opts, 'remove');
  // No --tools = remove everything, including the engine copy and settings.
  const results = integrations.uninstallTools(picked, { all: !opts.tools });
  for (const r of results) console.log(`${r.ok ? '-' : '- WARNING:'} ${r.line}`);
  console.log(
    opts.tools
      ? 'Done. Restart the AI tool so it stops loading the bell.'
      : 'Done. Restart your AI tools. To remove the command too: npm rm -g ai-agent-bell'
  );
  if (!results.every((r) => r.ok)) process.exitCode = 1;
}

function runDoctor(opts) {
  const picked = pickTools(opts, 'check');
  const TAG = { ok: 'OK  ', warn: 'WARN', fail: 'FAIL', skip: 'SKIP' };
  let failed = 0;
  let warned = 0;
  console.log(`[ai-agent-bell] doctor v${VERSION} (${process.platform}/${process.arch})`);
  integrations.doctor(picked, (level, msg) => {
    if (level === 'fail') failed++;
    if (level === 'warn') warned++;
    console.log(`${TAG[level] || level} ${msg}`);
  });
  if (failed) console.log(`${failed} problem(s) found. Most are fixed by: ai-agent-bell setup`);
  else if (warned) console.log('No blocking problems. Warnings above are optional fixes.');
  else console.log('All good. Hear it with: ai-agent-bell test');
  if (failed) process.exitCode = 1;
}

function runRecommend(opts) {
  const text = recommend.block({ times: config.load().times });

  if (!opts.write) {
    // Default is print-only: the block goes to stdout so it can be piped,
    // copied, or pasted into any agent file by hand. Guidance on stderr so
    // `ai-agent-bell recommend >> AGENTS.md` stays clean.
    console.log(text);
    if (!opts.quiet) {
      console.error('');
      console.error('[ai-agent-bell] Paste the block above into your project\'s AGENTS.md');
      console.error('(or CLAUDE.md / GEMINI.md / .cursorrules), then any AI agent will ring');
      console.error('the bell itself — including the ones with no hook support.');
      console.error('Let it do that for you:  ai-agent-bell recommend --write');
    }
    return;
  }

  const fs = require('fs');
  const path = require('path');
  const rel = opts.file || recommend.AGENT_FILES[0];
  const target = path.resolve(process.cwd(), rel);

  // Stay inside the project. A --file of ../../somewhere would quietly edit a
  // file the user is not looking at, so refuse instead of resolving it.
  if (!target.startsWith(process.cwd() + path.sep)) {
    fail(`--file must stay inside the current project (got "${rel}")`);
  }

  let existing = '';
  try {
    existing = fs.readFileSync(target, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') fail(`cannot read ${rel}: ${e.message}`);
  }

  const { text: merged, action } = recommend.merge(existing, text);
  if (action === 'unchanged') {
    console.log(`[ai-agent-bell] ${rel} already has the current block, nothing to do.`);
    return;
  }

  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, merged, 'utf8');
  } catch (e) {
    fail(`cannot write ${rel}: ${e.message}`);
  }

  console.log(`[ai-agent-bell] ${action === 'updated' ? 'Refreshed' : 'Added'} the bell block in ${rel}`);
  console.log('Your agent reads that file on its next run. Nothing else in the project changed.');
  console.log('To remove it: delete the block between the ai-agent-bell comment markers.');
}

function runConfig(opts) {
  if (opts.times !== undefined || opts.keyStop !== undefined) {
    try {
      config.save(opts.times ?? config.load().times, opts.keyStop);
    } catch (e) {
      fail(e.message);
    }
  }
  const cur = config.load();
  console.log(`[ai-agent-bell] config file: ${config.configPath()}`);
  console.log(`alarm repeats: x${cur.times}`);
  console.log(`global click/key stop: ${cur.keyStop ? 'on' : 'off'}`);
  if (opts.times === undefined && opts.keyStop === undefined) {
    console.log('Change it:  ai-agent-bell config --times N   (N = 1..30)');
    console.log('Disable the global watcher:  ai-agent-bell config --key-stop off');
  }
}

// ---------------------------------------------------------------- main ----

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.cmd === 'help') return printHelp();
  if (opts.cmd === 'version') return console.log(VERSION);
  if (opts.cmd === 'config') return runConfig(opts);
  if (opts.cmd === 'setup') return runSetup(opts);
  if (opts.cmd === 'doctor') return runDoctor(opts);
  if (opts.cmd === 'recommend') return runRecommend(opts);
  if (opts.cmd === 'uninstall') return runUninstall(opts);
  if (opts.cmd === 'test') {
    // No explicit count -> ring the SAVED count, so `config --times N`
    // followed by `test` proves the new value took effect. An explicit
    // `--times N` (or bare number) still gives a custom quick check.
    const n = opts.times ?? config.load().times;
    const keyStop = opts.keyStop ?? config.load().keyStop;
    if (opts.times === undefined && !opts.quiet) {
      console.log(`[ai-agent-bell] test: playing your saved count x${n} (file: ${config.configPath()})`);
    }
    await playAlarm({ event: 'complete', times: n, quiet: opts.quiet, keyStop });
    return;
  }
  const keyStop = opts.keyStop ?? config.load().keyStop;
  await playAlarm({ event: opts.event, times: opts.times, quiet: opts.quiet, keyStop });
}

main().catch((e) => {
  console.error(`ai-agent-bell: ${e && e.message ? e.message : e}`);
  process.exit(1);
});
